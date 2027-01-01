import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { d1Api } from '../lib/d1Api';
import { r2Uploader } from '../lib/r2Uploader';
import { slugifyTitle } from '../lib/slugify';
import { useAuth } from '../context/AuthContext';
import { isAdmin } from '../lib/admin';
import { isPremium, FREE_LISTING_LIMIT, PREMIUM_LISTING_LIMIT } from '../lib/premium';
import { usePremium } from '../context/PremiumContext';
import LocationAutocomplete from '../components/LocationAutocomplete';
import InfoTip from '../components/InfoTip';
import { FaChevronDown, FaChevronUp } from 'react-icons/fa';
import CheckboxDropdown from '../components/CheckboxDropdown';
import {
  OVERVIEW_SECTIONS,
  isOverviewLocked,
  toggleOverview,
  setChoice,
  cleanOverview,
  normalizeAir,
  SERTIFIKAT_OPTIONS,
  parseSertifikat,
  toggleSertifikat,
} from '../lib/overview';

const PREMIUM_WHATSAPP = '6285156222635';
const PREMIUM_PRICE_LABEL = 'Rp299.000/tahun';

const AIR_OPTIONS = ['PDAM', 'PAM Desa', 'Sumur Dangkal', 'Jet Pump', 'Submersible', 'Artesis', 'Lainnya'];
// Daya listrik PLN yang umum dipakai di rumah tinggal Indonesia, dari yang
// terkecil sampai yang biasa dipakai rumah besar/mewah.
const ELECTRICITY_OPTIONS = [
  '450 VA',
  '900 VA',
  '1300 VA',
  '2200 VA',
  '3500 VA',
  '4400 VA',
  '5500 VA',
  '6600 VA',
  '7700 VA',
  '10600 VA',
  '13200 VA',
  '16500 VA',
  '22000 VA',
  '23000 VA',
  'Lainnya',
];

const MATERIAL_FIELDS = [
  { key: 'materialPondasi', label: 'Pondasi', options: ['Batu Kali', 'Footplat / Cakar Ayam', 'Straus Pile / Bore Pile', 'Tiang Pancang'] },
  { key: 'materialDinding', label: 'Dinding', options: ['Bata Ringan (Hebel)', 'Bata Merah', 'Batako', 'Panel Beton Precast'] },
  { key: 'materialAtap', label: 'Penutup Atap', options: ['Genteng Beton', 'Genteng Keramik', 'Genteng Metal', 'Atap UPVC', 'Genteng Tanah Liat'] },
  { key: 'materialKusen', label: 'Kusen', options: ['Aluminium', 'Kayu', 'UPVC', 'Besi Hollow / Steel Frame'] },
  { key: 'materialLantai', label: 'Lantai', options: ['Granit Tile (Homogeneous Tile)', 'Keramik', 'Marmer / Granit Alam', 'Floor Hardener / Acian'] },
  { key: 'materialKloset', label: 'Kloset', options: ['Duduk', 'Jongkok'] },
];

const TYPE_LABELS = {
  pribadi: 'Pribadi',
  perumahan: 'Perumahan',
  ruko: 'Ruko',
  tanah: 'Tanah',
};

const CICILAN_TYPES = ['perumahan', 'ruko', 'tanah'];

// Overview yang relevan buat tanah (tanpa lantai/carport/furnished/dll).
const TANAH_OVERVIEW_KEYS = new Set([
  'hook', 'hadap_utara', 'hadap_timur', 'hadap_selatan', 'hadap_barat',
  'nego', 'harga_net', 'kpr', 'cash',
  'cctv', 'security_24', 'one_gate', 'perumahan', 'cluster', 'bebas_banjir',
  'jalan_1_mobil', 'jalan_2_mobil', 'jalan_3_mobil',
  'dekat_pasar', 'dekat_tol', 'dekat_sekolah', 'dekat_rs', 'dekat_transportasi',
  'taman',
]);

// Overview yang relevan buat ruko (tanpa furnished/taman/balkon/smart home
// dan label hunian seperti perumahan/cluster).
const RUKO_OVERVIEW_KEYS = new Set([
  'hook', 'hadap_utara', 'hadap_timur', 'hadap_selatan', 'hadap_barat',
  'lantai_1', 'lantai_2', 'lantai_3', 'lantai_4', 'lantai_5',
  'carport_1', 'carport_2', 'carport_3', 'carport_4', 'carport_5',
  'siap_huni',
  'nego', 'harga_net', 'kpr', 'cash',
  'cctv', 'security_24', 'one_gate', 'bebas_banjir',
  'jalan_1_mobil', 'jalan_2_mobil', 'jalan_3_mobil',
  'dekat_pasar', 'dekat_tol', 'dekat_rs', 'dekat_transportasi',
  'garasi',
]);

const emptyForm = {
  type: 'pribadi',
  // Opsional -- kalau dikosongin, judul di-generate otomatis dari
  // Tipe + Lokasi pas submit (lihat handleSubmit).
  title: '',
  priceRaw: '',
  cicilanRaw: '',
  location: null,
  luasTanah: '',
  luasBangunan: '',
  unitTersedia: '',
  bedrooms: '',
  bathrooms: '',
  bedroomsExtra: '',
  bathroomsExtra: '',
  lebarMuka: '',
  tahunBangun: '',
  electricity: '',
  air: '',
  sertifikat: '',
  videoUrl: '',
  overview: [],
  description: '',
  whatsapp: '',
  materialPondasi: '',
  materialDinding: '',
  materialAtap: '',
  materialKusen: '',
  materialLantai: '',
  materialKloset: '',
  perumahanName: '',
  perumahanPhoto: '', // URL foto lama (mode edit); file barunya di state perumahanPhotoFile
};

const MAX_PHOTOS = 15;
const MAX_UNIT_TYPES = 5;

// Kamar disimpan sebagai TOTAL + jumlah kamar pembantu, tapi di form diisi
// terpisah (mis. 4 dan 1). Dua fungsi ini menerjemahkan bolak-balik.
function splitRooms(total, extra) {
  const t = Number(total) || 0;
  const e = Math.min(Math.max(Number(extra) || 0, 0), t);
  return { main: t ? String(t - e) : '', extra: e ? String(e) : '' };
}
function totalRooms(main, extra) {
  const total = (Number(main) || 0) + (Number(extra) || 0);
  return total > 0 ? total : null;
}
function extraRooms(extra) {
  return Math.max(Number(extra) || 0, 0);
}

function emptyUnitType() {
  return {
    key: `t${Date.now()}${Math.random().toString(36).slice(2)}`,
    name: '',
    priceRaw: '',
    priceDisplay: '',
    cicilanRaw: '',
    cicilanDisplay: '',
    luasTanah: '',
    luasBangunan: '',
    bedrooms: '',
    bathrooms: '',
    bedroomsExtra: '',
    bathroomsExtra: '',
    electricity: '',
    // Foto khusus tipe ini (opsional). Kalau kosong, halaman detail
    // otomatis pakai foto rumah utama di atas.
    files: [],
    previews: [],
    existingImages: [],
  };
}

function formatThousands(digits) {
  if (!digits) return '';
  return new Intl.NumberFormat('id-ID').format(Number(digits));
}

export default function Posting() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditMode = Boolean(id);

  const [form, setForm] = useState(emptyForm);
  // Dipakai di banyak tempat (validasi submit + tampilan form), jadi
  // didefinisikan di level atas komponen (setelah state `form` ada),
  // bukan di dalam handleSubmit.
  const isMultiType = form.type === 'perumahan';
  const [priceDisplay, setPriceDisplay] = useState('');
  const [cicilanDisplay, setCicilanDisplay] = useState('');
  // Foto utama: SATU daftar berurutan (foto lama + foto baru bercampur) supaya
  // bisa ditahan lalu ditarik untuk mengubah urutan. Foto pertama = foto utama.
  // { id, kind: 'existing' | 'new', src, file? }
  const [photos, setPhotos] = useState([]);
  const [draggingId, setDraggingId] = useState(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const photoRefs = useRef({});
  const photoCounter = useRef(0);
  const dragCleanupRef = useRef(null);
  useEffect(() => () => dragCleanupRef.current?.(), []);
  const [submitting, setSubmitting] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(isEditMode);
  const [error, setError] = useState('');
  const [listingCount, setListingCount] = useState(null);
  const [phoneLimitReached, setPhoneLimitReached] = useState(false);
  const [materialOpen, setMaterialOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false); // tertutup di awal, seperti Material
  const [perumahanPhotoFile, setPerumahanPhotoFile] = useState(null);
  const [perumahanPhotoPreview, setPerumahanPhotoPreview] = useState('');
  // Tipe unit (khusus kategori Perumahan, misal "Tipe 36/72" / "Tipe 45/90"),
  // maks MAX_UNIT_TYPES tipe per listing. Field lain (foto, lokasi, deskripsi,
  // dll) tetap 1 untuk semua tipe -- cuma harga/cicilan/luas/kamar/listrik
  // yang beda per tipe.
  const [unitTypes, setUnitTypes] = useState([emptyUnitType()]);

  const userIsAdmin = isAdmin(user);
  const { premiumMap } = usePremium();
  const userIsPremium = isPremium(user, premiumMap);
  const listingLimit = userIsAdmin ? Infinity : userIsPremium ? PREMIUM_LISTING_LIMIT : FREE_LISTING_LIMIT;
  const limitReached = !isEditMode && listingCount !== null && listingCount >= listingLimit;

  // Kategori yang boleh dipilih, beda-beda tergantung role:
  //  - Admin (centang kuning) & Premium (centang biru): semua, termasuk
  //    Ruko & Tanah
  //  - User biasa: Pribadi saja (Ruko & Tanah terkunci, dicek juga di server)
  // Mode edit iklan ruko/tanah milik sendiri tetap boleh walau premium habis.
  const typeOptions = userIsAdmin || userIsPremium
    ? ['pribadi', 'ruko', 'tanah', 'perumahan']
    : isEditMode && (form.type === 'ruko' || form.type === 'tanah')
      ? ['pribadi', form.type]
      : ['pribadi'];
  const isTanah = form.type === 'tanah';
  const isRuko = form.type === 'ruko';
  // Overview yang ditampilkan/disimpan per tipe (null = semua).
  const overviewKeys = isTanah ? TANAH_OVERVIEW_KEYS : isRuko ? RUKO_OVERVIEW_KEYS : null;
  // Pratinjau harga per m² khusus tanah, muncul kalau harga & luas terisi.
  const hargaPerM2 =
    isTanah && Number(form.priceRaw) > 0 && Number(form.luasTanah) > 0
      ? Math.round(Number(form.priceRaw) / Number(form.luasTanah))
      : null;

  // Cek limit listing milik user dari Cloudflare D1
  useEffect(() => {
    if (isEditMode || !user || userIsAdmin) return;
    let cancelled = false;

    async function loadCount() {
      try {
        // owner + status:'all' -> hitung SEMUA iklan milik user ini,
        // apapun statusnya (pending/approved/rejected), biar limit akurat.
        const userListings = await d1Api.getListings({ owner: user.uid, status: 'all' });
        if (!cancelled && Array.isArray(userListings)) {
          setListingCount(userListings.length);
        }
      } catch (err) {
        console.error('Gagal memuat statistik listing user:', err);
      }
    }

    loadCount();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, user, userIsAdmin]);

  // Mode Edit: Ambil detail data dari D1
  useEffect(() => {
    if (!isEditMode || !user) return;
    let cancelled = false;

    async function loadExisting() {
      setLoadingExisting(true);
      try {
        const data = await d1Api.getListingById(id);
        if (!data) {
          setError('Iklan tidak ditemukan.');
          return;
        }

        const ownerUid = data.ownerUid || data.seller_uid;
        if (ownerUid && ownerUid !== user.uid) {
          setError('Kamu tidak punya akses untuk mengedit iklan ini.');
          return;
        }

        if (cancelled) return;

        let imgs = [];
        try {
          imgs = typeof data.images === 'string' ? JSON.parse(data.images) : data.images;
        } catch (e) {
          imgs = [];
        }

        setForm({
          // Kategori Subsidi sudah dihapus: iklan lama diedit sebagai Pribadi.
          type: data.type === 'subsidi' ? 'pribadi' : data.type || 'pribadi',
          title: data.title || '',
          priceRaw: String(data.price || ''),
          cicilanRaw: data.cicilanPerBulan ? String(data.cicilanPerBulan) : '',
          location: {
            label: data.kecamatan ? `${data.kecamatan} - ${data.kabupaten}` : (data.kabupaten || data.location || ''),
            kabupaten: data.kabupaten || data.location || '',
            kecamatan: data.kecamatan || '',
            lat: data.lat,
            lon: data.lon,
          },
          luasTanah: data.luasTanah ?? '',
          luasBangunan: data.luasBangunan ?? '',
          unitTersedia: data.unitTersedia ?? '',
          bedrooms: splitRooms(data.bedrooms, data.bedroomsExtra).main,
          bedroomsExtra: splitRooms(data.bedrooms, data.bedroomsExtra).extra,
          bathrooms: splitRooms(data.bathrooms, data.bathroomsExtra).main,
          bathroomsExtra: splitRooms(data.bathrooms, data.bathroomsExtra).extra,
          electricity: data.electricity || '',
          air: normalizeAir(data.air),
          lebarMuka: data.lebarMuka ?? '',
          tahunBangun: data.tahunBangun ?? '',
          sertifikat: parseSertifikat(data.sertifikat).join(' & '),
          videoUrl: data.videoUrl || '',
          overview: cleanOverview(data.overview),
          description: data.description || '',
          whatsapp: data.whatsapp || data.seller_phone || '',
          materialPondasi: data.materialPondasi || '',
          materialDinding: data.materialDinding || '',
          materialAtap: data.materialAtap || '',
          materialKusen: data.materialKusen || '',
          materialLantai: data.materialLantai || '',
          materialKloset: data.materialKloset || '',
          perumahanName: data.perumahanName || '',
          perumahanPhoto: data.perumahanPhoto || '',
        });

        if (data.perumahanPhoto) {
          setPerumahanPhotoPreview(data.perumahanPhoto);
        }

        // Tipe unit: kalau listing lama sudah punya unitTypes tersimpan,
        // pakai itu. Kalau belum ada (listing perumahan lama sebelum fitur
        // ini) tapi kategorinya 'perumahan', bikinkan 1 tipe dari data
        // harga/luas/kamar yang sudah ada -- biar gak hilang pas diedit.
        let parsedUnitTypes = [];
        try {
          parsedUnitTypes = typeof data.unitTypes === 'string' ? JSON.parse(data.unitTypes) : data.unitTypes;
        } catch (e) {
          parsedUnitTypes = [];
        }
        if (Array.isArray(parsedUnitTypes) && parsedUnitTypes.length > 0) {
          setUnitTypes(
            parsedUnitTypes.slice(0, MAX_UNIT_TYPES).map((t) => {
              const typeImages = Array.isArray(t.images) ? t.images : [];
              return {
                key: `t${Date.now()}${Math.random().toString(36).slice(2)}`,
                name: t.name || '',
                priceRaw: t.price ? String(t.price) : '',
                priceDisplay: t.price ? formatThousands(String(t.price)) : '',
                cicilanRaw: t.cicilanPerBulan ? String(t.cicilanPerBulan) : '',
                cicilanDisplay: t.cicilanPerBulan ? formatThousands(String(t.cicilanPerBulan)) : '',
                luasTanah: t.luasTanah ?? '',
                luasBangunan: t.luasBangunan ?? '',
                bedrooms: splitRooms(t.bedrooms, t.bedroomsExtra).main,
                bedroomsExtra: splitRooms(t.bedrooms, t.bedroomsExtra).extra,
                bathrooms: splitRooms(t.bathrooms, t.bathroomsExtra).main,
                bathroomsExtra: splitRooms(t.bathrooms, t.bathroomsExtra).extra,
                electricity: t.electricity || '',
                files: [],
                previews: typeImages,
                existingImages: typeImages,
              };
            })
          );
        } else if (data.type === 'perumahan') {
          setUnitTypes([
            {
              key: `t${Date.now()}`,
              name: '',
              priceRaw: String(data.price || ''),
              priceDisplay: formatThousands(String(data.price || '')),
              cicilanRaw: data.cicilanPerBulan ? String(data.cicilanPerBulan) : '',
              cicilanDisplay: data.cicilanPerBulan ? formatThousands(String(data.cicilanPerBulan)) : '',
              luasTanah: data.luasTanah ?? '',
              luasBangunan: data.luasBangunan ?? '',
              bedrooms: splitRooms(data.bedrooms, data.bedroomsExtra).main,
              bedroomsExtra: splitRooms(data.bedrooms, data.bedroomsExtra).extra,
              bathrooms: splitRooms(data.bathrooms, data.bathroomsExtra).main,
              bathroomsExtra: splitRooms(data.bathrooms, data.bathroomsExtra).extra,
              electricity: data.electricity || '',
            },
          ]);
        }

        // Kalau ada material yang sudah keisi (edit iklan lama), buka
        // section-nya otomatis biar user langsung lihat & bisa ubah.
        if (data.materialPondasi || data.materialDinding || data.materialAtap || data.materialKusen || data.materialLantai || data.materialKloset) {
          setMaterialOpen(true);
        }
        // Sama untuk Overview: kalau iklan lama sudah punya pilihan, buka otomatis.
        if (cleanOverview(data.overview).length > 0) {
          setOverviewOpen(true);
        }

        setPriceDisplay(formatThousands(String(data.price || '')));
        setCicilanDisplay(data.cicilanPerBulan ? formatThousands(String(data.cicilanPerBulan)) : '');
        setPhotos((Array.isArray(imgs) ? imgs : []).map((url, i) => ({ id: `e${i}`, kind: 'existing', src: url })));
      } catch (err) {
        console.error('Gagal memuat data iklan:', err);
        setError('Gagal memuat data iklan.');
      } finally {
        if (!cancelled) setLoadingExisting(false);
      }
    }

    loadExisting();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, id, user]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handlePriceChange(e) {
    const digits = e.target.value.replace(/\D/g, '');
    update('priceRaw', digits);
    setPriceDisplay(formatThousands(digits));
  }

  function handleCicilanChange(e) {
    const digits = e.target.value.replace(/\D/g, '');
    update('cicilanRaw', digits);
    setCicilanDisplay(formatThousands(digits));
  }

  function updateUnitType(index, field, value) {
    setUnitTypes((arr) => arr.map((t, i) => (i === index ? { ...t, [field]: value } : t)));
  }

  function handleUnitTypePriceChange(index, e) {
    const digits = e.target.value.replace(/\D/g, '');
    setUnitTypes((arr) =>
      arr.map((t, i) => (i === index ? { ...t, priceRaw: digits, priceDisplay: formatThousands(digits) } : t))
    );
  }

  function handleUnitTypeCicilanChange(index, e) {
    const digits = e.target.value.replace(/\D/g, '');
    setUnitTypes((arr) =>
      arr.map((t, i) => (i === index ? { ...t, cicilanRaw: digits, cicilanDisplay: formatThousands(digits) } : t))
    );
  }

  function addUnitType() {
    setUnitTypes((arr) => (arr.length >= MAX_UNIT_TYPES ? arr : [...arr, emptyUnitType()]));
  }

  function removeUnitType(index) {
    setUnitTypes((arr) => (arr.length <= 1 ? arr : arr.filter((_, i) => i !== index)));
  }

  function unitTypePhotoCount(index) {
    const t = unitTypes[index];
    return t.existingImages.length + t.files.length;
  }

  function handleUnitTypeFiles(index, e) {
    const incoming = Array.from(e.target.files || []);
    const t = unitTypes[index];
    const room = MAX_PHOTOS - (t.existingImages.length + t.files.length);
    const accepted = incoming.slice(0, Math.max(room, 0));
    setUnitTypes((arr) =>
      arr.map((ut, i) => {
        if (i !== index) return ut;
        const combinedFiles = [...ut.files, ...accepted];
        return {
          ...ut,
          files: combinedFiles,
          previews: [...ut.existingImages, ...combinedFiles.map((f) => URL.createObjectURL(f))],
        };
      })
    );
    e.target.value = '';
  }

  function removeUnitTypePhoto(index, photoIndex) {
    setUnitTypes((arr) =>
      arr.map((ut, i) => {
        if (i !== index) return ut;
        if (photoIndex < ut.existingImages.length) {
          const updatedExisting = ut.existingImages.filter((_, pi) => pi !== photoIndex);
          return {
            ...ut,
            existingImages: updatedExisting,
            previews: [...updatedExisting, ...ut.files.map((f) => URL.createObjectURL(f))],
          };
        }
        const fileIdx = photoIndex - ut.existingImages.length;
        const updatedFiles = ut.files.filter((_, fi) => fi !== fileIdx);
        return {
          ...ut,
          files: updatedFiles,
          previews: [...ut.existingImages, ...updatedFiles.map((f) => URL.createObjectURL(f))],
        };
      })
    );
  }

  function handleWhatsappChange(e) {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 13);
    update('whatsapp', digits);
  }

  function totalPhotoCount() {
    return photos.length;
  }

  function handleFiles(e) {
    const incoming = Array.from(e.target.files || []);
    const room = MAX_PHOTOS - photos.length;
    const accepted = incoming.slice(0, Math.max(room, 0));
    if (accepted.length > 0) {
      const added = accepted.map((file) => ({
        id: `n${Date.now()}_${photoCounter.current++}`,
        kind: 'new',
        src: URL.createObjectURL(file),
        file,
      }));
      // Foto yang BARU ditambahkan ditaruh di DEPAN (yang terbaru = paling
      // depan). Kalau memilih beberapa sekaligus, urutan pilihan tetap.
      setPhotos((prev) => [...added, ...prev]);
    }
    e.target.value = '';
  }

  function removePhoto(id) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.kind === 'new') URL.revokeObjectURL(target.src);
      return prev.filter((p) => p.id !== id);
    });
  }

  function movePhoto(id, toIndex) {
    setPhotos((prev) => {
      const from = prev.findIndex((p) => p.id === id);
      if (from < 0 || from === toIndex) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  }

  // Tahan ~0,3 detik lalu tarik ke posisi lain. Gerak sebelum itu dianggap
  // scroll biasa. Jalan untuk jari (HP) maupun mouse.
  function startPhotoPress(e, id) {
    if (e.target.closest('[data-photo-action]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragCleanupRef.current?.();

    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let timer = null;

    const blockScroll = (ev) => {
      if (dragging && ev.cancelable) ev.preventDefault();
    };
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('touchmove', blockScroll);
      dragCleanupRef.current = null;
      setDraggingId(null);
    };
    const onMove = (ev) => {
      if (!dragging) {
        // jari bergeser sebelum tahan cukup lama -> itu scroll, batalkan
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) cleanup();
        return;
      }
      for (const [pid, el] of Object.entries(photoRefs.current)) {
        if (!el || pid === id) continue;
        const r = el.getBoundingClientRect();
        if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
          const to = photosRef.current.findIndex((p) => p.id === pid);
          if (to >= 0) movePhoto(id, to);
          break;
        }
      }
    };

    timer = setTimeout(() => {
      dragging = true;
      setDraggingId(id);
      if (navigator.vibrate) navigator.vibrate(15);
    }, 300);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('touchmove', blockScroll, { passive: false });
    dragCleanupRef.current = cleanup;
  }

    async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (isMultiType) {
      if (!form.location || totalPhotoCount() === 0) {
        setError('Lokasi dan minimal 1 foto wajib diisi.');
        return;
      }
      const incomplete = unitTypes.some(
        (t) => !t.priceRaw || !t.luasBangunan || !t.luasTanah || !t.bedrooms || !t.bathrooms
      );
      if (incomplete) {
        setError('Harga, Luas Bangunan, Luas Tanah, Kamar Tidur, dan Kamar Mandi wajib diisi untuk setiap tipe unit.');
        return;
      }
    } else {
      if (!form.priceRaw || !form.location || totalPhotoCount() === 0) {
        setError('Harga, lokasi, dan minimal 1 foto wajib diisi.');
        return;
      }

      // Tanah: luas tanah WAJIB, luas bangunan tidak relevan.
      if (form.type === 'tanah' ? !form.luasTanah : !form.luasBangunan || !form.luasTanah) {
        setError(
          form.type === 'tanah'
            ? 'Luas Tanah wajib diisi.'
            : 'Luas Bangunan dan Luas Tanah wajib diisi.'
        );
        return;
      }

      // Ruko & Tanah: kamar tidur/mandi opsional, tapi judul WAJIB karena
      // jadi alamat URL /ruko/judul-ruko dan /tanah/judul-tanah.
      if ((form.type === 'ruko' || form.type === 'tanah') && !form.title.trim()) {
        setError(
          `Judul wajib diisi untuk ${form.type} (jadi alamat link /${form.type}/judul-${form.type}).`
        );
        return;
      }
      if (form.type !== 'ruko' && form.type !== 'tanah' && (!form.bedrooms || !form.bathrooms)) {
        setError('Kamar Tidur dan Kamar Mandi wajib diisi.');
        return;
      }
    }

    if (form.whatsapp.length < 10 || form.whatsapp.length > 13) {
      setError('Nomor WhatsApp harus 10-13 digit.');
      return;
    }

    // Cegah akali batas iklan gratis dengan ganti-ganti akun Google: hitung
    // juga berapa iklan yang sudah pakai nomor WhatsApp ini, lintas akun
    // manapun. Admin & Premium gak kena batas ini.
    if (!isEditMode && !userIsAdmin && !userIsPremium) {
      try {
        const listingsWithSamePhone = await d1Api.getListings({ whatsapp: form.whatsapp, status: 'all' });
        if (listingsWithSamePhone.length >= FREE_LISTING_LIMIT) {
          setPhoneLimitReached(true);
          return;
        }
      } catch (err) {
        console.error('Gagal mengecek limit nomor WhatsApp:', err);
      }
    }

    if (form.videoUrl && !/^https?:\/\//i.test(form.videoUrl.trim())) {
      setError('URL video harus diawali http:// atau https://');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Upload Foto Baru ke R2
      // Foto baru yang SUDAH berhasil terunggah di percobaan kirim sebelumnya
      // (uploadedUrl) tidak diunggah lagi -- hemat kuota & batas upload per jam.
      const uploadedById = {};
      photos.forEach((p) => {
        if (p.kind === 'new' && p.uploadedUrl) uploadedById[p.id] = p.uploadedUrl;
      });
      const pending = photos.filter((p) => p.kind === 'new' && !uploadedById[p.id]);
      if (pending.length > 0) {
        await r2Uploader.uploadMany(
          pending.map((p) => p.file),
          (i, url) => {
            const pid = pending[i].id;
            uploadedById[pid] = url;
            setPhotos((prev) => prev.map((p) => (p.id === pid ? { ...p, uploadedUrl: url } : p)));
          }
        );
      }

      // Susun sesuai URUTAN di layar (foto lama & baru bisa bercampur)
      const imageUrls = photos
        .map((p) => (p.kind === 'existing' ? p.src : uploadedById[p.id]))
        .filter(Boolean);

      // Safe Extraction untuk Lokasi
      const locObj = typeof form.location === 'object' && form.location !== null ? form.location : {};
      const kabName = locObj.kabupaten || (typeof form.location === 'string' ? form.location : '') || '';
      const kecName = locObj.kecamatan || '';

      // Penanganan Nama & Foto Penjual: utamakan profil yang sudah diisi
      // sendiri di menu "Profil Saya", kalau belum pernah isi -> fallback
      // ke data bawaan akun Google.
      const savedProfile = await d1Api.getProfile(user.uid).catch(() => null);
      const resolvedOwnerName =
        savedProfile?.name || user?.displayName || (user?.email ? user.email.split('@')[0] : 'Penjual');
      const resolvedOwnerPhoto = savedProfile?.photo || user?.photoURL || '';

      // Tipe unit (khusus kategori Perumahan): kolom harga/luas/kamar/listrik
      // di level listing diisi dari tipe TERMURAH, biar tetap ketemu normal
      // di pencarian & filter harga yang sudah ada.
      let cleanUnitTypes = [];
      if (isMultiType) {
        cleanUnitTypes = await Promise.all(
          unitTypes.map(async (t) => {
            // Upload foto khusus tipe ini kalau ada yang baru dipilih.
            let typeNewUrls = [];
            if (t.files.length > 0) {
              if (typeof r2Uploader?.uploadMany === 'function') {
                typeNewUrls = await r2Uploader.uploadMany(t.files);
              } else if (typeof r2Uploader?.uploadFile === 'function') {
                typeNewUrls = await Promise.all(t.files.map((f) => r2Uploader.uploadFile(f)));
              }
            }
            const typeImages = [...t.existingImages, ...typeNewUrls];
            return {
              name: t.name.trim() || null,
              price: Number(t.priceRaw) || 0,
              cicilanPerBulan: t.cicilanRaw ? Number(t.cicilanRaw) : null,
              luasTanah: t.luasTanah ? Number(t.luasTanah) : null,
              luasBangunan: t.luasBangunan ? Number(t.luasBangunan) : null,
              bedrooms: totalRooms(t.bedrooms, t.bedroomsExtra),
              bedroomsExtra: extraRooms(t.bedroomsExtra),
              bathrooms: totalRooms(t.bathrooms, t.bathroomsExtra),
              bathroomsExtra: extraRooms(t.bathroomsExtra),
              electricity: t.electricity || null,
              // Foto khusus tipe ini. Kosong berarti pakai foto rumah
              // utama (fallback ditangani di halaman detail/Listing.jsx).
              images: typeImages,
            };
          })
        );
      }
      const cheapestType = isMultiType
        ? [...cleanUnitTypes].sort((a, b) => a.price - b.price)[0]
        : null;

      // 2. Susun Payload Presisi Sesuai Listing.jsx
      const payload = {
        // ID pendek (base36 dari timestamp), misal "lz3k9f2a" -- lebih
        // enak dibagikan lewat WhatsApp/link daripada "item_1786601927173".
        // Listing LAMA yang masih format "item_..." tetap jalan normal,
        // ini cuma berlaku buat listing baru mulai dari sekarang.
        id: isEditMode ? id : Date.now().toString(36),
        // Judul manual dari user kalau diisi; kalau dikosongin, tetap
        // auto-generate kayak sebelumnya (Tipe + Lokasi) biar gak ada
        // listing yang judulnya kosong melompong.
        title:
          form.title.trim() ||
          `${TYPE_LABELS[form.type] || 'Rumah'} di ${kecName || kabName || 'Indonesia'}`,
        type: form.type,
        category: TYPE_LABELS[form.type] || 'Rumah',
        price: isMultiType ? cheapestType?.price || 0 : Number(form.priceRaw),
        cicilanPerBulan: isMultiType
          ? cheapestType?.cicilanPerBulan ?? null
          : CICILAN_TYPES.includes(form.type) && form.cicilanRaw
            ? Number(form.cicilanRaw)
            : null,

        // Lokasi
        location: kabName,
        kabupaten: kabName,
        kecamatan: kecName,
        lat: locObj.lat || null,
        lon: locObj.lon || null,

        // Spesifikasi (Sesuai dengan SPEC_ROWS di Listing.jsx)
        luasTanah: isMultiType ? cheapestType?.luasTanah ?? null : form.luasTanah ? Number(form.luasTanah) : null,
        luasBangunan:
          form.type === 'tanah'
            ? null
            : isMultiType
              ? cheapestType?.luasBangunan ?? null
              : form.luasBangunan
                ? Number(form.luasBangunan)
                : null,
        unitTersedia: form.type === 'perumahan' && form.unitTersedia ? Number(form.unitTersedia) : null,
        bedrooms: form.type === 'tanah' ? null : isMultiType ? cheapestType?.bedrooms ?? null : totalRooms(form.bedrooms, form.bedroomsExtra),
        bedroomsExtra: isMultiType ? cheapestType?.bedroomsExtra ?? 0 : extraRooms(form.bedroomsExtra),
        bathrooms: form.type === 'tanah' ? null : isMultiType ? cheapestType?.bathrooms ?? null : totalRooms(form.bathrooms, form.bathroomsExtra),
        bathroomsExtra: isMultiType ? cheapestType?.bathroomsExtra ?? 0 : extraRooms(form.bathroomsExtra),
        electricity: isMultiType ? cheapestType?.electricity ?? null : form.electricity || null,
        air: form.air || null,
        sertifikat: form.sertifikat || null,
        lebarMuka: form.lebarMuka !== '' && Number.isFinite(Number(form.lebarMuka)) ? Number(form.lebarMuka) : null,
        tahunBangun: form.type === 'tanah' ? null : form.tahunBangun !== '' && Number.isFinite(Number(form.tahunBangun)) ? Math.round(Number(form.tahunBangun)) : null,

        // Tipe unit (array, khusus kategori Perumahan)
        unitTypes: isMultiType ? cleanUnitTypes : undefined,

        // Material Bangunan (opsional)
        materialPondasi: form.type === 'tanah' ? null : form.materialPondasi || null,
        materialDinding: form.type === 'tanah' ? null : form.materialDinding || null,
        materialAtap: form.type === 'tanah' ? null : form.materialAtap || null,
        materialKusen: form.type === 'tanah' ? null : form.materialKusen || null,
        materialLantai: form.type === 'tanah' ? null : form.materialLantai || null,
        materialKloset: form.type === 'tanah' ? null : form.materialKloset || null,

        // Detail Tambahan
        videoUrl: form.videoUrl ? form.videoUrl.trim() : null,
        overview: cleanOverview(form.overview).filter(
          (k) =>
            (form.type !== 'tanah' || TANAH_OVERVIEW_KEYS.has(k)) &&
            (form.type !== 'ruko' || RUKO_OVERVIEW_KEYS.has(k))
        ),
        description: form.description || '',
        phone: form.whatsapp || '',
        seller_phone: form.whatsapp || '',
        whatsapp: form.whatsapp || '',

        // Data Penjual (Diambil dari Akun Google)
        seller_uid: user?.uid || '',
        ownerUid: user?.uid || '',
        ownerName: resolvedOwnerName,
        ownerPhoto: resolvedOwnerPhoto,

        // Media & Status
        images: imageUrls,
        status: userIsAdmin ? 'approved' : 'pending',
      };

      // 3. Simpan ke Cloudflare D1
      const saveResult = await d1Api.createListing(payload);

      // URL final: /id/id plus slug dari judul (kalau ada judulnya) biar
      // linknya sekalian SEO-friendly dari awal.
      const titleSlugForUrl = slugifyTitle(payload.title);
      // Ruko & Tanah: URL tanpa ID, pakai slug unik dari server (terkunci,
      // tidak berubah walau judul nanti diedit).
      const finalUrl = payload.type === 'ruko' || payload.type === 'tanah'
        ? `/${payload.type}/${saveResult?.slug || titleSlugForUrl}`
        : titleSlugForUrl
          ? `/id/${payload.id}/${titleSlugForUrl}`
          : `/id/${payload.id}`;

      // 4. Kirim notifikasi email ke admin tiap ada listing BARU (bukan edit)
      // biar gak perlu bolak-balik cek Tinjau Iklan. Pakai FormSubmit yang
      // sama seperti fitur Carikan Properti (sudah aktif ke rauma.contact@gmail.com).
      // Fire-and-forget: gagal kirim email TIDAK menggagalkan posting iklan.
      if (!isEditMode) {
        fetch('https://formsubmit.co/ajax/rauma.contact@gmail.com', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            _subject: 'Listing Baru Diposting - Rauma',
            Judul: payload.title || '(tanpa judul)',
            Harga: `Rp${Number(payload.price || 0).toLocaleString('id-ID')}`,
            Lokasi: `${payload.kecamatan ? payload.kecamatan + ', ' : ''}${payload.kabupaten || payload.location || ''}`,
            Tipe: payload.type || '-',
            Status: payload.status,
            Link: `${window.location.origin}${finalUrl}`,
          }),
        }).catch((err) => console.error('Gagal kirim notifikasi email listing baru:', err));
      }

      // Redirect ke detail iklan
      navigate(finalUrl);
    } catch (err) {
      console.error('Gagal menyimpan iklan:', err);
      setError(`Gagal menyimpan iklan (${err.message || 'Error'}). Coba lagi ya.`);
    } finally {
      setSubmitting(false);
    }
        }
  

  if (loadingExisting) {
    return <div className="mx-auto max-w-xl px-4 py-16 text-center text-ink/50">Memuat data iklan...</div>;
  }

  if (limitReached || phoneLimitReached) {
    const waLink = `https://wa.me/${PREMIUM_WHATSAPP}?text=${encodeURIComponent(
      'Halo, saya mau upgrade akun Rauma saya ke Premium.'
    )}`;
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="font-display text-2xl font-semibold text-navy">Pasang Iklan</h1>
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center">
          <p className="text-3xl">⭐</p>
          <h2 className="mt-2 font-display text-xl font-bold text-navy">
            Batas {FREE_LISTING_LIMIT} Iklan Tercapai
          </h2>
          <p className="mt-2 text-sm text-ink/70">
            {phoneLimitReached
              ? <>Nomor WhatsApp ini sudah dipakai untuk {FREE_LISTING_LIMIT} iklan (walaupun beda akun Google). Bantu kami dengan Upgrade ke <b>Rauma Premium</b> ({PREMIUM_PRICE_LABEL}) buat lanjut posting lebih banyak.</>
              : <>Akun kamu udah punya {listingCount} iklan. Bantu kami dengan Upgrade ke <b>Rauma Premium</b> ({PREMIUM_PRICE_LABEL}) buat lanjut posting lebih banyak.</>}
          </p>

          <ul className="mt-4 space-y-1.5 text-left text-sm text-ink/80">
            <li>✅ Posting iklan maksimal {PREMIUM_LISTING_LIMIT}</li>
            <li>✅ Dapat ceklis biru</li>
            <li>✅ Profil bisa dibuka publik</li>
            <li>✅ Klaim Wilayah listing (tidak ada 2 agent di lokasi sama)</li>
            <li>✅ Buka fitur Perumahan, Ruko &amp; Tanah</li>
            <li>✅ Gratis kartu nama resmi dari Rauma ID</li>
            <li>✅ Gratis posting 1x promo Video rumah di akun TT/IG/FB/YT Rauma.id</li>
          </ul>

          <a
            href={waLink}
            target="_blank"
            rel="noreferrer"
            className="mt-5 flex items-center justify-center gap-2 rounded-full bg-forest px-4 py-3 text-sm font-semibold text-white hover:bg-forest-dark"
          >
            <span aria-hidden>💬</span> Upgrade ke Premium via WhatsApp
          </a>

          <p className="mt-4 text-sm text-ink/80">
            Setiap Rupiah dari biaya ini kami pakai untuk upgrade server dan marketing supaya iklanmu dilihat lebih banyak orang. ♥️
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="font-display text-2xl font-semibold text-navy">
        {isEditMode ? 'Edit Iklan' : 'Pasang Iklan'}
      </h1>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {typeOptions.map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => update('type', t)}
              className={`rounded-full border px-5 py-2 text-sm font-semibold transition-colors ${
                form.type === t
                  ? 'border-navy bg-navy text-white'
                  : 'border-line bg-white text-ink/60'
              }`}
            >
              {TYPE_LABELS[t] || t}
            </button>
          ))}
        </div>
        <p className="-mt-3 text-xs text-ink/40">
          Tanah &amp; Ruko khusus akun premium/admin.
        </p>
        {!userIsAdmin && (
          <p className="-mt-3 text-xs text-ink/40">
            Iklan kamu akan ditinjau dulu sebelum tayang publik (biasanya cepat).
          </p>
        )}

        <div>
          <label className="mb-2 block text-sm font-semibold text-ink">
            {isTanah ? 'Foto Tanah' : isRuko ? 'Foto Ruko' : 'Foto Rumah'} <span className="font-normal text-ink/40">(maks. {MAX_PHOTOS}, pilih beberapa sekaligus)</span>
          </label>
          {totalPhotoCount() < MAX_PHOTOS && (
            <label className="flex h-28 w-28 cursor-pointer items-center justify-center rounded-xl bg-ink/70 text-3xl text-white hover:bg-ink/80">
              +
              <input type="file" accept="image/*" multiple onChange={handleFiles} className="hidden" />
            </label>
          )}
          {photos.length > 0 && (
            <>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {photos.map((p, i) => (
                  <div
                    key={p.id}
                    ref={(el) => {
                      photoRefs.current[p.id] = el;
                    }}
                    onPointerDown={(e) => startPhotoPress(e, p.id)}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`relative aspect-square select-none rounded-lg transition-transform [-webkit-touch-callout:none] ${
                      draggingId === p.id ? 'z-10 scale-105 opacity-80 shadow-lg ring-2 ring-forest' : ''
                    }`}
                  >
                    <img
                      src={p.src}
                      alt={`foto ${i + 1}`}
                      draggable={false}
                      className="pointer-events-none h-full w-full rounded-lg object-cover"
                    />
                    {i === 0 ? (
                      <span className="absolute bottom-1 left-1 rounded bg-forest px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Utama
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-photo-action
                        onClick={() => movePhoto(p.id, 0)}
                        className="absolute bottom-1 left-1 rounded bg-ink/70 px-1.5 py-0.5 text-[10px] text-white"
                      >
                        Jadikan utama
                      </button>
                    )}
                    <button
                      type="button"
                      data-photo-action
                      onClick={() => removePhoto(p.id)}
                      aria-label="Hapus foto"
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-xs text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink/40">
                Tahan lalu tarik foto untuk mengubah urutan. Foto pertama jadi foto utama.
              </p>
            </>
          )}
        </div>

        {!isMultiType && (
          <div className={CICILAN_TYPES.includes(form.type) ? 'grid grid-cols-2 gap-4' : ''}>
            <Field label="Harga">
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="100.000.000"
                  value={priceDisplay}
                  onChange={handlePriceChange}
                  className="w-full rounded-xl border border-line bg-white py-3 pl-10 pr-4 text-ink placeholder:text-ink/40 outline-none focus:border-forest"
                />
              </div>
            </Field>

            {CICILAN_TYPES.includes(form.type) && (
              <Field label="Cicilan Mulai dari">
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="2.500.000"
                    value={cicilanDisplay}
                    onChange={handleCicilanChange}
                    className="w-full rounded-xl border border-line bg-white py-3 pl-10 pr-4 text-ink placeholder:text-ink/40 outline-none focus:border-forest"
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink/40">Opsional. Cicilan per bulan, tampil berdampingan dengan harga jual.</p>
              </Field>
            )}
          </div>
        )}

        {hargaPerM2 !== null && (
          <p className="-mt-3 text-sm text-ink/60">
            Harga per m²: <span className="font-semibold text-navy">Rp{formatThousands(String(hargaPerM2))}/m²</span>
          </p>
        )}

        <Field
          label={isTanah || isRuko ? 'Judul Listing *' : 'Judul Listing'}
          info={
            isTanah || form.type === 'ruko'
              ? `Wajib. Judul ini jadi alamat link /${form.type}/judul-${form.type}.`
              : 'Opsional. Kalau dikosongin, judul dibuat otomatis dari Tipe + Lokasi.'
          }
        >
          <input
            type="text"
            value={form.title}
            onChange={(e) => update('title', e.target.value)}
            placeholder={isTanah ? 'Contoh: Tanah kavling siap bangun di Antapani' : isRuko ? 'Contoh: Ruko 2 lantai di main road Antapani' : 'Contoh: Dijual rumah murah dan cantik di Bandung'}
            maxLength={120}
            className="w-full rounded-xl border border-line bg-white px-4 py-3 text-ink placeholder:text-ink/40 outline-none focus:border-forest"
          />
        </Field>

        <Field label="Lokasi" info="Jika lokasi tidak ada, tulis alamat lengkap di deskripsi">
          <LocationAutocomplete
            value={form.location}
            onSelect={(loc) => update('location', loc)}
            placeholder="Cari Kecamatan..."
          />
        </Field>

        {isMultiType && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-ink">
                Tipe Unit <span className="font-normal text-ink/40">(maks. {MAX_UNIT_TYPES})</span>
              </label>
              {unitTypes.length < MAX_UNIT_TYPES && (
                <button
                  type="button"
                  onClick={addUnitType}
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  + Tambah Tipe
                </button>
              )}
            </div>

            {unitTypes.map((t, idx) => (
              <div key={t.key} className="rounded-xl border border-line bg-white p-4 space-y-4">
                {/* Nama Tipe: disembunyikan kalau cuma 1 tipe doang (gak
                    perlu dibedain namanya). Begitu ada 2+ tipe, field ini
                    muncul di SEMUA card -- termasuk card pertama -- biar
                    tiap tipe bisa dibedain. */}
                {unitTypes.length > 1 && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={t.name}
                      onChange={(e) => updateUnitType(idx, 'name', e.target.value)}
                      placeholder="Nama Tipe (misal: Tipe 36/72)"
                      className="input flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => removeUnitType(idx)}
                      aria-label="Hapus tipe ini"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink/40 hover:bg-ink/10 hover:text-red-600"
                    >
                      ×
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <Field label="Harga">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="100.000.000"
                        value={t.priceDisplay}
                        onChange={(e) => handleUnitTypePriceChange(idx, e)}
                        className="w-full rounded-xl border border-line bg-white py-3 pl-10 pr-4 text-ink placeholder:text-ink/40 outline-none focus:border-forest"
                      />
                    </div>
                  </Field>
                  <Field label="Cicilan Mulai dari">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/50">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="2.500.000"
                        value={t.cicilanDisplay}
                        onChange={(e) => handleUnitTypeCicilanChange(idx, e)}
                        className="w-full rounded-xl border border-line bg-white py-3 pl-10 pr-4 text-ink placeholder:text-ink/40 outline-none focus:border-forest"
                      />
                    </div>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Field label="Luas Tanah (m²)">
                    <input
                      type="number"
                      value={t.luasTanah}
                      onChange={(e) => updateUnitType(idx, 'luasTanah', e.target.value)}
                      placeholder="Masukkan luas tanah"
                      className="input"
                    />
                  </Field>
                  <Field label="Luas Bangunan (m²)">
                    <input
                      type="number"
                      value={t.luasBangunan}
                      onChange={(e) => updateUnitType(idx, 'luasBangunan', e.target.value)}
                      placeholder="Masukkan luas bangunan"
                      className="input"
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <Field label="Kamar Tidur">
                    <RoomInput
                      main={t.bedrooms}
                      extra={t.bedroomsExtra}
                      onMain={(v) => updateUnitType(idx, 'bedrooms', v)}
                      onExtra={(v) => updateUnitType(idx, 'bedroomsExtra', v)}
                    />
                  </Field>
                  <Field label="Kamar Mandi">
                    <RoomInput
                      main={t.bathrooms}
                      extra={t.bathroomsExtra}
                      onMain={(v) => updateUnitType(idx, 'bathrooms', v)}
                      onExtra={(v) => updateUnitType(idx, 'bathroomsExtra', v)}
                    />
                  </Field>
                </div>
                <p className="-mt-2 text-[11px] text-ink/40">Kolom kecil di kanan = kamar pembantu (opsional). Contoh 4+1.</p>

                <Field label="Daya Listrik">
                  <select
                    value={t.electricity}
                    onChange={(e) => updateUnitType(idx, 'electricity', e.target.value)}
                    className="input"
                  >
                    <option value="">Pilih Daya Listrik</option>
                    {ELECTRICITY_OPTIONS.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>

                {/* Foto Tipe Ini: card PERTAMA (idx 0) SELALU pakai foto
                    "Foto Rumah" utama di atas, jadi field override ini
                    disembunyikan permanen di card pertama -- gak perlu
                    ditanya dobel. Baru muncul mulai card ke-2 dst, biar
                    tiap tipe tambahan bisa punya foto beda. */}
                {idx > 0 && (
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-ink">
                      Foto Tipe Ini{' '}
                      <span className="font-normal text-ink/40">(opsional, maks. {MAX_PHOTOS})</span>
                    </label>
                    <p className="mb-2 text-xs text-ink/40">
                      Kalau diisi, ini yang ditampilkan waktu calon pembeli pilih tipe ini. Kalau
                      dikosongkan, dipakai foto rumah utama di atas.
                    </p>
                    {unitTypePhotoCount(idx) < MAX_PHOTOS && (
                      <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-xl bg-ink/70 text-2xl text-white hover:bg-ink/80">
                        +
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(e) => handleUnitTypeFiles(idx, e)}
                          className="hidden"
                        />
                      </label>
                    )}
                    {t.previews.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {t.previews.map((src, pi) => (
                          <div key={pi} className="relative h-16 w-16">
                            <img
                              src={src}
                              alt={`preview tipe ${idx + 1} - ${pi + 1}`}
                            className="h-16 w-16 rounded-lg object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removeUnitTypePhoto(idx, pi)}
                            aria-label="Hapus foto"
                            className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-xs text-white"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <p className="text-xs text-ink/40">
              Kalau ada lebih dari 1 tipe, calon pembeli bisa pilih-pilih tipe di halaman detail iklan.
            </p>
          </div>
        )}

        {!isMultiType && (
          <div className={isTanah ? '' : 'grid grid-cols-2 gap-4'}>
            <Field label={isTanah || isRuko ? 'Luas Tanah (m²) *' : 'Luas Tanah (m²)'}>
              <input
                type="number"
                value={form.luasTanah}
                onChange={(e) => update('luasTanah', e.target.value)}
                placeholder="Masukkan luas tanah"
                className="input"
              />
            </Field>
            {!isTanah && (
              <Field label="Luas Bangunan (m²)">
                <input
                  type="number"
                  value={form.luasBangunan}
                  onChange={(e) => update('luasBangunan', e.target.value)}
                  placeholder="Masukkan luas bangunan"
                  className="input"
                />
              </Field>
            )}
          </div>
        )}

        {!isMultiType && !isTanah && (
          <div>
            <div className="grid grid-cols-2 gap-4">
              <Field label={isRuko ? 'Kamar Tidur (opsional)' : 'Kamar Tidur'}>
                <RoomInput
                  main={form.bedrooms}
                  extra={form.bedroomsExtra}
                  onMain={(v) => update('bedrooms', v)}
                  onExtra={(v) => update('bedroomsExtra', v)}
                />
              </Field>
              <Field label={isRuko ? 'Kamar Mandi (opsional)' : 'Kamar Mandi'}>
                <RoomInput
                  main={form.bathrooms}
                  extra={form.bathroomsExtra}
                  onMain={(v) => update('bathrooms', v)}
                  onExtra={(v) => update('bathroomsExtra', v)}
                />
              </Field>
            </div>
            <p className="mt-2 text-[11px] text-ink/40">Kolom kecil di kanan = kamar pembantu (opsional). Contoh 4+1.</p>
          </div>
        )}

        {!isTanah && (
        <Field label="Air">
          <select value={form.air} onChange={(e) => update('air', e.target.value)} className="input">
            <option value="">Pilih Jenis Air</option>
            {AIR_OPTIONS.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </Field>
        )}

        {!isMultiType && !isTanah && (
          <Field label="Daya Listrik">
            <select
              value={form.electricity}
              onChange={(e) => update('electricity', e.target.value)}
              className="input"
            >
              <option value="">Pilih Daya Listrik</option>
              {ELECTRICITY_OPTIONS.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Sertifikat">
          <CheckboxDropdown
            options={SERTIFIKAT_OPTIONS}
            selected={parseSertifikat(form.sertifikat)}
            onToggle={(o) => update('sertifikat', toggleSertifikat(form.sertifikat, o))}
            placeholder="Pilih Sertifikat (boleh lebih dari satu)"
          />
        </Field>

        {/* Satu nilai per iklan (juga untuk iklan multi-tipe). Tampil di Overview. */}
        <div className={isTanah || isRuko ? '' : 'grid grid-cols-2 gap-4'}>
          <Field label="Lebar Muka (m)">
            <input
              type="number"
              min="0"
              step="any"
              value={form.lebarMuka}
              onChange={(e) => update('lebarMuka', e.target.value)}
              placeholder="Contoh: 7"
              className="input"
            />
          </Field>
          {!isTanah && !isRuko && (
          <Field label="Bangunan Tahun">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={form.tahunBangun}
              onChange={(e) => update('tahunBangun', e.target.value)}
              placeholder="Contoh: 2015"
              className="input"
            />
          </Field>
          )}
        </div>

        {form.type === 'perumahan' && (
          <Field label="Unit Tersedia">
            <input
              type="number"
              value={form.unitTersedia}
              onChange={(e) => update('unitTersedia', e.target.value)}
              placeholder="Masukkan jumlah unit tersedia"
              className="input"
            />
          </Field>
        )}

        {!isTanah && !isRuko && (
        <Field label="URL Video" info="Kosongkan jika tidak ada">
          <input
            type="url"
            value={form.videoUrl}
            onChange={(e) => update('videoUrl', e.target.value)}
            placeholder="Masukkan link video jika ada (YouTube/TikTok/Instagram)"
            className="input"
          />
        </Field>
        )}

        {/* Overview: pilihan yang dicentang tampil sebagai label kecil di halaman iklan */}
        <div className="rounded-xl border border-line bg-white">
          <button
            type="button"
            onClick={() => setOverviewOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="text-sm font-semibold text-ink">
              Overview <span className="font-normal text-ink/40">(opsional)</span>
              {form.overview.length > 0 && (
                <span className="ml-2 rounded-full bg-forest/10 px-2 py-0.5 text-xs font-medium text-forest">
                  {form.overview.length} dipilih
                </span>
              )}
            </span>
            {overviewOpen ? (
              <FaChevronUp className="text-ink/50" size={14} />
            ) : (
              <FaChevronDown className="text-ink/50" size={14} />
            )}
          </button>
          {overviewOpen && (
            <div className="space-y-5 border-t border-line px-4 py-4">
              {OVERVIEW_SECTIONS.map((section) => {
                // Tanah: hanya section/item yang relevan (tanpa lantai,
                // carport, furnished, garasi, balkon, smart home).
                const groups = section.groups
                  ? section.groups
                      .map((g) => ({ ...g, items: g.items.filter((i) => !overviewKeys || overviewKeys.has(i.key)) }))
                      .filter((g) => g.items.length > 0)
                  : null;
                const items = section.items
                  ? section.items.filter((i) => !overviewKeys || overviewKeys.has(i.key))
                  : null;
                if (overviewKeys && !(groups?.length || items?.length)) return null;
                section = { ...section, groups, items };
                return (
                section.groups ? (
                  <div key={section.title}>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{section.title}</p>
                    {section.hint && <p className="mt-0.5 text-[11px] text-ink/40">{section.hint}</p>}
                    <div className="mt-2 space-y-3">
                      {section.groups.map((group) => (
                        <div key={group.title}>
                          <p className="text-xs font-medium text-ink/70">{group.title}</p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {group.items.map((item) => {
                              const active = form.overview.includes(item.key);
                              return (
                                <button
                                  key={item.key}
                                  type="button"
                                  aria-pressed={active}
                                  aria-label={item.label}
                                  onClick={() => update('overview', setChoice(form.overview, item.key))}
                                  className={`h-10 w-10 rounded-full border text-sm font-semibold transition ${
                                    active
                                      ? 'border-forest bg-forest text-white'
                                      : 'border-line bg-white text-ink/70'
                                  }`}
                                >
                                  {item.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                <div key={section.title}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink/50">{section.title}</p>
                  {section.hint && <p className="mt-0.5 text-[11px] text-ink/40">{section.hint}</p>}
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {section.items.map((item) => {
                      const checked = form.overview.includes(item.key);
                      const locked = isOverviewLocked(form.overview, item.key);
                      return (
                        <label
                          key={item.key}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                            checked
                              ? 'cursor-pointer border-forest bg-forest/10 font-medium text-navy'
                              : locked
                              ? 'cursor-not-allowed border-line bg-cream/60 text-ink/30'
                              : 'cursor-pointer border-line bg-white text-ink/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() => update('overview', toggleOverview(form.overview, item.key))}
                            className="h-4 w-4 shrink-0 accent-forest"
                          />
                          <span className="leading-tight">{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                )
                );
              })}
            </div>
          )}
        </div>

        {!isTanah && !isRuko && (
        <div className="rounded-xl border border-line bg-white">
          <button
            type="button"
            onClick={() => setMaterialOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
          >
            <span className="text-sm font-semibold text-ink">
              Material <span className="font-normal text-ink/40">(opsional)</span>
            </span>
            {materialOpen ? (
              <FaChevronUp className="text-ink/50" size={14} />
            ) : (
              <FaChevronDown className="text-ink/50" size={14} />
            )}
          </button>
          {materialOpen && (
            <div className="space-y-4 border-t border-line px-4 py-4">
              {MATERIAL_FIELDS.map((f) => (
                <Field key={f.key} label={f.label}>
                  <select value={form[f.key]} onChange={(e) => update(f.key, e.target.value)} className="input">
                    <option value="">Pilih {f.label}</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          )}
        </div>

        )}

        <Field
          label="Deskripsi"
          info={
            isTanah
              ? 'Jelaskan kondisi tanah, akses jalan, peruntukan, dan keunggulan lokasinya.'
              : isRuko
                ? 'Jelaskan posisi ruko, potensi usaha, akses jalan, dan keunggulan lokasinya.'
                : 'Jelaskan mengapa orang harus membeli rumahmu, tambahkan bonus jika ada, tipe pembayaran, dan lain-lain'
          }
        >
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder={isTanah ? 'Masukkan keunggulan tanahmu...' : isRuko ? 'Masukkan keunggulan rukomu...' : 'Masukkan keunggulan rumahmu...'}
            className="input"
          />
        </Field>

        <Field label="WhatsApp">
          <input
            type="tel"
            inputMode="numeric"
            maxLength={13}
            value={form.whatsapp}
            onChange={handleWhatsappChange}
            placeholder="Masukkan nomor WhatsApp (10-13 digit)"
            className="input"
          />
            </Field>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-forest py-3.5 text-center font-semibold text-white hover:bg-forest-dark disabled:opacity-60"
        >
          {submitting ? 'Menyimpan...' : isEditMode ? 'SIMPAN PERUBAHAN' : 'POSTING'}
        </button>
      </form>
    </div>
  );
}

// Input jumlah kamar: kolom utama + kolom kecil opsional untuk kamar pembantu
function RoomInput({ main, extra, onMain, onExtra }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        min="0"
        value={main}
        onChange={(e) => onMain(e.target.value)}
        placeholder="0"
        className="input"
        style={{ minWidth: 0, flex: 1 }}
      />
      <span className="text-ink/40">+</span>
      <input
        type="number"
        min="0"
        value={extra}
        onChange={(e) => onExtra(e.target.value)}
        placeholder="0"
        aria-label="Kamar pembantu (opsional)"
        className="input"
        style={{ width: '3.75rem', flex: 'none' }}
      />
    </div>
  );
}

function Field({ label, info, children }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-ink">
        {label}
        {info && <InfoTip text={info} />}
      </label>
      {children}
    </div>
  );
}
  
