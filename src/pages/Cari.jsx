import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { d1Api } from '../lib/d1Api';
import ListingCard from '../components/ListingCard';
import Seo from '../components/Seo';
import { parseSearchQuery, deslugify } from '../lib/searchParser';
import { getAnonId } from '../lib/anon';

export default function Cari() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();

  // Dukung 2 bentuk URL: /cari/rumah-200jt-di-bandung (SEO-friendly, dipakai
  // dari search bar) DAN /cari?q=... (fallback lama, tetap jalan).
  const rawQuery = slug ? deslugify(slug) : (searchParams.get('q') || '').trim();

  const parsed = useMemo(() => parseSearchQuery(rawQuery), [rawQuery]);

  const [results, setResults] = useState([]);
  const [fallbackResults, setFallbackResults] = useState([]);
  const [loading, setLoading] = useState(true);
  // Hasil Tanya AI: { intent, chips, total, results, relaksasi, saranLanjutan }
  const [aiData, setAiData] = useState(null);
  const [followUp, setFollowUp] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const reqRef = useRef(0);

  // Catat query yang benar-benar diketik orang -- data ini yang dibaca di
  // dashboard statistik Admin buat lihat area mana yang paling banyak
  // dicari (termasuk yang hasilnya kosong -- itu sinyal ekspansi).
  useEffect(() => {
    if (rawQuery) {
      d1Api.logEvent('search', { anon_id: getAnonId(), query_text: rawQuery });
    }
  }, [rawQuery]);

  // Pencarian biasa (parser harga+lokasi) -- dipakai kalau API Tanya AI
  // gagal/tidak tersedia, supaya halaman ini tidak pernah kosong melompong.
  async function runLegacy(reqId) {
    // Ruko & tanah tidak ikut pencarian umum; hanya muncul kalau memang
    // disebut di kata pencarian.
    const q = rawQuery.toLowerCase();
    const excludeTypes = [
      ...(/\bruko\b/.test(q) ? [] : ['ruko']),
      ...(/(tanah|kavling|lahan)/.test(q) ? [] : ['tanah']),
    ];
    const data = await d1Api.getListings({
      minPrice: parsed.minPrice || undefined,
      maxPrice: parsed.maxPrice || undefined,
      location: parsed.location || undefined,
      excludeTypes: excludeTypes.length ? excludeTypes : undefined,
    });
    if (reqRef.current !== reqId) return;
    setResults(data);
    setLoading(false);

    // Kalau kosong dan ada lokasi + harga yang dicari, tawarin listing lain
    // di area yang SAMA tapi masih di rentang harga yang masuk akal (target
    // +/- 200jt) -- biar gak nampilin misal rumah 1M pas orang nyari
    // budget 300jt (jelas gak akan kebeli, cuma buang-buang baca data).
    const BAND = 200_000_000;
    if (data.length === 0 && parsed.location) {
      const target = parsed.minPrice ?? parsed.maxPrice;
      const bandMin = target ? Math.max(0, target - BAND) : undefined;
      const bandMax = target ? target + BAND : undefined;
      const alt = await d1Api.getListings({
        location: parsed.location,
        minPrice: bandMin,
        maxPrice: bandMax,
        excludeTypes: excludeTypes.length ? excludeTypes : undefined,
      });
      if (reqRef.current === reqId) {
        const sorted = target
          ? [...alt].sort((a, b) => Math.abs((a.price || 0) - target) - Math.abs((b.price || 0) - target))
          : alt;
        setFallbackResults(sorted.slice(0, 8));
      }
    }
  }

  async function runAi(args, reqId) {
    const data = await d1Api.aiSearch(args);
    if (reqRef.current !== reqId) return;
    setAiData(data);
    setResults([]);
    setFallbackResults([]);
    setLoading(false);
  }

  useEffect(() => {
    const reqId = ++reqRef.current;
    setLoading(true);
    setAiData(null);
    setFallbackResults([]);
    if (!rawQuery) {
      runLegacy(reqId);
      return;
    }
    // Jalur utama: Tanya AI. Gagal -> pencarian biasa.
    runAi({ query: rawQuery }, reqId).catch(() => {
      if (reqRef.current === reqId) runLegacy(reqId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawQuery]);

  // Hapus satu chip filter -> cari ulang memakai intent teredit (tanpa LLM).
  async function removeChip(field) {
    if (!aiData || aiBusy) return;
    const intent = JSON.parse(JSON.stringify(aiData.intent || {}));
    if (field.includes(':')) {
      const [key, value] = field.split(/:(.+)/).filter(Boolean);
      if (Array.isArray(intent[key])) intent[key] = intent[key].filter((v) => v !== value);
    } else {
      intent[field] = field === 'urutan' ? 'relevansi' : null;
    }
    const reqId = ++reqRef.current;
    setAiBusy(true);
    try {
      await runAi({ query: rawQuery, intent }, reqId);
    } catch {
      // biarkan hasil sebelumnya tetap tampil
    } finally {
      setAiBusy(false);
    }
  }

  // Tanya lanjutan: "yang hook aja", "turunkan ke 2 M", dst.
  async function submitFollowUp(text) {
    const q = (text ?? followUp).trim();
    if (!q || aiBusy) return;
    const reqId = ++reqRef.current;
    setAiBusy(true);
    try {
      await runAi({ query: q, intentSebelumnya: aiData?.intent || null }, reqId);
      setFollowUp('');
    } catch {
      // biarkan hasil sebelumnya tetap tampil
    } finally {
      setAiBusy(false);
    }
  }

  const titleParts = [];
  if (parsed.priceLabel) titleParts.push(parsed.priceLabel);
  if (parsed.locationLabel) titleParts.push(`di ${parsed.locationLabel}`);

  const pageTitle = titleParts.length
    ? `Rumah ${titleParts.join(' ')}`
    : rawQuery
      ? `Hasil Pencarian "${rawQuery}"`
      : 'Cari Rumah';

  const seoDescription = titleParts.length
    ? `Temukan rumah dijual ${titleParts.join(' ')} di Rauma — update terbaru, harga transparan, langsung terhubung ke penjual lewat WhatsApp.`
    : 'Cari rumah dijual di seluruh Indonesia berdasarkan harga dan lokasi di Rauma.';

  const aiResults = aiData?.results || [];
  const totalTampil = aiData ? aiData.total : results.length;
  const kosong = !loading && totalTampil === 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Seo
        title={pageTitle}
        description={seoDescription}
        path={`/cari${slug ? `/${slug}` : ''}`}
        noindex={kosong}
      />

      <h1 className="font-display text-2xl font-semibold text-navy sm:text-3xl">{pageTitle}</h1>
      <p className="mt-1.5 text-sm text-ink/50">
        {loading
          ? 'Mencari rumah buat kamu...'
          : `${totalTampil} properti ditemukan`}
      </p>


      {kosong && (
        <div className="mt-8 rounded-2xl border border-line bg-white p-8 text-center">
          <p className="text-ink/60">
            Belum ada listing yang cocok untuk {rawQuery ? <>&ldquo;{rawQuery}&rdquo;</> : 'pencarian ini'}.
          </p>
          <p className="mt-1 text-sm text-ink/40">
            Coba longgarkan kriterianya atau cari dengan kata lain.
          </p>
          <Link to="/" className="mt-4 inline-block font-semibold text-forest underline">
            Kembali ke beranda
          </Link>
        </div>
      )}

      {!aiData && !loading && results.length === 0 && fallbackResults.length > 0 && (
        <div className="mt-8">
          <h2 className="font-display text-lg font-semibold text-navy">
            Rumah lain {parsed.locationLabel ? `di ${parsed.locationLabel}` : 'di area ini'}
          </h2>
          <p className="mt-1 text-sm text-ink/50">
            Belum ada yang pas harganya, tapi ini rumah lain yang ada di area yang kamu cari.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {fallbackResults.map((item) => (
              <ListingCard key={item.id} listing={item} />
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {aiData
          ? aiResults.map((r) => (
              <ListingCard key={r.listing.id} listing={r.listing} />
            ))
          : results.map((item) => <ListingCard key={item.id} listing={item} />)}
      </div>
    </div>
  );
}
