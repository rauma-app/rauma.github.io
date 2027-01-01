import React, { useEffect, useMemo, useState } from 'react';
import Seo from '../components/Seo';
import ListingCard from '../components/ListingCard';
import { d1Api } from '../lib/d1Api';

// Skala slider luas: 0-10.000 m², lalu hektar sampai 5.000 hektar.
const SKALA = [];
for (let v = 0; v <= 10000; v += 100) SKALA.push(v);
for (let h = 1.1; h <= 10; h = Math.round((h + 0.1) * 10) / 10) SKALA.push(Math.round(h * 10000));
for (let h = 11; h <= 100; h += 1) SKALA.push(h * 10000);
for (let h = 110; h <= 1000; h += 10) SKALA.push(h * 10000);
for (let h = 1100; h <= 5000; h += 100) SKALA.push(h * 10000);
function labelLuas(m2) {
  if (m2 <= 10000) return `${m2.toLocaleString('id-ID')} m²`;
  const ha = m2 / 10000;
  return `${ha.toLocaleString('id-ID', { maximumFractionDigits: 1 })} hektar`;
}

export default function Tanah() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [luasIdx, setLuasIdx] = useState(SKALA.length - 1);

  useEffect(() => {
    let cancelled = false;
    d1Api.getListings({ type: 'tanah', limit: 100, throwOnError: true })
      .then((data) => { if (!cancelled) setListings(data || []); })
      .catch((err) => { if (!cancelled) setError(err?.message || 'Koneksi bermasalah'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const luasMax = SKALA[luasIdx];
    return listings
      .filter((l) => (Number(l.luasTanah) || 0) <= luasMax)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }, [listings, luasIdx]);

  const adaFilter = luasIdx !== SKALA.length - 1;
  function reset() {
    setLuasIdx(SKALA.length - 1);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Seo
        title="Tanah Dijual"
        description="Cari tanah dan kavling dijual. Pilih luas dan harga dengan tombol besar, mudah dipakai siapa saja."
        path="/tanah"
      />
      <h1 className="font-display text-2xl font-semibold text-navy">Tanah Dijual</h1>
      <p className="mt-2 text-base text-ink/60">
        Geser saja sampai luas yang kamu mau.
      </p>

      <div className="mt-6 space-y-6 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div>
          <p className="text-base font-semibold text-ink">Luas tanah maksimal</p>
          <p className="mt-1 text-2xl font-bold text-forest">{labelLuas(SKALA[luasIdx])}</p>
          <input
            type="range"
            min={0}
            max={SKALA.length - 1}
            step={1}
            value={luasIdx}
            onChange={(e) => setLuasIdx(Number(e.target.value))}
            aria-label="Luas tanah maksimal"
            className="mt-3 h-3 w-full accent-forest"
          />
          <div className="mt-1 flex justify-between text-sm text-ink/50">
            <span>0 m²</span><span>10.000 m²</span><span>5.000 hektar</span>
          </div>
          <p className="mt-1 text-sm text-ink/50">Geser ke kiri kalau cari tanah kecil, ke kanan kalau cari lahan besar.</p>
        </div>
        {adaFilter ? (
          <button
            type="button"
            onClick={reset}
            className="min-h-[52px] w-full rounded-xl border border-forest px-4 py-3 text-base font-semibold text-forest"
          >
            Tampilkan semua tanah lagi
          </button>
        ) : null}
      </div>

      {loading && <p className="mt-6 text-base text-ink/50">Memuat tanah...</p>}
      {!loading && error && (
        <div className="mt-6 rounded-2xl border border-line bg-white p-4">
          <p className="text-base font-medium text-ink/80">Listing tanah belum berhasil dimuat.</p>
          <p className="mt-1 text-sm text-ink/40">{error}</p>
        </div>
      )}
      {!loading && !error && (
        <>
          <p className="mt-6 text-base text-ink/60">
            Ada <strong className="text-ink">{filtered.length} tanah</strong> yang cocok.
          </p>
          {filtered.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-line bg-white p-10 text-center">
              <p className="text-base text-ink/60">
                Belum ada tanah seluas itu. Geser ke kanan buat lihat yang lebih besar.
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
    </div>
  );
}
