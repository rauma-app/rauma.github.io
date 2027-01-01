import React from 'react';
import { Link } from 'react-router-dom';
import { FaBed, FaBath, FaArrowsAlt, FaHome } from 'react-icons/fa';
import ImageSlider from './ImageSlider';
import { formatRupiahShort, formatMonthlyShort } from '../lib/kpr';
import { slugifyTitle } from '../lib/slugify';

export default function ListingCard({ listing, alasan, jenisLabel }) {
  // Fallback: listing lama (sebelum migrasi kolom kabupaten/kecamatan) cuma
  // punya field `location`, jadi tetap tampilkan itu kalau kabupaten kosong.
  const kabupatenText = listing.kabupaten || listing.location || '';
  const titleSlug = slugifyTitle(listing.title);
  const isRuko = listing.type === 'ruko';
  const isTanah = listing.type === 'tanah';
  const hargaPerM2 =
    isTanah && listing.price && listing.luasTanah
      ? Math.round(Number(listing.price) / Number(listing.luasTanah))
      : null;

  return (
    <Link
      to={isRuko || isTanah ? `/${listing.type}/${listing.slug || titleSlug}` : titleSlug ? `/id/${listing.id}/${titleSlug}` : `/id/${listing.id}`}
      className="group block overflow-hidden rounded-2xl border border-line bg-paper transition-shadow hover:shadow-lg"
    >
      <div className="relative">
        <ImageSlider
          images={listing.images}
          alt={listing.title || listing.kecamatan}
          ratio="1 / 1"
          rounded="rounded-none"
        />
        {jenisLabel ? (
          <span className="absolute left-2 top-2 rounded-full bg-navy/80 px-2 py-0.5 text-[10px] font-semibold text-white">
            {jenisLabel}
          </span>
        ) : null}
      </div>
      <div className="p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="text-base font-semibold text-navy sm:text-xl">
            {formatRupiahShort(listing.price)}
          </span>
          {listing.cicilanPerBulan && !isRuko && !isTanah ? (
            <span className="text-xs text-ink/50 sm:text-sm">· {formatMonthlyShort(listing.cicilanPerBulan)}</span>
          ) : null}
          {hargaPerM2 ? (
            <span className="text-xs text-ink/50 sm:text-sm">· {formatRupiahShort(hargaPerM2)}/m²</span>
          ) : null}
        </div>
        <div className="mt-1.5 flex items-center gap-1 text-xs text-ink/60 sm:mt-2 sm:text-sm">
          <span aria-hidden>📍</span>
          <span className="line-clamp-1">
            {listing.kecamatan ? `${listing.kecamatan} - ` : ''}
            {kabupatenText}
          </span>
        </div>

        {/* Baris spesifikasi ringkas -- cuma tampil kalau datanya ada,
            listing lama yang belum pernah diisi gak bakal nampilin apa-apa
            di baris ini (gak ada angka "0" yang nyasar/salah). */}
        {(listing.bedrooms || listing.bathrooms || listing.luasTanah || listing.luasBangunan) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-ink/50 sm:mt-2 sm:text-xs">
            {!isTanah && listing.bedrooms ? (
              <span className="flex items-center gap-1">
                <FaBed size={11} /> {listing.bedrooms}
              </span>
            ) : null}
            {!isTanah && listing.bathrooms ? (
              <span className="flex items-center gap-1">
                <FaBath size={11} /> {listing.bathrooms}
              </span>
            ) : null}
            {listing.luasTanah ? (
              <span className="flex items-center gap-1">
                <FaArrowsAlt size={11} /> {Number(listing.luasTanah).toLocaleString('id-ID')}m²
              </span>
            ) : null}
            {!isTanah && listing.luasBangunan ? (
              <span className="flex items-center gap-1">
                <FaHome size={11} /> {Number(listing.luasBangunan).toLocaleString('id-ID')}m²
              </span>
            ) : null}
          </div>
        )}
        {alasan && alasan.length > 0 ? (
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-forest sm:text-xs">
            {alasan.join(' · ')}
          </p>
        ) : null}
      </div>
    </Link>
  );
}
