import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Seo from '../components/Seo';
import ListingCard from '../components/ListingCard';
import { d1Api } from '../lib/d1Api';
import { POSTS } from '../data/tanahPosts';

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatLuas(v) {
  return `${Number(v || 0).toLocaleString('id-ID')} m²`;
}

// Batas atas slider dibulatkan ke atas biar enak digeser:
// <=1.000 -> kelipatan 100, <=10.000 -> 500, di atasnya -> 1.000.
function niceCeil(v) {
  if (!v || v <= 0) return 50000;
  const step = v <= 1000 ? 100 : v <= 10000 ? 500 : 1000;
  return Math.max(step, Math.ceil(v / step) * step);
}

const SERTIFIKAT_FILTERS = ['', 'SHM', 'HGB', 'AJB', 'Lainnya'];
const AKSES_FILTERS = [
  { value: '', label: 'Semua akses jalan' },
  { value: 'jalan_1_mobil', label: 'Lebar jalan 1 mobil' },
  { value: 'jalan_2_mobil', label: 'Lebar jalan 2 mobil' },
  { value: 'jalan_3_mobil', label: 'Lebar jalan 3 mobil+' },
];
const SORT_OPTIONS = [
  { value: 'terbaru', label: 'Terbaru' },
  { value: 'termurah', label: 'Harga termurah' },
  { value: 'termahal', label: 'Harga termahal' },
  { value: 'luas_terkecil', label: 'Luas terkecil' },
  { value: 'luas_terbesar', label: 'Luas terbesar' },
  { value: 'per_m2', label: 'Harga per m² termurah' },
];

export default function Tanah() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter
  const [luasMin, setLuasMin] = useState(0);
  const [luasMax, setLuasMax] = useState(null); // null = mengikuti batas atas data
  const [hargaMin, setHargaMin] = useState('');
  const [hargaMax, setHargaMax] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [sertifikat, setSertifikat] = useState('');
  const [akses, setAkses] = useState('');
  const [negoSaja, setNegoSaja] = useState(false);
  const [sort, setSort] = useState('terbaru');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await d1Api.getListings({ type: 'tanah', limit: 100, throwOnError: true });
        if (!cancelled) setListings(data || []);
      } catch (err) {
        console.error('Gagal memuat listing tanah:', err);
        if (!cancelled) setError(err?.message || 'Koneksi bermasalah');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Rentang meteran mengikuti data: 0 sampai luas terbesar (dibulatkan),
  // minimal 1.000 m² supaya slider tetap masuk akal saat data masih sedikit.
  const sliderMax = useMemo(() => {
    const terbesar = listings.reduce((m, l) => Math.max(m, Number(l.luasTanah) || 0), 0);
    return Math.max(1000, niceCeil(terbesar));
  }, [listings]);
  const sliderStep = sliderMax <= 1000 ? 10 : sliderMax <= 10000 ? 50 : 100;
  const luasMaxEfektif = luasMax === null ? sliderMax : Math.min(luasMax, sliderMax);

  const filtered = useMemo(() => {
    const q = lokasi.trim().toLowerCase();
    const hMin = hargaMin ? Number(hargaMin) : null;
    const hMax = hargaMax ? Number(hargaMax) : null;
    const aksesNeed = akses ? Number(akses.match(/jalan_(\d)/)?.[1] || 0) : 0;

    const hasil = listings.filter((l) => {
      const luas = Number(l.luasTanah) || 0;
      if (luas < luasMin || luas > luasMaxEfektif) return false;
      const harga = Number(l.price) || 0;
      if (hMin !== null && harga < hMin) return false;
      if (hMax !== null && harga > hMax) return false;
      if (q) {
        const hay = `${l.kecamatan || ''} ${l.kabupaten || ''} ${l.location || ''} ${l.title || ''}`.toLowerCase();
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      if (sertifikat) {
        const sert = String(l.sertifikat || '').toUpperCase();
        if (sertifikat === 'Lainnya') {
          if (/\b(SHM|HGB|AJB)\b/.test(sert)) return false;
        } else if (!sert.includes(sertifikat)) return false;
      }
      const overview = Array.isArray(l.overview) ? l.overview : [];
      if (aksesNeed) {
        const punya = overview.some((k) => {
          const m = String(k).match(/^jalan_(\d)_mobil$/);
          return m && Number(m[1]) >= aksesNeed;
        });
        if (!punya) return false;
      }
      if (negoSaja && !overview.includes('nego')) return false;
      return true;
    });

    const perM2 = (l) =>
      l.price && l.luasTanah ? Number(l.price) / Number(l.luasTanah) : Infinity;
    switch (sort) {
      case 'termurah':
        hasil.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
        break;
      case 'termahal':
        hasil.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
        break;
      case 'luas_terkecil':
        hasil.sort((a, b) => (Number(a.luasTanah) || 0) - (Number(b.luasTanah) || 0));
        break;
      case 'luas_terbesar':
        hasil.sort((a, b) => (Number(b.luasTanah) || 0) - (Number(a.luasTanah) || 0));
        break;
      case 'per_m2':
        hasil.sort((a, b) => perM2(a) - perM2(b));
        break;
      default:
        hasil.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }
    return hasil;
  }, [listings, luasMin, luasMaxEfektif, hargaMin, hargaMax, lokasi, sertifikat, akses, negoSaja, sort]);

  const adaFilterAktif =
    luasMin > 0 || luasMax !== null || hargaMin || hargaMax || lokasi || sertifikat || akses || negoSaja;

  function resetFilter() {
    setLuasMin(0);
    setLuasMax(null);
    setHargaMin('');
    setHargaMax('');
    setLokasi('');
    setSertifikat('');
    setAkses('');
    setNegoSaja(false);
    setSort('terbaru');
  }

  const inputCls =
    'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink placeholder:text-ink/40 outline-none focus:border-forest';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Seo
        title="Tanah Dijual"
        description="Cari tanah dan kavling dijual di Bandung dan sekitarnya. Saring berdasarkan luas tanah, harga, lokasi, dan sertifikat."
        path="/tanah"
      />

      <h1 className="font-display text-2xl font-semibold text-navy">Tanah Dijual</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink/60">
        Tanah dan kavling pilihan untuk dibangun atau investasi. Geser meteran luasnya,
        lalu saring harga, lokasi, dan sertifikat sesuai kebutuhanmu.
      </p>

      {/* ---------- Filter ---------- */}
      <div className="mt-6 rounded-2xl border border-line bg-white p-4 sm:p-5">
        {/* Meteran luas tanah: dua slider (minimal & maksimal) + angka */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <label className="text-sm font-semibold text-ink">Luas tanah</label>
            <span className="text-sm font-medium text-forest">
              {formatLuas(luasMin)} – {formatLuas(luasMaxEfektif)}
              {luasMaxEfektif >= sliderMax ? '+' : ''}
            </span>
          </div>
          <div className="mt-3 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-xs text-ink/50">Minimal</span>
              <input
                type="range"
                min={0}
                max={sliderMax}
                step={sliderStep}
                value={luasMin}
                onChange={(e) => setLuasMin(Math.min(Number(e.target.value), luasMaxEfektif))}
                aria-label="Luas tanah minimal"
                className="w-full accent-forest"
              />
              <input
                type="number"
                min={0}
                value={luasMin || ''}
                placeholder="0"
                onChange={(e) =>
                  setLuasMin(Math.max(0, Math.min(Number(e.target.value) || 0, luasMaxEfektif)))
                }
                aria-label="Luas tanah minimal (m²)"
                className="w-24 shrink-0 rounded-lg border border-line bg-white px-2 py-1.5 text-sm text-ink outline-none focus:border-forest"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-xs text-ink/50">Maksimal</span>
              <input
                type="range"
                min={0}
                max={sliderMax}
                step={sliderStep}
                value={luasMaxEfektif}
                onChange={(e) => setLuasMax(Math.max(Number(e.target.value), luasMin))}
                aria-label="Luas tanah maksimal"
                className="w-full accent-forest"
              />
              <input
                type="number"
                min={0}
                value={luasMax === null ? '' : luasMax}
                placeholder={String(sliderMax)}
                onChange={(e) => {
                  const v = e.target.value;
                  setLuasMax(v === '' ? null : Math.max(Number(v) || 0, luasMin));
                }}
                aria-label="Luas tanah maksimal (m²)"
                className="w-24 shrink-0 rounded-lg border border-line bg-white px-2 py-1.5 text-sm text-ink outline-none focus:border-forest"
              />
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-ink/40">
            Satuan m². Maksimal dikosongkan berarti tanpa batas atas.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Harga minimal (Rp)</label>
            <input
              type="number"
              min={0}
              value={hargaMin}
              onChange={(e) => setHargaMin(e.target.value)}
              placeholder="cth. 300000000"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Harga maksimal (Rp)</label>
            <input
              type="number"
              min={0}
              value={hargaMax}
              onChange={(e) => setHargaMax(e.target.value)}
              placeholder="cth. 1000000000"
              className={inputCls}
            />
          </div>
          <div className="col-span-2 lg:col-span-1">
            <label className="mb-1.5 block text-xs font-semibold text-ink">Lokasi / kecamatan</label>
            <input
              type="text"
              value={lokasi}
              onChange={(e) => setLokasi(e.target.value)}
              placeholder="cth. Antapani, Bandung"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Sertifikat</label>
            <select value={sertifikat} onChange={(e) => setSertifikat(e.target.value)} className={inputCls}>
              {SERTIFIKAT_FILTERS.map((s) => (
                <option key={s || 'semua'} value={s}>
                  {s || 'Semua sertifikat'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Akses jalan</label>
            <select value={akses} onChange={(e) => setAkses(e.target.value)} className={inputCls}>
              {AKSES_FILTERS.map((a) => (
                <option key={a.value || 'semua'} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Urutkan</label>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className={inputCls}>
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 self-end pb-2.5 text-sm text-ink/80">
            <input
              type="checkbox"
              checked={negoSaja}
              onChange={(e) => setNegoSaja(e.target.checked)}
              className="h-4 w-4 accent-forest"
            />
            Harga nego saja
          </label>
          {adaFilterAktif && (
            <button
              type="button"
              onClick={resetFilter}
              className="self-end pb-2 text-left text-sm font-semibold text-forest hover:underline"
            >
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* ---------- Hasil ---------- */}
      {loading && <p className="mt-6 text-sm text-ink/50">Memuat tanah...</p>}

      {!loading && error && (
        <div className="mt-6 rounded-2xl border border-line bg-white p-4">
          <p className="text-sm font-medium text-ink/80">Listing tanah belum berhasil dimuat.</p>
          <p className="mt-1 text-[11px] text-ink/30">{error}</p>
        </div>
      )}

      {!loading && !error && (
        <>
          <p className="mt-6 text-sm text-ink/60">
            {filtered.length} tanah ditemukan
            {adaFilterAktif ? ' sesuai filter' : ''}.
          </p>
          {filtered.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-line bg-white p-10 text-center">
              <p className="text-ink/60">
                {listings.length === 0
                  ? 'Belum ada listing tanah. Lahan pilihan di bawah tetap bisa kamu lihat.'
                  : 'Tidak ada tanah yang cocok dengan filter ini. Coba longgarkan luas atau harganya.'}
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {filtered.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          )}
        </>
      )}

      {/* ---------- Artikel lahan lama ---------- */}
      <section className="mt-12">
        <h2 className="font-display text-xl font-semibold text-navy">Lahan Pilihan</h2>
        <p className="mt-1 text-sm text-ink/60">
          Lahan dan tanah pilihan untuk investasi -- dari kebun produktif hingga lahan siap kembang.
        </p>
        <div className="mt-5 space-y-4">
          {POSTS.map((post) => (
            <Link
              key={post.slug}
              to={`/tanah/${post.slug}`}
              className="block rounded-2xl border border-line bg-white p-5 transition hover:border-forest"
            >
              <p className="text-xs text-ink/50">{formatDate(post.date)}</p>
              <h3 className="mt-1 font-display text-lg font-semibold leading-snug text-navy">
                {post.title}
              </h3>
              {post.specs?.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {post.specs.map((spec) => (
                    <div key={spec.label} className="rounded-xl bg-cream px-3 py-2.5">
                      <p className="text-[11px] uppercase tracking-wide text-ink/50">{spec.label}</p>
                      <p className="mt-0.5 text-sm font-semibold text-navy">{spec.value}</p>
                    </div>
                  ))}
                </div>
              )}
              <span className="mt-4 inline-block text-sm font-semibold text-forest">Lihat detail →</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
