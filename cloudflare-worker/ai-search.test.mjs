// Tes kecil logika Tanya AI di Worker (validasi intent, parser cadangan,
// scoring, relaksasi). Jalankan: node cloudflare-worker/ai-search.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

const src = readFileSync(new URL('./src/index.js', import.meta.url), 'utf8');
const overviewBlock = src.match(/const OVERVIEW_ITEMS = \[[\s\S]*?\n\];/)[0];
const aiSection = src.split('// === TANYA AI START ===')[1].split('// === TANYA AI END ===')[0];
const helpers = new Function(
  `${overviewBlock}\n${aiSection}\nreturn { validateAiIntent, parseAiFallbackIntent, scoreAiListing, rankAiListings, aiIntentChips, mergeAiIntent };`
)();
const { validateAiIntent, parseAiFallbackIntent, scoreAiListing, rankAiListings, aiIntentChips, mergeAiIntent } = helpers;

// 1. Parser cadangan: contoh utama dari dokumen rancangan
const intent = parseAiFallbackIntent('Cari rumah di Antapani budget 2,5 M, 4 kamar, bisa KPR, dekat sekolah, akses 2 mobil');
assert.equal(intent.hargaMax, 2_500_000_000);
assert.equal(intent.kamarTidurMin, 4);
assert.deepEqual(intent.kecamatan, ['antapani']);
assert.ok(intent.overviewWajib.includes('kpr'));
assert.ok(intent.overviewWajib.includes('jalan_2_mobil'));
assert.ok(intent.overviewDiinginkan.includes('dekat_sekolah'));

// 2. Parser cadangan: slang + alias + cicilan
const intent2 = parseAiFallbackIntent('rmh 3kt 2km di kbp cicilan di bawah 4jt buat kos');
assert.equal(intent2.kamarTidurMin, 3);
assert.equal(intent2.kamarMandiMin, 2);
assert.equal(intent2.cicilanMaxPerBulan, 4_000_000);
assert.equal(intent2.kabupaten, 'bandung barat');
assert.ok(intent2.kecamatan.includes('padalarang'));
assert.equal(intent2.tujuan, 'kos');

// 3. Validasi: field asing & enum ngawur dibuang, angka di-clamp
const kotor = validateAiIntent({
  jenis: 'apartemen', kabupaten: 'jakarta', hargaMax: 5, kamarTidurMin: 99,
  overviewWajib: ['kpr', 'kolam_renang_pribadi'], sertifikat: ['shm', 'xyz'],
  tujuan: 'liburan', urutan: 'acak', hacker: true,
});
assert.equal(kotor.jenis, null);
assert.equal(kotor.kabupaten, null);
assert.equal(kotor.hargaMax, 10_000_000);
assert.equal(kotor.kamarTidurMin, 20);
assert.deepEqual(kotor.overviewWajib, ['kpr']);
assert.deepEqual(kotor.sertifikat, ['SHM']);
assert.equal(kotor.tujuan, null);
assert.equal(kotor.urutan, 'relevansi');
assert.equal('hacker' in kotor, false);

// 4. Scoring: yang cocok lolos, yang melanggar filter keras gugur
const listingCocok = {
  id: 1, title: 'Rumah Hook di Antapani', type: 'pribadi', category: 'Rumah',
  price: 2_400_000_000, cicilanPerBulan: 15_000_000, kabupaten: 'Kota Bandung',
  kecamatan: 'Antapani', location: 'Kota Bandung', bedrooms: 4, bathrooms: 2,
  luasTanah: 120, luasBangunan: 100, sertifikat: 'SHM', description: 'Dekat sekolah',
  images: JSON.stringify(['a', 'b', 'c', 'd', 'e']),
  overview: JSON.stringify(['hook', 'kpr', 'jalan_2_mobil', 'dekat_sekolah']),
  created_at: new Date().toISOString(),
};
const listingMahal = { ...listingCocok, id: 2, price: 4_000_000_000 };
assert.ok(scoreAiListing(listingCocok, intent, 0).skor > 50);
assert.ok(scoreAiListing(listingCocok, intent, 0).alasan.includes('Bisa KPR'));
assert.equal(scoreAiListing(listingMahal, intent, 0), null);

// 5. Ranking + relaksasi: budget terlalu rendah -> label relaksasi muncul
const intentKetat = parseAiFallbackIntent('rumah di antapani budget 2,3 M bisa kpr');
const ranked = rankAiListings([listingCocok], intentKetat);
assert.equal(ranked.total, 1);
assert.ok(ranked.relaksasi && ranked.relaksasi.includes('di atas budget'));
assert.equal(ranked.results[0].listing.description, undefined); // deskripsi tidak dikirim
assert.equal(ranked.results[0].listing.jenisLabel, 'Pribadi');

// 6. Chip + merge tanya lanjutan
assert.ok(aiIntentChips(intent).some((c) => c.field === 'overviewWajib:kpr'));
const lanjutan = mergeAiIntent(intent, parseAiFallbackIntent('yang hook aja'));
assert.ok(lanjutan.overviewWajib.includes('hook'));
assert.equal(lanjutan.hargaMax, 2_500_000_000); // kriteria lama dipertahankan

// 7. Tanah: hanya muncul kalau dicari (tanah/kavling/lahan), bukan di umum
const listingTanah = { ...listingCocok, id: 3, title: 'Tanah Kavling di Antapani', type: 'tanah', category: 'Tanah', bedrooms: null, bathrooms: null };
assert.equal(scoreAiListing(listingTanah, intent, 0), null);
const intentTanah = parseAiFallbackIntent('cari tanah kavling di antapani budget 3 M');
assert.equal(intentTanah.jenis, 'tanah');
assert.ok(scoreAiListing(listingTanah, intentTanah, 0));
assert.equal(parseAiFallbackIntent('lahan kosong di antapani').jenis, 'tanah');
assert.equal(rankAiListings([listingTanah], intentTanah).results[0].listing.jenisLabel, 'Tanah');

console.log('Semua tes Tanya AI lulus ✔');
