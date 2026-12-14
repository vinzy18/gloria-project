import {
  pgTable, serial, varchar, text, timestamp, boolean, date, integer, bigint, jsonb, primaryKey, uniqueIndex, index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 50 }).notNull().unique(),
  fullName: varchar("full_name", { length: 100 }),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─── RBAC ────────────────────────────────────────────────────────────────────

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  // Kode role (dipakai sebagai kunci di API & filter), tidak bisa diubah setelah dibuat
  name: varchar("name", { length: 20 }).notNull().unique(),
  label: varchar("label", { length: 100 }).notNull(),
  description: text("description"),
  // Role bawaan sistem tidak bisa dihapus
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Daftar permission yang valid ada di src/shared/permissions.ts
export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: integer("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    permission: varchar("permission", { length: 100 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })]
);

// Satu user bisa punya banyak role; permission user = gabungan permission semua role-nya
export const userRoles = pgTable(
  "user_roles",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    roleId: integer("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })]
);

export const jemaat = pgTable("jemaat", {
  id: serial("id").primaryKey(),
  idJemaat: varchar("id_jemaat", { length: 20 }).unique(),
  nama: varchar("nama", { length: 100 }).notNull(),
  nik: varchar("nik", { length: 20 }),
  gender: varchar("gender", { length: 10 }),
  tempatLahir: varchar("tempat_lahir", { length: 100 }),
  tanggalLahir: date("tanggal_lahir"),
  alamat: text("alamat"),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 100 }),
  statusPernikahan: varchar("status_pernikahan", { length: 20 }),
  tanggalPernikahan: date("tanggal_pernikahan"),
  tanggalBaptis: date("tanggal_baptis"),
  kolom: varchar("kolom", { length: 100 }),
  pekerjaan: varchar("pekerjaan", { length: 100 }),
  keluarga: varchar("keluarga", { length: 255 }),
  bipra: varchar("bipra", { length: 10 }),
  joinDate: date("join_date"),
  photoUrl: varchar("photo_url", { length: 255 }),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const warta = pgTable("warta", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  excerpt: text("excerpt"),
  content: text("content").notNull(),
  coverImage: varchar("cover_image", { length: 255 }),
  authorId: integer("author_id").references(() => users.id),
  isPublished: boolean("is_published").notNull().default(false),
  publishedAt: timestamp("published_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  location: varchar("location", { length: 255 }),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date"),
  coverImage: varchar("cover_image", { length: 255 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const pelsus = pgTable("pelsus", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  positionId: integer("position_id").references(() => pelsusPosition.id),
  pelsus: varchar("pelsus", { length: 30 }),
  pelayanan: varchar("pelayanan", { length: 30 }),
  photoUrl: varchar("photo_url", { length: 255 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const bpmj = pgTable("bpmj", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  positionId: integer("position_id").references(() => bpmjPosition.id),
  photoUrl: varchar("photo_url", { length: 255 }),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const masterPelayanan = pgTable("master_pelayanan", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
})

export const bpmjPosition = pgTable("bpmj_position", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
})

export const pelsusPosition = pgTable("pelsus_position", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
})

export const bpmjRelations = relations(bpmj, ({ one }) => ({
  position: one(bpmjPosition, {
    fields: [bpmj.positionId],
    references: [bpmjPosition.id],
  }),
}));

export const pelsusRelations = relations(pelsus, ({ one }) => ({
  position: one(pelsusPosition, {
    fields: [pelsus.positionId],
    references: [pelsusPosition.id],
  }),
}));

// ─── Berita Acara Ibadah — Keuangan ──────────────────────────────────────────

// Master jenis "Pemasukan Lainnya" (Sampul Perpuluhan, Sampul Syukur, dst)
export const masterPemasukanLain = pgTable("master_pemasukan_lain", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull().unique(),
  // Kategori pembukuan saat berita acara dibukukan ke Keuangan (null = pakai kategori default)
  keuKategoriId: integer("keu_kategori_id").references((): AnyPgColumn => keuKategori.id, { onDelete: "set null" }),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

// Master point pengeluaran (petugas: Khadim, Pemusik, Kantoria, dst)
export const masterPengeluaran = pgTable("master_pengeluaran", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull().unique(),
  // Wajib selalu muncul di form pengeluaran
  isRequired: boolean("is_required").notNull().default(false),
  // Bisa ditambah lebih dari satu (Pemusik 1, Pemusik 2, ...)
  isMultiple: boolean("is_multiple").notNull().default(false),
  // Kategori pembukuan saat berita acara dibukukan ke Keuangan (null = pakai kategori default)
  keuKategoriId: integer("keu_kategori_id").references((): AnyPgColumn => keuKategori.id, { onDelete: "set null" }),
  // Opsional: kategori khusus bila berita acaranya Ibadah Minggu Sore (mis. Khadim Pagi vs Sore di RAB)
  keuKategoriSoreId: integer("keu_kategori_sore_id").references((): AnyPgColumn => keuKategori.id, { onDelete: "set null" }),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

// Header berita acara keuangan: satu record = satu ibadah (pemasukan + pengeluaran)
// status: draft -> submitted -> posted (approve bendahara) | rejected (dikembalikan ke admin)
export const beritaAcaraKeuangan = pgTable("berita_acara_keuangan", {
  id: serial("id").primaryKey(),
  jenisIbadah: varchar("jenis_ibadah", { length: 100 }).notNull(),
  tanggalIbadah: date("tanggal_ibadah").notNull(),
  khadim: varchar("khadim", { length: 255 }).notNull(),

  // Rincian pemasukan
  kantongPersembahan: integer("kantong_persembahan").notNull().default(0),
  kotakPersembahan: integer("kotak_persembahan").notNull().default(0),
  kotakPembangunan: integer("kotak_pembangunan").notNull().default(0),
  keteranganPemasukan: text("keterangan_pemasukan"),
  jumlahPemasukan: integer("jumlah_pemasukan").notNull().default(0),
  terbilangPemasukan: varchar("terbilang_pemasukan", { length: 255 }),

  // Rekap pengeluaran
  jumlahPengeluaran: integer("jumlah_pengeluaran").notNull().default(0),
  totalSaldo: integer("total_saldo").notNull().default(0),
  keteranganPengeluaran: text("keterangan_pengeluaran"),

  status: varchar("status", { length: 20 }).notNull().default("draft"),
  submittedAt: timestamp("submitted_at"),
  submittedBy: integer("submitted_by").references(() => users.id),
  approvedAt: timestamp("approved_at"),
  approvedBy: integer("approved_by").references(() => users.id),
  rejectedAt: timestamp("rejected_at"),
  rejectedBy: integer("rejected_by").references(() => users.id),
  catatanBendahara: text("catatan_bendahara"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

export const beritaAcaraPemasukanLain = pgTable("berita_acara_pemasukan_lain", {
  id: serial("id").primaryKey(),
  beritaAcaraId: integer("berita_acara_id").notNull().references(() => beritaAcaraKeuangan.id, { onDelete: "cascade" }),
  masterId: integer("master_id").notNull().references(() => masterPemasukanLain.id),
  jumlah: integer("jumlah").notNull().default(0),
  keterangan: text("keterangan"),
  urutan: integer("urutan").notNull().default(0),
});

// status: pending (belum ttd/konfirmasi) | confirmed | dikembalikan (tidak dihitung ke pengeluaran)
export const beritaAcaraPengeluaran = pgTable("berita_acara_pengeluaran", {
  id: serial("id").primaryKey(),
  beritaAcaraId: integer("berita_acara_id").notNull().references(() => beritaAcaraKeuangan.id, { onDelete: "cascade" }),
  masterId: integer("master_id").notNull().references(() => masterPengeluaran.id),
  // Nomor urut dalam master yang sama (Pemusik 1, Pemusik 2, ...)
  nomor: integer("nomor").notNull().default(1),
  nama: varchar("nama", { length: 255 }),
  jumlah: integer("jumlah").notNull().default(0),
  // Tanda tangan disimpan sebagai data URL PNG (base64)
  signature: text("signature"),
  signedAt: timestamp("signed_at"),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  statusAt: timestamp("status_at"),
  urutan: integer("urutan").notNull().default(0),
});

// ─── Berita Acara Ibadah — Ibadah (petugas, lagu, kehadiran) ────────────────

// Master kolom pelayanan (Kolom 1 - Kolom 9), di-seed oleh migration
export const masterKolom = pgTable("master_kolom", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

// Master lagu: bertambah otomatis saat judul baru diketik di form ibadah
export const masterLagu = pgTable(
  "master_lagu",
  {
    id: serial("id").primaryKey(),
    judul: varchar("judul", { length: 255 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    createdBy: integer("created_by").references(() => users.id),
  },
  // Judul unik tanpa membedakan huruf besar/kecil
  (t) => [uniqueIndex("master_lagu_judul_lower_idx").on(sql`lower(${t.judul})`)]
);

// Header berita acara ibadah: satu record = satu ibadah.
// PJI / Pendamping Khadim / Petugas Persembahan disimpan sebagai nama (snapshot dari data Pelsus)
// supaya dokumen lama tidak berubah kalau data Pelsus diubah / dihapus.
export const beritaAcaraIbadah = pgTable(
  "berita_acara_ibadah",
  {
    id: serial("id").primaryKey(),
    jenisIbadah: varchar("jenis_ibadah", { length: 100 }).notNull(),
    tanggalIbadah: date("tanggal_ibadah").notNull(),
    khadim: varchar("khadim", { length: 255 }).notNull(),

    pji: varchar("pji", { length: 100 }),
    pendampingKhadim: varchar("pendamping_khadim", { length: 100 }),
    petugasPersembahan: varchar("petugas_persembahan", { length: 100 }),
    kolomPetugasId: integer("kolom_petugas_id").references(() => masterKolom.id),

    jumlahLaki: integer("jumlah_laki").notNull().default(0),
    jumlahPerempuan: integer("jumlah_perempuan").notNull().default(0),
    jumlahTotal: integer("jumlah_total").notNull().default(0),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    createdBy: integer("created_by").references(() => users.id),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id),
  },
  (t) => [index("berita_acara_ibadah_tanggal_idx").on(t.tanggalIbadah)]
);

// Daftar nama petugas yang bisa lebih dari satu.
// peran: pembawa_kantong | pemusik | kantoria | puji_pujian
export const beritaAcaraIbadahPetugas = pgTable("berita_acara_ibadah_petugas", {
  id: serial("id").primaryKey(),
  ibadahId: integer("ibadah_id").notNull().references(() => beritaAcaraIbadah.id, { onDelete: "cascade" }),
  peran: varchar("peran", { length: 30 }).notNull(),
  nama: varchar("nama", { length: 255 }).notNull(),
  urutan: integer("urutan").notNull().default(0),
});

export const beritaAcaraIbadahLagu = pgTable("berita_acara_ibadah_lagu", {
  id: serial("id").primaryKey(),
  ibadahId: integer("ibadah_id").notNull().references(() => beritaAcaraIbadah.id, { onDelete: "cascade" }),
  laguId: integer("lagu_id").notNull().references(() => masterLagu.id),
  urutan: integer("urutan").notNull().default(0),
});

// Presensi semua Pelsus per ibadah. Nama & kategori disimpan sebagai snapshot.
// status: hadir | terlambat | tidak_hadir
export const beritaAcaraIbadahPresensi = pgTable("berita_acara_ibadah_presensi", {
  id: serial("id").primaryKey(),
  ibadahId: integer("ibadah_id").notNull().references(() => beritaAcaraIbadah.id, { onDelete: "cascade" }),
  pelsusId: integer("pelsus_id").references(() => pelsus.id, { onDelete: "set null" }),
  nama: varchar("nama", { length: 100 }).notNull(),
  // null = Pendeta, "kolom" = Pelsus Kolom, "bipra" = Pelsus BIPRA (sama dengan pelsus.pelsus)
  kategori: varchar("kategori", { length: 30 }),
  jabatan: varchar("jabatan", { length: 100 }),
  pelayanan: varchar("pelayanan", { length: 30 }),
  status: varchar("status", { length: 20 }).notNull().default("tidak_hadir"),
  urutan: integer("urutan").notNull().default(0),
});

// ─── Keuangan: Cash Flow & Pembukuan ─────────────────────────────────────────
// Buku kas berbasis voucher. Hanya transaksi berstatus "posted" yang memengaruhi saldo.
// Mutasi per akun tersedia lewat VIEW "keu_mutasi" (dibuat di migration keuangan).

// Akun kas / bank / e-wallet tempat uang disimpan
// tipe: kas | bank | ewallet
export const keuAkun = pgTable("keu_akun", {
  id: serial("id").primaryKey(),
  kode: varchar("kode", { length: 20 }).notNull().unique(),
  nama: varchar("nama", { length: 100 }).notNull(),
  tipe: varchar("tipe", { length: 20 }).notNull().default("kas"),
  namaBank: varchar("nama_bank", { length: 100 }),
  nomorRekening: varchar("nomor_rekening", { length: 50 }),
  atasNama: varchar("atas_nama", { length: 100 }),
  // Saldo pada awal hari "tanggal_saldo_awal"; transaksi sebelum tanggal ini ditolak
  saldoAwal: bigint("saldo_awal", { mode: "number" }).notNull().default(0),
  tanggalSaldoAwal: date("tanggal_saldo_awal").notNull(),
  keterangan: text("keterangan"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});

// Bagan akun / Mata Anggaran pemasukan & pengeluaran, bertingkat mengikuti RAB GMIM
// (bidang -> kelompok -> ... -> pos). Hanya pos (bukan grup) yang dipakai di transaksi & anggaran.
// Kode unik per jenis karena RAB memakai nomor MA yang sama di sisi belanja & pendapatan.
// jenis: pemasukan | pengeluaran
// aktivitas (untuk Laporan Arus Kas): operasional | investasi | pendanaan
export const keuKategori = pgTable("keu_kategori", {
  id: serial("id").primaryKey(),
  kode: varchar("kode", { length: 20 }).notNull(),
  nama: varchar("nama", { length: 150 }).notNull(),
  jenis: varchar("jenis", { length: 20 }).notNull(),
  aktivitas: varchar("aktivitas", { length: 20 }).notNull().default("operasional"),
  // Grup hanya untuk pengelompokan laporan, tidak bisa dipakai di transaksi
  isGroup: boolean("is_group").notNull().default(false),
  parentId: integer("parent_id").references((): AnyPgColumn => keuKategori.id),
  keterangan: text("keterangan"),
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
}, (t) => ({
  jenisKodeUq: uniqueIndex("keu_kategori_jenis_kode_uq").on(t.jenis, t.kode),
  parentIdx: index("keu_kategori_parent_idx").on(t.parentId),
}));

// Voucher / bukti kas.
// jenis: pemasukan (BKM) | pengeluaran (BKK) | transfer (TRF, antar akun sendiri)
// status: draft -> diajukan -> posted | ditolak ; posted -> batal (void)
// sumber: manual | berita_acara
export const keuTransaksi = pgTable(
  "keu_transaksi",
  {
    id: serial("id").primaryKey(),
    // Nomor bukti diberikan saat posting supaya nomor yang sah tidak bolong
    nomor: varchar("nomor", { length: 30 }).unique(),
    jenis: varchar("jenis", { length: 20 }).notNull(),
    tanggal: date("tanggal").notNull(),
    akunId: integer("akun_id").notNull().references(() => keuAkun.id),
    akunTujuanId: integer("akun_tujuan_id").references(() => keuAkun.id),
    total: bigint("total", { mode: "number" }).notNull().default(0),
    // Diterima dari / dibayarkan kepada
    pihak: varchar("pihak", { length: 150 }),
    keterangan: varchar("keterangan", { length: 500 }).notNull(),
    // No. referensi bank / nota / kwitansi
    referensi: varchar("referensi", { length: 100 }),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    sumber: varchar("sumber", { length: 30 }).notNull().default("manual"),
    beritaAcaraId: integer("berita_acara_id").references(() => beritaAcaraKeuangan.id, { onDelete: "set null" }),
    catatanReview: text("catatan_review"),

    submittedAt: timestamp("submitted_at"),
    submittedBy: integer("submitted_by").references(() => users.id),
    postedAt: timestamp("posted_at"),
    postedBy: integer("posted_by").references(() => users.id),
    rejectedAt: timestamp("rejected_at"),
    rejectedBy: integer("rejected_by").references(() => users.id),
    voidedAt: timestamp("voided_at"),
    voidedBy: integer("voided_by").references(() => users.id),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    createdBy: integer("created_by").references(() => users.id),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id),
  },
  (t) => [
    index("keu_transaksi_tanggal_idx").on(t.tanggal),
    index("keu_transaksi_status_idx").on(t.status),
    index("keu_transaksi_akun_idx").on(t.akunId),
    index("keu_transaksi_ba_idx").on(t.beritaAcaraId),
  ]
);

// Rincian per kategori (pemasukan / pengeluaran). Transfer tidak punya rincian.
export const keuTransaksiRincian = pgTable(
  "keu_transaksi_rincian",
  {
    id: serial("id").primaryKey(),
    transaksiId: integer("transaksi_id").notNull().references(() => keuTransaksi.id, { onDelete: "cascade" }),
    kategoriId: integer("kategori_id").notNull().references(() => keuKategori.id),
    uraian: varchar("uraian", { length: 255 }),
    jumlah: bigint("jumlah", { mode: "number" }).notNull(),
    urutan: integer("urutan").notNull().default(0),
  },
  (t) => [index("keu_rincian_transaksi_idx").on(t.transaksiId), index("keu_rincian_kategori_idx").on(t.kategoriId)]
);

// Lampiran bukti (foto nota / PDF), disimpan sebagai base64 supaya tidak butuh storage terpisah
export const keuLampiran = pgTable("keu_lampiran", {
  id: serial("id").primaryKey(),
  transaksiId: integer("transaksi_id").notNull().references(() => keuTransaksi.id, { onDelete: "cascade" }),
  namaFile: varchar("nama_file", { length: 255 }).notNull(),
  mimeType: varchar("mime_type", { length: 100 }).notNull(),
  ukuran: integer("ukuran").notNull(),
  data: text("data").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  createdBy: integer("created_by").references(() => users.id),
});

// Riwayat aktivitas (audit trail). transaksiId null = aktivitas non-transaksi (tutup buku, dst)
export const keuLog = pgTable(
  "keu_log",
  {
    id: serial("id").primaryKey(),
    transaksiId: integer("transaksi_id").references(() => keuTransaksi.id, { onDelete: "cascade" }),
    aksi: varchar("aksi", { length: 30 }).notNull(),
    catatan: text("catatan"),
    userId: integer("user_id").references(() => users.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("keu_log_transaksi_idx").on(t.transaksiId)]
);

// Anggaran (RAPB) per tahun per pos
export const keuAnggaran = pgTable(
  "keu_anggaran",
  {
    id: serial("id").primaryKey(),
    tahun: integer("tahun").notNull(),
    kategoriId: integer("kategori_id").notNull().references(() => keuKategori.id, { onDelete: "cascade" }),
    jumlah: bigint("jumlah", { mode: "number" }).notNull().default(0),
    keterangan: text("keterangan"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id),
  },
  (t) => [uniqueIndex("keu_anggaran_tahun_kategori_idx").on(t.tahun, t.kategoriId)]
);

// Tutup buku per bulan: baris ada = periode terkunci
export const keuPeriode = pgTable(
  "keu_periode",
  {
    id: serial("id").primaryKey(),
    tahun: integer("tahun").notNull(),
    bulan: integer("bulan").notNull(),
    // Snapshot saldo akhir per akun saat ditutup: [{ akunId, kode, nama, saldo }]
    saldo: jsonb("saldo").notNull(),
    catatan: text("catatan"),
    ditutupAt: timestamp("ditutup_at").notNull().defaultNow(),
    ditutupBy: integer("ditutup_by").references(() => users.id),
  },
  (t) => [uniqueIndex("keu_periode_tahun_bulan_idx").on(t.tahun, t.bulan)]
);

// Counter nomor bukti per prefix per bulan (BKM/2026/12/0001)
export const keuNomorCounter = pgTable(
  "keu_nomor_counter",
  {
    prefix: varchar("prefix", { length: 10 }).notNull(),
    periode: varchar("periode", { length: 7 }).notNull(),
    last: integer("last").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.prefix, t.periode] })]
);

// Pengaturan modul keuangan (key-value), mis. integrasi berita acara
export const keuPengaturan = pgTable("keu_pengaturan", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: text("value"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id),
});
