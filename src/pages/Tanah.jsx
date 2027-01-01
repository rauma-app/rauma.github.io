import React, { useEffect, useMemo, useState } from 'react';
import Seo from '../components/Seo';
import ListingCard from '../components/ListingCard';
import { d1Api } from '../lib/d1Api';

const LUAS = [
  { label: 'Semua luas', min: 0, max: Infinity },
  { label: 'Di bawah 500 m²', min: 0, max: 500 },
  { label: '500 – 1.000 m²', min: 500, max: 1000 },
  { label: '1.000 – 5.000 m²', min: 1000, max: 5000 },
  { label: '5.000 m² – 1 hektar', min: 5000, max: 10000 },
  { label: 'Di atas 1 hektar', min: 10000, max: Infinity },
];
const HARGA = [
  { label: 'Semua harga', min: 0, max: Infinity },
  { label: 'Di bawah Rp500 juta', min: 0, max: 500_000_000 },
  { label: 'Rp500 juta – 1 miliar', min: 500_000_000, max: 1_000_000_000 },
  { label: 'Rp1 – 5 miliar', min: 1_000_000_000, max: 5_000_000_000 },
  { label: 'Di atas Rp5 miliar', min: 5_000_000_000, max: Infinity },
];
const SERTIFIKAT = [
  { label: 'Semua surat', value: '' },
  { label: 'SHM', value: 'SHM' },
  { label: 'Selain SHM', value: 'Lainnya' },
];
const URUT = [
  { label: 'Paling baru', value: 'terbaru' },
  { label: 'Paling murah', value: 'termurah' },
  { label: 'Paling luas', value: 'luas_terbesar' },
];

function Chips({ judul, options, value, onChange }) {
  return (
    <div>
      <p className="text-base font-semibold text-ink">{judul}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o, i) => {
          const aktif = value === i;
          return (
            <button
              key={o.label}
              type="button"
              onClick={() => onChange(i)}
              className={`min-h-[48px] rounded-full border px-4 py-2.5 text-base font-medium transition ${
                aktif
                  ? 'border-forest bg-forest text-white'
                  : 'border-line bg-white text-ink hover:border-forest'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function Tanah() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [luasIdx, setLuasIdx] = useState(0);
  const [hargaIdx, setHargaIdx] = useState(0);
  const [sertIdx, setSertIdx] = useState(0);
  const [urutIdx, setUrutIdx] = useState(0);

  useEffect(() => {
    let cancelled = false;
    d1Api.getListings({ type: 'tanah', limit: 100, throwOnError: true })
      .then((data) => { if (!cancelled) setListings(data || []); })
      .catch((err) => { if (!cancelled) setError(err?.message || 'Koneksi bermasalah'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = lokasi.trim().toLowerCase();
    const luas = LUAS[luasIdx];
    const harga = HARGA[hargaIdx];
    const sert = SERTIFIKAT[sertIdx].value;
    const hasil = listings.filter((l) => {
      const lt = Number(l.luasTanah) || 0;
      if (lt < luas.min || lt > luas.max) return false;
      const h = Number(l.price) || 0;
      if (h < harga.min || h > harga.max) return false;
      if (q) {
        const hay = `${l.kecamatan || ''} ${l.kabupaten || ''} ${l.location || ''} ${l.title || ''}`.toLowerCase();
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      if (sert) {
        const s = String(l.sertifikat || '').toUpperCase();
        if (sert === 'Lainnya' ? /\bSHM\b/.test(s) : !s.includes(sert)) return false;
      }
      return true;
    });
    const sort = URUT[urutIdx].value;
    if (sort === 'termurah') hasil.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    else if (sort === 'luas_terbesar') hasil.sort((a, b) => (Number(b.luasTanah) || 0) - (Number(a.luasTanah) || 0));
    else hasil.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return hasil;
  }, [listings, lokasi, luasIdx, hargaIdx, sertIdx, urutIdx]);

  const adaFilter = lokasi || luasIdx || hargaIdx || sertIdx || urutIdx;
  function reset() {
    setLokasi(''); setLuasIdx(0); setHargaIdx(0); setSertIdx(0); setUrutIdx(0);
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
        Tinggal ketuk tombolnya saja. Tidak perlu geser-geser atau isi angka.
      </p>

      <div className="mt-6 space-y-6 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div>
          <label htmlFor="cari-lokasi" className="text-base font-semibold text-ink">
            Cari lokasi
          </label>
          <input
            id="cari-lokasi"
            type="text"
            value={lokasi}
            onChange={(e) => setLokasi(e.target.value)}
            placeholder="Contoh: Cimahi, Majalengka, Bekasi"
            className="mt-2 min-h-[52px] w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink placeholder:text-ink/40 outline-none focus:border-forest"
          />
        </div>
        <Chips judul="Luas tanah" options={LUAS} value={luasIdx} onChange={setLuasIdx} />
        <Chips judul="Harga" options={HARGA} value={hargaIdx} onChange={setHargaIdx} />
        <Chips judul="Surat tanah" options={SERTIFIKAT} value={sertIdx} onChange={setSertIdx} />
        <Chips judul="Urutkan" options={URUT} value={urutIdx} onChange={setUrutIdx} />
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
                Belum ada tanah yang cocok. Coba ketuk tombol "Semua" di atas.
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
