import axios from "axios";
import type { AuthUser, RoleRef } from "./auth";

export const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("gloria_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Redirect to login on 401 — hanya di halaman admin, pengunjung halaman publik tidak ikut dilempar
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginRequest = error.config?.url?.includes("/auth/login");
    const isAdminPage = window.location.pathname.startsWith("/admin");
    if (error.response?.status === 401 && !isLoginRequest && isAdminPage) {
      localStorage.removeItem("gloria_token");
      localStorage.removeItem("gloria_user");
      window.location.href = "/admin/login";
    }
    return Promise.reject(error);
  }
);

// ─── Types ───────────────────────────────────────────────────────────────────

export type Jemaat = {
  id: number;
  idJemaat: string | null;
  nama: string;
  nik: string | null;
  gender: string | null;
  tempatLahir: string | null;
  tanggalLahir: string | null;
  alamat: string | null;
  phone: string | null;
  email: string | null;
  statusPernikahan: string | null;
  tanggalPernikahan: string | null;
  tanggalBaptis: string | null;
  kolom: string | null;
  pekerjaan: string | null;
  keluarga: string | null;
  bipra: string | null;
  joinDate: string | null;
  photoUrl: string | null;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Warta = {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  coverImage: string | null;
  authorId: number | null;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
};

export type Event = {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  startDate: string;
  endDate: string | null;
  coverImage: string | null;
  isActive: boolean;
  createdAt: string | null;
  createdBy: string | null;
};

export type Bpmj = {
  id: number;
  name: string;
  positionId: number | null;
  positionName: string | null;
  photoUrl: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
};

export type Pelsus = {
  id: number;
  name: string;
  positionId: number | null;
  positionName: string | null;
  pelsus: string | null;
  pelayanan: string | null;
  photoUrl: string | null;
  isActive: boolean;
  createdAt: string;
};

export type OrganizationData = {
  bpmj: Bpmj[];
  pelsus: Pelsus[];
};

export type PaginatedResponse<T> = {
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

// ─── Berita Acara Keuangan ───────────────────────────────────────────────────

export type BeritaAcaraStatus = "draft" | "submitted" | "posted" | "rejected";
export type PengeluaranStatus = "pending" | "confirmed" | "dikembalikan";

export type MasterPemasukanLain = { id: number; name: string };

export type MasterPengeluaran = {
  id: number;
  name: string;
  isRequired: boolean;
  isMultiple: boolean;
  displayOrder: number;
};

export type PemasukanLainItem = {
  id?: number;
  masterId: number;
  masterName?: string;
  jumlah: number;
  keterangan: string | null;
};

export type PengeluaranItem = {
  id?: number;
  masterId: number;
  masterName?: string;
  isMultiple?: boolean;
  nomor?: number;
  nama: string | null;
  jumlah: number;
  signature: string | null;
  signedAt: string | null;
  status: PengeluaranStatus;
  statusAt: string | null;
};

export type BeritaAcaraKeuanganSummary = {
  id: number;
  jenisIbadah: string;
  tanggalIbadah: string;
  khadim: string;
  jumlahPemasukan: number;
  jumlahPengeluaran: number;
  totalSaldo: number;
  status: BeritaAcaraStatus;
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
};

export type BeritaAcaraKeuangan = BeritaAcaraKeuanganSummary & {
  kantongPersembahan: number;
  kotakPersembahan: number;
  kotakPembangunan: number;
  keteranganPemasukan: string | null;
  terbilangPemasukan: string | null;
  keteranganPengeluaran: string | null;
  catatanBendahara: string | null;
  rejectedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  submittedByName: string | null;
  approvedByName: string | null;
  rejectedByName: string | null;
  pemasukanLain: PemasukanLainItem[];
  pengeluaran: PengeluaranItem[];
};

export type BeritaAcaraKeuanganPayload = {
  jenisIbadah: string;
  tanggalIbadah: string;
  khadim: string;
  kantongPersembahan: number;
  kotakPersembahan: number;
  kotakPembangunan: number;
  keteranganPemasukan: string | null;
  keteranganPengeluaran: string | null;
  pemasukanLain: Pick<PemasukanLainItem, "masterId" | "jumlah" | "keterangan">[];
  pengeluaran: Pick<PengeluaranItem, "masterId" | "nama" | "jumlah" | "signature" | "signedAt" | "status" | "statusAt">[];
  submit: boolean;
};

// ─── Berita Acara Ibadah ─────────────────────────────────────────────────────

export type PresensiStatus = "hadir" | "terlambat" | "tidak_hadir";

// kategori: null = Pendeta, "kolom" = Pelsus Kolom, "bipra" = Pelsus BIPRA
export type MasterPelsusIbadah = {
  id: number;
  name: string;
  kategori: string | null;
  jabatan: string | null;
  pelayanan: string | null;
};

export type MasterKolom = { id: number; name: string };
export type MasterLagu = { id: number; judul: string };

export type PresensiPelsus = {
  pelsusId: number | null;
  nama: string;
  kategori: string | null;
  jabatan: string | null;
  pelayanan: string | null;
  status: PresensiStatus;
};

export type BeritaAcaraIbadahSummary = {
  id: number;
  jenisIbadah: string;
  tanggalIbadah: string;
  khadim: string;
  pji: string | null;
  kolomPetugasName: string | null;
  jumlahLaki: number;
  jumlahPerempuan: number;
  jumlahTotal: number;
  pelsusHadir: number;
  pelsusTotal: number;
  updatedAt: string;
};

export type BeritaAcaraIbadahPayload = {
  jenisIbadah: string;
  tanggalIbadah: string;
  khadim: string;
  pji: string | null;
  pendampingKhadim: string | null;
  petugasPersembahan: string | null;
  kolomPetugasId: number | null;
  pembawaKantong: string[];
  pemusik: string[];
  kantoria: string[];
  pujiPujian: string[];
  jumlahLaki: number;
  jumlahPerempuan: number;
  lagu: string[];
  presensi: PresensiPelsus[];
};

export type BeritaAcaraIbadah = BeritaAcaraIbadahPayload & {
  id: number;
  kolomPetugasName: string | null;
  jumlahTotal: number;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
  updatedByName: string | null;
};

// ─── Keuangan (Cash Flow & Pembukuan) ────────────────────────────────────────

export type JenisTransaksi = "pemasukan" | "pengeluaran" | "transfer";
export type StatusTransaksi = "draft" | "diajukan" | "posted" | "ditolak" | "batal";
export type TipeAkun = "kas" | "bank" | "ewallet";
export type Aktivitas = "operasional" | "investasi" | "pendanaan";

export type KeuAkun = {
  id: number;
  kode: string;
  nama: string;
  tipe: TipeAkun;
  namaBank: string | null;
  nomorRekening: string | null;
  atasNama: string | null;
  saldoAwal: number;
  tanggalSaldoAwal: string;
  keterangan: string | null;
  displayOrder: number;
  isActive: boolean;
  saldo: number;
  jumlahTransaksi: number;
};
export type KeuAkunPayload = Omit<KeuAkun, "id" | "saldo" | "jumlahTransaksi">;

export type KeuKategori = {
  id: number;
  kode: string;
  nama: string;
  jenis: "pemasukan" | "pengeluaran";
  aktivitas: Aktivitas;
  isGroup: boolean;
  parentId: number | null;
  keterangan: string | null;
  displayOrder: number;
  isActive: boolean;
  jumlahPemakaian: number;
};
export type KeuKategoriPayload = Omit<KeuKategori, "id" | "jumlahPemakaian">;

export type KeuTransaksiSummary = {
  id: number;
  nomor: string | null;
  jenis: JenisTransaksi;
  tanggal: string;
  akunId: number;
  akunNama: string;
  akunTujuanId: number | null;
  akunTujuanNama: string | null;
  total: number;
  pihak: string | null;
  keterangan: string;
  status: StatusTransaksi;
  sumber: "manual" | "berita_acara";
  kategori: string | null;
  jumlahLampiran: number;
  updatedAt: string;
};

export type KeuTransaksiList = PaginatedResponse<KeuTransaksiSummary> & {
  ringkasan: { masuk: number; keluar: number; transfer: number; selisih: number };
};

export type KeuRincian = { kategoriId: number; kategoriKode?: string; kategoriNama?: string; uraian: string | null; jumlah: number };
export type KeuLampiran = { id: number; namaFile: string; mimeType: string; ukuran: number; createdAt: string };
export type KeuLogItem = { id: number; aksi: string; catatan: string | null; userName: string | null; createdAt: string };

export type KeuTransaksi = Omit<KeuTransaksiSummary, "akunNama" | "kategori" | "jumlahLampiran"> & {
  akunNama: string;
  akunKode: string;
  akunTujuanKode: string | null;
  referensi: string | null;
  catatanReview: string | null;
  beritaAcaraId: number | null;
  submittedAt: string | null;
  postedAt: string | null;
  rejectedAt: string | null;
  voidedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  submittedByName: string | null;
  postedByName: string | null;
  rejectedByName: string | null;
  voidedByName: string | null;
  periodeTertutup: boolean;
  rincian: KeuRincian[];
  lampiran: KeuLampiran[];
  log: KeuLogItem[];
  beritaAcara: { id: number; jenisIbadah: string; tanggalIbadah: string } | null;
};

export type KeuTransaksiPayload = {
  jenis: JenisTransaksi;
  tanggal: string;
  akunId: number;
  akunTujuanId: number | null;
  jumlahTransfer: number | null;
  pihak: string | null;
  keterangan: string;
  referensi: string | null;
  rincian: { kategoriId: number; uraian: string | null; jumlah: number }[];
  aksi: "draft" | "ajukan" | "posting";
};

// Import massal transaksi: satu baris = satu rincian; nilai sel apa adanya, dibaca & divalidasi di server
export const KOLOM_IMPORT = ["no", "tanggal", "jenis", "akun", "akunTujuan", "kategori", "uraian", "jumlah", "keterangan", "pihak", "referensi"] as const;
export type KolomImport = (typeof KOLOM_IMPORT)[number];
export type KeuImportBaris = { baris: number } & Partial<Record<KolomImport, string | number | null>>;
export type KeuImportPayload = { aksi: KeuTransaksiPayload["aksi"]; simpan: boolean; namaFile: string | null; baris: KeuImportBaris[] };
export type KeuImportTransaksi = {
  baris: number[];
  no: string | null;
  jenis: JenisTransaksi | null;
  tanggal: string | null;
  akun: string | null;
  akunTujuan: string | null;
  keterangan: string;
  pihak: string | null;
  referensi: string | null;
  rincian: { kode: string; nama: string; uraian: string | null; jumlah: number }[];
  total: number;
  id: number | null;
  nomor: string | null;
  galat: string[];
  peringatan: string[];
};
export type KeuImportHasil = {
  ok: boolean;
  disimpan: boolean;
  aksi: KeuTransaksiPayload["aksi"];
  ringkasan: { transaksi: number; baris: number; masuk: number; keluar: number; transfer: number; bermasalah: number; peringatan: number };
  transaksi: KeuImportTransaksi[];
};

export type KeuTransaksiFilter = {
  search?: string;
  jenis?: string;
  status?: string;
  akunId?: number | string;
  kategoriId?: number | string;
  sumber?: string;
  dari?: string;
  sampai?: string;
  urut?: "baru" | "lama";
  page?: number;
  limit?: number;
};

export type KeuRingkasan = {
  tahun: number;
  akun: { id: number; kode: string; nama: string; tipe: TipeAkun; isActive: boolean; saldo: number }[];
  totalSaldo: number;
  bulanIni: { masuk: number; keluar: number; transaksi: number };
  tahunIni: { masuk: number; keluar: number };
  bulanan: { bulan: number; nama: string; masuk: number; keluar: number; saldo: number }[];
  topPengeluaran: { id: number; kode: string; nama: string; total: number }[];
  komposisiPemasukan: { id: number; kode: string; nama: string; total: number }[];
  perluTindakan: { draft: number; diajukan: number; ditolak: number };
  beritaAcaraBelumDibukukan: number;
  anggaran: Record<"pemasukan" | "pengeluaran", { anggaran: number; realisasi: number }>;
  transaksiTerakhir: { id: number; nomor: string | null; jenis: JenisTransaksi; tanggal: string; total: number; keterangan: string; akunNama: string }[];
};

export type KeuBukuKasBaris = {
  transaksiId: number | null;
  tanggal: string;
  nomor: string | null;
  jenis: JenisTransaksi | "saldo_awal";
  keterangan: string;
  pihak: string | null;
  referensi: string | null;
  kategori: string | null;
  lawanAkun: string | null;
  masuk: number;
  keluar: number;
  saldo: number;
};
export type KeuBukuKas = {
  dari: string;
  sampai: string;
  akun: { id: number; kode: string; nama: string; tipe: TipeAkun; nomorRekening: string | null; namaBank: string | null } | null;
  saldoAwal: number;
  totalMasuk: number;
  totalKeluar: number;
  saldoAkhir: number;
  baris: KeuBukuKasBaris[];
};

export type KeuArusKasLine = { id: number; kode: string; nama: string; grupKode: string | null; grupNama: string | null; total: number };
export type KeuArusKas = {
  dari: string;
  sampai: string;
  saldoAwal: number;
  saldoAwalAkunBaru: number;
  aktivitas: {
    key: Aktivitas;
    label: string;
    pemasukan: KeuArusKasLine[];
    pengeluaran: KeuArusKasLine[];
    totalMasuk: number;
    totalKeluar: number;
    net: number;
  }[];
  totalMasuk: number;
  totalKeluar: number;
  kenaikanBersih: number;
  saldoAkhir: number;
  selisihRekonsiliasi: number;
  perAkun: {
    id: number; kode: string; nama: string; saldoAwal: number; saldoAwalAkunBaru: number;
    masuk: number; keluar: number; transferMasuk: number; transferKeluar: number; saldoAkhir: number;
  }[];
};

export type KeuRekapBulanan = {
  tahun: number;
  jenis: "pemasukan" | "pengeluaran";
  grup: { id: number; kode: string; nama: string; parentId: number | null }[];
  items: { id: number; kode: string; nama: string; parentId: number | null; bulan: number[]; total: number }[];
  totalBulan: number[];
  total: number;
};

export type KeuRealisasiRow = {
  anggaran: number;
  anggaranBerjalan: number;
  realisasi: number;
  selisih: number;
  persen: number | null;
};
export type KeuRealisasiAnggaran = {
  tahun: number;
  sampaiBulan: number;
  grup: { id: number; kode: string; nama: string; jenis: "pemasukan" | "pengeluaran"; parentId: number | null }[];
  items: (KeuRealisasiRow & { id: number; kode: string; nama: string; jenis: "pemasukan" | "pengeluaran"; parentId: number | null; keterangan: string | null })[];
  total: Record<"pemasukan" | "pengeluaran", KeuRealisasiRow>;
};

export type KeuPeriodeBulan = {
  bulan: number;
  nama: string;
  transaksiPosted: number;
  transaksiPending: number;
  masuk: number;
  keluar: number;
  ditutup: { at: string; oleh: string | null; catatan: string | null; saldo: { akunId: number; kode: string; nama: string; saldo: number }[] } | null;
};

export type KeuPengaturanKey =
  | "ba_auto_posting" | "ba_akun_id" | "ba_kategori_pembangunan"
  | "ba_kategori_persembahan_subuh" | "ba_kategori_persembahan_pagi" | "ba_kategori_persembahan_sore" | "ba_kategori_persembahan_lainnya"
  | "ba_kategori_pemasukan_default" | "ba_kategori_pengeluaran_default" | "izinkan_saldo_minus";
export type KeuMappingItem = { id: number; name: string; keuKategoriId: number | null; isActive: boolean };
// Pengeluaran boleh punya kategori khusus untuk Ibadah Minggu Sore (mis. Khadim Pagi vs Sore)
export type KeuMappingPengeluaran = KeuMappingItem & { keuKategoriSoreId: number | null };
export type KeuPengaturan = {
  pengaturan: Record<KeuPengaturanKey, string | null>;
  mapping: { pemasukanLain: KeuMappingItem[]; pengeluaran: KeuMappingPengeluaran[] };
};

export type KeuBeritaAcaraBelum = {
  id: number;
  jenisIbadah: string;
  tanggalIbadah: string;
  khadim: string;
  jumlahPemasukan: number;
  jumlahPengeluaran: number;
  approvedAt: string | null;
};

// ─── API calls ───────────────────────────────────────────────────────────────

export const authApi = {
  login: (username: string, password: string) =>
    api.post<{ token: string; user: AuthUser }>("/auth/login", { username, password }),
  me: () => api.get<AuthUser>("/auth/me"),
};

export const jemaatApi = {
  list: (params?: { search?: string; isActive?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Jemaat>>("/jemaat", { params }),
  get: (id: number) => api.get<Jemaat>(`/jemaat/${id}`),
  create: (data: Partial<Jemaat>) => api.post<Jemaat>("/jemaat", data),
  update: (id: number, data: Partial<Jemaat>) => api.put<Jemaat>(`/jemaat/${id}`, data),
  delete: (id: number) => api.delete(`/jemaat/${id}`),
};

export const wartaApi = {
  list: () => api.get<Warta[]>("/warta"),
  getBySlug: (slug: string) => api.get<Warta>(`/warta/${slug}`),
  adminList: (params?: { search?: string; isPublish?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Warta>>("/warta/admin/all", { params }),
  create: (data: Partial<Warta>) => api.post<Warta>("/warta", data),
  update: (id: number, data: Partial<Warta>) => api.put<Warta>(`/warta/${id}`, data),
  delete: (id: number) => api.delete(`/warta/${id}`),
};

export const eventsApi = {
  list: () => api.get<Event[]>("/events"),
  get: (id: number) => api.get<Event>(`/events/${id}`),
  adminList: (params?: { search?: string; isPublish?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Event>>("/events/admin/all", { params }),
  create: (data: Partial<Event>) => api.post<Event>("/events", data),
  update: (id: number, data: Partial<Event>) => api.put<Event>(`/events/${id}`, data),
  delete: (id: number) => api.delete(`/events/${id}`),
};

export const organizationApi = {
  list: () => api.get<OrganizationData>("/organization"),
};

export const bpmjApi = {
  adminList: (params?: { search?: string; isActive?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Bpmj>>("/organization/admin/bpmj", { params }),
  create: (data: Partial<Bpmj>) => api.post<Bpmj>("/organization/admin/bpmj", data),
  update: (id: number, data: Partial<Bpmj>) =>api.put<Bpmj>(`/organization/admin/bpmj/${id}`, data),
  delete: (id:number) => api.delete(`/organization/admin/bpmj/${id}`)
}

export const pelsusApi = {
  adminList: (params?: { search?: string; isActive?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<Pelsus>>("/organization/admin/pelsus", { params }),
  create: (data: Partial<Pelsus>) => api.post<Pelsus>("/organization/admin/pelsus", data),
  update: (id: number, data: Partial<Pelsus>) =>api.put<Pelsus>(`/organization/admin/pelsus/${id}`, data),
  delete: (id:number) => api.delete(`/organization/admin/pelsus/${id}`)
}

export const beritaAcaraApi = {
  masterPemasukanLain: () => api.get<MasterPemasukanLain[]>("/berita-acara/master/pemasukan-lain"),
  masterPengeluaran: () => api.get<MasterPengeluaran[]>("/berita-acara/master/pengeluaran"),
  list: (params?: { search?: string; status?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<BeritaAcaraKeuanganSummary>>("/berita-acara/keuangan", { params }),
  get: (id: number) => api.get<BeritaAcaraKeuangan>(`/berita-acara/keuangan/${id}`),
  create: (data: BeritaAcaraKeuanganPayload) => api.post<BeritaAcaraKeuangan>("/berita-acara/keuangan", data),
  update: (id: number, data: BeritaAcaraKeuanganPayload) =>
    api.put<BeritaAcaraKeuangan>(`/berita-acara/keuangan/${id}`, data),
  approve: (id: number) =>
    api.post<{ pembukuan?: { ok: boolean; pesan: string } | null }>(`/berita-acara/keuangan/${id}/approve`),
  reject: (id: number, catatan: string) => api.post(`/berita-acara/keuangan/${id}/reject`, { catatan }),
  delete: (id: number) => api.delete(`/berita-acara/keuangan/${id}`),
};

export const ibadahApi = {
  masterPelsus: () => api.get<MasterPelsusIbadah[]>("/ibadah/master/pelsus"),
  masterKolom: () => api.get<MasterKolom[]>("/ibadah/master/kolom"),
  masterLagu: () => api.get<MasterLagu[]>("/ibadah/master/lagu"),
  list: (params?: { search?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<BeritaAcaraIbadahSummary>>("/ibadah", { params }),
  get: (id: number) => api.get<BeritaAcaraIbadah>(`/ibadah/${id}`),
  create: (data: BeritaAcaraIbadahPayload) => api.post<{ id: number }>("/ibadah", data),
  update: (id: number, data: BeritaAcaraIbadahPayload) => api.put<{ id: number }>(`/ibadah/${id}`, data),
  delete: (id: number) => api.delete(`/ibadah/${id}`),
};

export const keuanganApi = {
  // Master
  akun: () => api.get<KeuAkun[]>("/keuangan/akun"),
  createAkun: (data: KeuAkunPayload) => api.post("/keuangan/akun", data),
  updateAkun: (id: number, data: KeuAkunPayload) => api.put(`/keuangan/akun/${id}`, data),
  deleteAkun: (id: number) => api.delete(`/keuangan/akun/${id}`),
  kategori: () => api.get<KeuKategori[]>("/keuangan/kategori"),
  createKategori: (data: KeuKategoriPayload) => api.post("/keuangan/kategori", data),
  updateKategori: (id: number, data: KeuKategoriPayload) => api.put(`/keuangan/kategori/${id}`, data),
  deleteKategori: (id: number) => api.delete(`/keuangan/kategori/${id}`),
  pengaturan: () => api.get<KeuPengaturan>("/keuangan/pengaturan"),
  simpanPengaturan: (data: { pengaturan: Record<KeuPengaturanKey, string | null>; mapping: { pemasukanLain: { id: number; keuKategoriId: number | null }[]; pengeluaran: { id: number; keuKategoriId: number | null; keuKategoriSoreId: number | null }[] } }) =>
    api.put("/keuangan/pengaturan", data),

  // Anggaran
  anggaran: (tahun: number) =>
    api.get<{ tahun: number; items: { kategoriId: number; jumlah: number; keterangan: string | null }[] }>("/keuangan/anggaran", { params: { tahun } }),
  simpanAnggaran: (tahun: number, items: { kategoriId: number; jumlah: number; keterangan: string | null }[]) =>
    api.put("/keuangan/anggaran", { tahun, items }),
  salinAnggaran: (data: { dariTahun: number; keTahun: number; persen: number; timpa: boolean }) =>
    api.post<{ message: string }>("/keuangan/anggaran/salin", data),

  // Transaksi
  transaksi: (params?: KeuTransaksiFilter) => api.get<KeuTransaksiList>("/keuangan/transaksi", { params }),
  exportTransaksi: (params?: KeuTransaksiFilter) => api.get<Blob>("/keuangan/transaksi/export", { params, responseType: "blob" }),
  getTransaksi: (id: number) => api.get<KeuTransaksi>(`/keuangan/transaksi/${id}`),
  createTransaksi: (data: KeuTransaksiPayload) => api.post<{ id: number }>("/keuangan/transaksi", data),
  importTransaksi: (data: KeuImportPayload) => api.post<KeuImportHasil>("/keuangan/transaksi/import", data, { timeout: 300_000 }),
  updateTransaksi: (id: number, data: KeuTransaksiPayload) => api.put<{ id: number }>(`/keuangan/transaksi/${id}`, data),
  deleteTransaksi: (id: number) => api.delete(`/keuangan/transaksi/${id}`),
  ajukan: (id: number) => api.post(`/keuangan/transaksi/${id}/ajukan`),
  posting: (id: number) => api.post<{ message: string; nomor: string }>(`/keuangan/transaksi/${id}/posting`),
  tolak: (id: number, catatan: string) => api.post(`/keuangan/transaksi/${id}/tolak`, { catatan }),
  batal: (id: number, alasan: string) => api.post(`/keuangan/transaksi/${id}/batal`, { alasan }),
  uploadLampiran: (id: number, namaFile: string, dataUrl: string) =>
    api.post<KeuLampiran>(`/keuangan/transaksi/${id}/lampiran`, { namaFile, dataUrl }),
  lampiranBlob: (id: number) => api.get<Blob>(`/keuangan/lampiran/${id}`, { responseType: "blob" }),
  deleteLampiran: (id: number) => api.delete(`/keuangan/lampiran/${id}`),

  // Berita acara
  beritaAcaraBelumDibukukan: () => api.get<KeuBeritaAcaraBelum[]>("/keuangan/berita-acara/belum-dibukukan"),
  bukukanBeritaAcara: (id: number) => api.post<{ message: string }>(`/keuangan/berita-acara/${id}/bukukan`),

  // Tutup buku
  periode: (tahun: number) => api.get<{ tahun: number; bulan: KeuPeriodeBulan[] }>("/keuangan/periode", { params: { tahun } }),
  tutupPeriode: (tahun: number, bulan: number, catatan: string | null) => api.post("/keuangan/periode/tutup", { tahun, bulan, catatan }),
  bukaPeriode: (tahun: number, bulan: number, catatan: string) => api.post("/keuangan/periode/buka", { tahun, bulan, catatan }),
  log: (limit = 50) => api.get<KeuLogItem[]>("/keuangan/log", { params: { limit } }),

  // Laporan
  ringkasan: (tahun: number) => api.get<KeuRingkasan>("/keuangan/laporan/ringkasan", { params: { tahun } }),
  bukuKas: (params: { akunId?: number | null; dari: string; sampai: string }) =>
    api.get<KeuBukuKas>("/keuangan/laporan/buku-kas", { params: { ...params, akunId: params.akunId ?? undefined } }),
  arusKas: (dari: string, sampai: string) => api.get<KeuArusKas>("/keuangan/laporan/arus-kas", { params: { dari, sampai } }),
  rekapBulanan: (tahun: number, jenis: "pemasukan" | "pengeluaran") =>
    api.get<KeuRekapBulanan>("/keuangan/laporan/rekap-bulanan", { params: { tahun, jenis } }),
  realisasiAnggaran: (tahun: number, sampaiBulan: number) =>
    api.get<KeuRealisasiAnggaran>("/keuangan/laporan/anggaran", { params: { tahun, sampaiBulan } }),
};

// ─── RBAC ────────────────────────────────────────────────────────────────────

export type Role = {
  id: number;
  name: string;
  label: string;
  description: string | null;
  isSystem: boolean;
  createdAt: string;
  userCount: number;
  permissions: string[];
};

export type RolePayload = {
  name?: string;
  label: string;
  description: string | null;
  permissions: string[];
};

export type AdminUser = {
  id: number;
  username: string;
  fullName: string | null;
  roles: RoleRef[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminUserPayload = {
  username: string;
  fullName: string | null;
  // Kode role (Role.name)
  roles: string[];
  isActive: boolean;
  password?: string;
};

export const rbacApi = {
  roles: () => api.get<Role[]>("/rbac/roles"),
  createRole: (data: RolePayload) => api.post<Role>("/rbac/roles", data),
  updateRole: (id: number, data: RolePayload) => api.put<Role>(`/rbac/roles/${id}`, data),
  deleteRole: (id: number) => api.delete(`/rbac/roles/${id}`),
  users: (params?: { search?: string; role?: string; page?: number; limit?: number }) =>
    api.get<PaginatedResponse<AdminUser>>("/rbac/users", { params }),
  createUser: (data: AdminUserPayload) => api.post("/rbac/users", data),
  updateUser: (id: number, data: AdminUserPayload) => api.put(`/rbac/users/${id}`, data),
  deleteUser: (id: number) => api.delete(`/rbac/users/${id}`),
};

// Ambil pesan error dari response API (string biasa atau error validasi Zod dari zValidator)
export function getApiError(err: unknown, fallback = "Terjadi kesalahan"): string {
  const error = (err as {
    response?: { data?: { error?: string | { issues?: { message?: string }[] } } };
  })?.response?.data?.error;
  if (typeof error === "string") return error;
  return error?.issues?.[0]?.message ?? fallback;
}
