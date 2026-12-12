import React from 'react';
import { SpecialCategoryList } from './SpecialCategoryList';

// Kategori Ruko: sengaja TIDAK ditampilkan di beranda, hanya bisa
// diakses lewat /ruko langsung (dan sitemap untuk Google).
export default function RukoPage() {
  return (
    <SpecialCategoryList
      type="ruko"
      title="Ruko Dijual"
      intro="Ruko dijual untuk usaha dan investasi. Hubungi penjual lewat kontak di tiap listing untuk detail dan jadwal survei."
      seoDescription="Cari ruko dijual di Bandung dan sekitarnya untuk usaha dan investasi. Lihat listing ruko terbaru di Rauma."
      path="/ruko"
    />
  );
}
