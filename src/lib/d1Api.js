import { auth } from '../firebase';
import { getAnonId } from './anon';

// URL Worker API rauma-uploader
const API_BASE_URL = 'https://cdn.rauma.id/api';

// Ambil ID Token Firebase user yang lagi login, buat dikirim di header
// Authorization -- Worker sekarang WAJIB verifikasi ini buat aksi yang
// sensitif (posting, hapus, ubah status, kelola premium, dst).
// Kalau belum login, balikin {} (endpoint publik tetap jalan tanpa ini).
async function authHeaders() {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch (err) {
    console.error('Gagal mengambil ID token:', err);
    return {};
  }
}

// D1 menyimpan `images` sebagai string JSON. Supaya semua halaman yang
// pakai d1Api tidak perlu parse manual berulang-ulang, kita normalisasi
// jadi array di sini, sekali saja.
function normalizeListing(raw) {
  if (!raw) return raw;
  let images = raw.images;
  if (typeof images === 'string') {
    try {
      images = JSON.parse(images);
    } catch {
      images = [];
    }
  }
  if (!Array.isArray(images)) images = [];

  // Overview disimpan sebagai teks JSON di D1 -> jadikan array
  let overview = raw.overview;
  if (typeof overview === 'string') {
    try {
      overview = JSON.parse(overview);
    } catch {
      overview = [];
    }
  }
  if (!Array.isArray(overview)) overview = [];

  return { ...raw, images, overview };
}

export const d1Api = {
  // Ambil listing dengan filter opsional:
  //   { type, category, owner, status, minPrice, maxPrice, location }
  // status='all'/'pending'/dll (selain 'approved') sekarang butuh login
  // (dicek server), makanya query ini juga kirim token kalau user login.
  async getListings(params = {}) {
    try {
      const qs = new URLSearchParams();
      if (params.type) qs.set('type', params.type);
      if (params.category) qs.set('category', params.category);
      if (params.owner) qs.set('owner', params.owner);
      if (params.status) qs.set('status', params.status);
      if (params.whatsapp) qs.set('whatsapp', params.whatsapp);
      if (params.minPrice) qs.set('minPrice', params.minPrice);
      if (params.maxPrice) qs.set('maxPrice', params.maxPrice);
      if (params.location) qs.set('location', params.location);
      if (params.kabupaten) qs.set('kabupaten', params.kabupaten);
      if (params.excludeTypes && params.excludeTypes.length) qs.set('excludeTypes', params.excludeTypes.join(','));
      if (params.limit) qs.set('limit', params.limit);
      if (params.offset) qs.set('offset', params.offset);

      const query = qs.toString();
      const url = `${API_BASE_URL}/listings${query ? `?${query}` : ''}`;
      const headers = params.status && params.status !== 'approved' ? await authHeaders() : {};
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`Gagal mengambil data properti (HTTP ${res.status})`);
      const data = await res.json();
      return Array.isArray(data) ? data.map(normalizeListing) : [];
    } catch (err) {
      console.error('Error d1Api.getListings:', err);
      // Halaman yang perlu membedakan "kosong" vs "gagal" (mis. Beranda)
      // minta lewat { throwOnError: true }. Yang lain tetap dapat [] seperti biasa.
      if (params.throwOnError) throw err;
      return [];
    }
  },

  // Tanya AI: kirim pertanyaan bahasa bebas (atau intent hasil edit chip)
  // ke Worker. Mengembalikan { intent, chips, total, results, relaksasi,
  // saranLanjutan, sumber } atau melempar error supaya halaman Cari bisa
  // jatuh ke pencarian biasa bila API AI tidak tersedia.
  async aiSearch({ query, intent, intentSebelumnya } = {}) {
    const res = await fetch(`${API_BASE_URL}/ai-search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query || '',
        intent: intent || null,
        intentSebelumnya: intentSebelumnya || null,
        anon_id: getAnonId(),
      }),
    });
    if (!res.ok) throw new Error(`Tanya AI gagal (HTTP ${res.status})`);
    const data = await res.json();
    return {
      ...data,
      results: (data.results || []).map((r) => ({
        ...r,
        listing: normalizeListing(r.listing),
      })),
    };
  },

  // Total iklan approved per jenis (& kota/kabupaten) untuk jumlah halaman. null kalau gagal.
  async getListingsCount({ type, kabupaten, minPrice, maxPrice, excludeTypes } = {}) {
    try {
      const qs = new URLSearchParams();
      if (type) qs.set('type', type);
      if (kabupaten) qs.set('kabupaten', kabupaten);
      if (minPrice) qs.set('minPrice', minPrice);
      if (maxPrice) qs.set('maxPrice', maxPrice);
      if (excludeTypes && excludeTypes.length) qs.set('excludeTypes', excludeTypes.join(','));
      const res = await fetch(`${API_BASE_URL}/listings/count?${qs.toString()}`);
      if (!res.ok) throw new Error('Gagal menghitung iklan');
      const data = await res.json();
      return Number.isFinite(data?.total) ? data.total : null;
    } catch (err) {
      console.error('Error d1Api.getListingsCount:', err);
      return null;
    }
  },

  // Daftar kota/kabupaten + jumlah iklan untuk dropdown filter lokasi di beranda.
  // Bentuk: [{ value: 'kota bandung', label: 'Kota Bandung', total: 12 }]
  async getLocationOptions({ type } = {}) {
    try {
      const qs = new URLSearchParams();
      if (type) qs.set('type', type);
      const res = await fetch(`${API_BASE_URL}/listings/locations?${qs.toString()}`);
      if (!res.ok) throw new Error('Gagal mengambil daftar lokasi');
      const data = await res.json();
      return Array.isArray(data)
        ? data.map((o) => ({ value: String(o.value), label: String(o.label), total: Number(o.total) || 0 }))
        : [];
    } catch (err) {
      console.error('Error d1Api.getLocationOptions:', err);
      return [];
    }
  },

  // Rekomendasi "Rumah Lain": se-kabupaten, harga mirip (dihitung di server)
  async getRelatedListings(id, limit = 4) {
    try {
      const res = await fetch(`${API_BASE_URL}/listings/${encodeURIComponent(id)}/related?limit=${limit}`);
      if (!res.ok) throw new Error('Gagal mengambil iklan terkait');
      const data = await res.json();
      return Array.isArray(data) ? data.map(normalizeListing) : [];
    } catch (err) {
      console.error('Error d1Api.getRelatedListings:', err);
      return [];
    }
  },

  // Ambil detail 1 properti
  async getListingById(id) {
    try {
      const res = await fetch(`${API_BASE_URL}/listings/${id}`);
      if (!res.ok) throw new Error('Properti tidak ditemukan');
      const data = await res.json();
      return normalizeListing(data);
    } catch (err) {
      console.error('Error d1Api.getListingById:', err);
      return null;
    }
  },

  // Catat 1 "dilihat" buat listing ini (dedup per hari, lihat Worker).
  // Sengaja gak "throw" kalau gagal -- fitur ini cuma pelengkap, gak
  // boleh sampai bikin halaman iklan gagal tampil gara-gara ini error.

  // Detail ruko/tanah lewat slug judul (/ruko/:slug, /tanah/:slug), tanpa ID.
  async getListingBySlug(type, slug) {
    try {
      const res = await fetch(`${API_BASE_URL}/${type}/${encodeURIComponent(slug)}`);
      if (!res.ok) return null;
      const data = await res.json();
      return normalizeListing(data);
    } catch (err) {
      console.error('Error d1Api.getListingBySlug:', err);
      return null;
    }
  },

  async getRukoBySlug(slug) {
    return this.getListingBySlug('ruko', slug);
  },

  async getTanahBySlug(slug) {
    return this.getListingBySlug('tanah', slug);
  },

  async recordListingView(listingId) {
    try {
      await fetch(`${API_BASE_URL}/listings/${listingId}/view`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anon_id: getAnonId() }),
      });
    } catch (err) {
      console.error('Error d1Api.recordListingView:', err);
    }
  },

  // Simpan properti baru / edit properti lama (upsert berdasarkan id) ke Cloudflare D1
  // Wajib login -- Worker menolak kalau tidak ada token valid.
  async createListing(data) {
    try {
      const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
      const res = await fetch(`${API_BASE_URL}/listings`, {
        method: 'POST',
        headers,
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal menyimpan properti');
      return result;
    } catch (err) {
      console.error('Error d1Api.createListing:', err);
      throw err;
    }
  },

  // Update status listing (approved / rejected / pending) -- ADMIN ONLY di server
  async updateListingStatus(id, status) {
    try {
      const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
      const res = await fetch(`${API_BASE_URL}/listings/${id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal mengubah status');
      return result;
    } catch (err) {
      console.error('Error d1Api.updateListingStatus:', err);
      throw err;
    }
  },

  // Tandai 1 listing (atau sejumlah `amount` unit dari listing perumahan)
  // sebagai terjual. Cuma pemilik iklan atau admin yang bisa (dicek server).
  async markListingSold(id, amount = 1) {
    try {
      const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
      const res = await fetch(`${API_BASE_URL}/listings/${id}/mark-sold`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ amount }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal menandai terjual');
      return result;
    } catch (err) {
      console.error('Error d1Api.markListingSold:', err);
      throw err;
    }
  },

  // Ambil total unit terjual milik 1 penjual (ditampilkan di halaman profil)
  async getSellerStats(uid) {
    try {
      const res = await fetch(`${API_BASE_URL}/sellers/${uid}`);
      if (!res.ok) return { uid, sold_units: 0 };
      return await res.json();
    } catch (err) {
      console.error('Error d1Api.getSellerStats:', err);
      return { uid, sold_units: 0 };
    }
  },

  // Catat 1 event analytics (pageview / whatsapp_click / search).
  // Fire-and-forget -- kalau gagal (misal lagi offline), diamkan aja,
  // jangan sampai ganggu pengalaman user.
  async logEvent(eventType, extra = {}) {
    try {
      await fetch(`${API_BASE_URL}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_type: eventType, ...extra }),
      });
    } catch (err) {
      // sengaja diabaikan
    }
  },

  // Ambil data buat dashboard statistik Admin. ADMIN ONLY di server.
  // period: 'today' | 'month' | 'lastmonth'
  async getAdminStats(period = 'today') {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_BASE_URL}/admin/stats?period=${period}`, { headers });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.error('Error d1Api.getAdminStats:', err);
      return null;
    }
  },

  // Keyword pencarian pengunjung per periode. ADMIN ONLY di server.
  async getSearchKeywords(period = 'today') {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_BASE_URL}/admin/search-keywords?period=${period}`, { headers });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data?.keywords) ? data.keywords : [];
    } catch (err) {
      console.error('Error d1Api.getSearchKeywords:', err);
      return null;
    }
  },

  // Ambil semua akun Premium (buat dipakai di seluruh situs & halaman Admin) -- publik
  async getPremiumAccounts() {
    try {
      const res = await fetch(`${API_BASE_URL}/premium`);
      if (!res.ok) return [];
      return await res.json();
    } catch (err) {
      console.error('Error d1Api.getPremiumAccounts:', err);
      return [];
    }
  },

  // Tambah/update 1 akun jadi Premium. ADMIN ONLY di server.
  async addPremiumAccount(uid, label) {
    const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
    const res = await fetch(`${API_BASE_URL}/premium`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ uid, label }),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result?.error || 'Gagal menambah akun premium');
    return result;
  },

  // Cabut status Premium 1 akun. ADMIN ONLY di server.
  async removePremiumAccount(uid) {
    const headers = await authHeaders();
    const res = await fetch(`${API_BASE_URL}/premium/${uid}`, { method: 'DELETE', headers });
    const result = await res.json();
    if (!res.ok) throw new Error(result?.error || 'Gagal mencabut akun premium');
    return result;
  },

  // Ambil profil (nama/foto/deskripsi) yang bisa diedit milik 1 user -- publik.
  // Kalau user belum pernah isi profil, name/photo/description balik null,
  // pemanggil (Posting.jsx / SellerProfile.jsx) yang urus fallback-nya.
  async getProfile(uid) {
    try {
      const res = await fetch(`${API_BASE_URL}/profile/${uid}`);
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.error('Error d1Api.getProfile:', err);
      return null;
    }
  },

  // Cari profil berdasarkan username (dipakai halaman /u/:username).
  // Balik null kalau username gak ketemu (bukan throw), biar gampang
  // dicek pemanggilnya.
  async getProfileByUsername(username) {
    try {
      const res = await fetch(`${API_BASE_URL}/profile/username/${encodeURIComponent(username)}`);
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.error('Error d1Api.getProfileByUsername:', err);
      return null;
    }
  },

  // Simpan/update profil MILIK SENDIRI. Server ambil uid dari token,
  // jadi tidak mungkin dipakai untuk ubah profil orang lain.
  async updateProfile({ name, photo, description, username }) {
    const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
    let res;
    try {
      res = await fetch(`${API_BASE_URL}/profile`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ name, photo, description, username }),
      });
    } catch (err) {
      // Ini kegagalan jaringan BENERAN (offline, DNS gagal, dsb) --
      // bukan error dari server. Kasih pesan yang jelas, bukan pesan
      // teknis browser ("Failed to fetch") yang bikin bingung.
      throw new Error('Tidak bisa terhubung ke server. Cek koneksi internet kamu dan coba lagi.');
    }

    // 409 = username udah dipakai orang lain -- kasih pesan yang jelas
    // & spesifik, jangan sampai jatuh ke pesan generik.
    if (res.status === 409) {
      throw new Error('Username telah digunakan, coba username lain.');
    }

    let result;
    try {
      result = await res.json();
    } catch (err) {
      throw new Error('Gagal menyimpan profil, coba lagi.');
    }

    if (!res.ok) throw new Error(result?.error || 'Gagal menyimpan profil');
    return result;
  },

  // Hapus properti -- pemilik iklan ATAU admin (dicek server)
  async deleteListing(id) {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_BASE_URL}/listings/${id}`, {
        method: 'DELETE',
        headers,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal menghapus properti');
      return result;
    } catch (err) {
      console.error('Error d1Api.deleteListing:', err);
      throw err;
    }
  },

  // Cek apakah 1 listing sudah disimpan oleh user ini
  async isListingSaved(uid, listingId) {
    try {
      const qs = new URLSearchParams({ uid, listingId });
      const headers = await authHeaders();
      const res = await fetch(`${API_BASE_URL}/saved/status?${qs.toString()}`, { headers });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data.saved;
    } catch (err) {
      console.error('Error d1Api.isListingSaved:', err);
      return false;
    }
  },

  // Simpan listing ke daftar simpanan user
  async saveListing(uid, listingId) {
    try {
      const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
      const res = await fetch(`${API_BASE_URL}/saved`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ uid, listingId }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal menyimpan listing');
      return result;
    } catch (err) {
      console.error('Error d1Api.saveListing:', err);
      throw err;
    }
  },

  // Batalkan simpan (unsave) listing dari daftar simpanan user
  async unsaveListing(uid, listingId) {
    try {
      const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
      const res = await fetch(`${API_BASE_URL}/saved`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ uid, listingId }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result?.error || 'Gagal membatalkan simpan listing');
      return result;
    } catch (err) {
      console.error('Error d1Api.unsaveListing:', err);
      throw err;
    }
  },

  // Ambil semua listing yang disimpan user ini (data lengkap)
  async getSavedListings(uid) {
    try {
      const qs = new URLSearchParams({ uid });
      const headers = await authHeaders();
      const res = await fetch(`${API_BASE_URL}/saved?${qs.toString()}`, { headers });
      if (!res.ok) throw new Error('Gagal mengambil listing tersimpan');
      const data = await res.json();
      return Array.isArray(data) ? data.map(normalizeListing) : [];
    } catch (err) {
      console.error('Error d1Api.getSavedListings:', err);
      return [];
    }
  },
};

    
