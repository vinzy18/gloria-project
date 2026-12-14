CREATE TABLE IF NOT EXISTS "keu_akun" (
	"id" serial PRIMARY KEY NOT NULL,
	"kode" varchar(20) NOT NULL,
	"nama" varchar(100) NOT NULL,
	"tipe" varchar(20) DEFAULT 'kas' NOT NULL,
	"nama_bank" varchar(100),
	"nomor_rekening" varchar(50),
	"atas_nama" varchar(100),
	"saldo_awal" bigint DEFAULT 0 NOT NULL,
	"tanggal_saldo_awal" date NOT NULL,
	"keterangan" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "keu_akun_kode_unique" UNIQUE("kode")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_anggaran" (
	"id" serial PRIMARY KEY NOT NULL,
	"tahun" integer NOT NULL,
	"kategori_id" integer NOT NULL,
	"jumlah" bigint DEFAULT 0 NOT NULL,
	"keterangan" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_kategori" (
	"id" serial PRIMARY KEY NOT NULL,
	"kode" varchar(20) NOT NULL,
	"nama" varchar(150) NOT NULL,
	"jenis" varchar(20) NOT NULL,
	"aktivitas" varchar(20) DEFAULT 'operasional' NOT NULL,
	"is_group" boolean DEFAULT false NOT NULL,
	"parent_id" integer,
	"keterangan" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "keu_kategori_kode_unique" UNIQUE("kode")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_lampiran" (
	"id" serial PRIMARY KEY NOT NULL,
	"transaksi_id" integer NOT NULL,
	"nama_file" varchar(255) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"ukuran" integer NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"transaksi_id" integer,
	"aksi" varchar(30) NOT NULL,
	"catatan" text,
	"user_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_nomor_counter" (
	"prefix" varchar(10) NOT NULL,
	"periode" varchar(7) NOT NULL,
	"last" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "keu_nomor_counter_prefix_periode_pk" PRIMARY KEY("prefix","periode")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_pengaturan" (
	"key" varchar(60) PRIMARY KEY NOT NULL,
	"value" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_periode" (
	"id" serial PRIMARY KEY NOT NULL,
	"tahun" integer NOT NULL,
	"bulan" integer NOT NULL,
	"saldo" jsonb NOT NULL,
	"catatan" text,
	"ditutup_at" timestamp DEFAULT now() NOT NULL,
	"ditutup_by" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_transaksi" (
	"id" serial PRIMARY KEY NOT NULL,
	"nomor" varchar(30),
	"jenis" varchar(20) NOT NULL,
	"tanggal" date NOT NULL,
	"akun_id" integer NOT NULL,
	"akun_tujuan_id" integer,
	"total" bigint DEFAULT 0 NOT NULL,
	"pihak" varchar(150),
	"keterangan" varchar(500) NOT NULL,
	"referensi" varchar(100),
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"sumber" varchar(30) DEFAULT 'manual' NOT NULL,
	"berita_acara_id" integer,
	"catatan_review" text,
	"submitted_at" timestamp,
	"submitted_by" integer,
	"posted_at" timestamp,
	"posted_by" integer,
	"rejected_at" timestamp,
	"rejected_by" integer,
	"voided_at" timestamp,
	"voided_by" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "keu_transaksi_nomor_unique" UNIQUE("nomor")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "keu_transaksi_rincian" (
	"id" serial PRIMARY KEY NOT NULL,
	"transaksi_id" integer NOT NULL,
	"kategori_id" integer NOT NULL,
	"uraian" varchar(255),
	"jumlah" bigint NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "master_pemasukan_lain" ADD COLUMN "keu_kategori_id" integer;--> statement-breakpoint
ALTER TABLE "master_pengeluaran" ADD COLUMN "keu_kategori_id" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_akun" ADD CONSTRAINT "keu_akun_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_akun" ADD CONSTRAINT "keu_akun_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_anggaran" ADD CONSTRAINT "keu_anggaran_kategori_id_keu_kategori_id_fk" FOREIGN KEY ("kategori_id") REFERENCES "public"."keu_kategori"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_anggaran" ADD CONSTRAINT "keu_anggaran_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_kategori" ADD CONSTRAINT "keu_kategori_parent_id_keu_kategori_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."keu_kategori"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_kategori" ADD CONSTRAINT "keu_kategori_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_kategori" ADD CONSTRAINT "keu_kategori_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_lampiran" ADD CONSTRAINT "keu_lampiran_transaksi_id_keu_transaksi_id_fk" FOREIGN KEY ("transaksi_id") REFERENCES "public"."keu_transaksi"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_lampiran" ADD CONSTRAINT "keu_lampiran_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_log" ADD CONSTRAINT "keu_log_transaksi_id_keu_transaksi_id_fk" FOREIGN KEY ("transaksi_id") REFERENCES "public"."keu_transaksi"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_log" ADD CONSTRAINT "keu_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_pengaturan" ADD CONSTRAINT "keu_pengaturan_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_periode" ADD CONSTRAINT "keu_periode_ditutup_by_users_id_fk" FOREIGN KEY ("ditutup_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_akun_id_keu_akun_id_fk" FOREIGN KEY ("akun_id") REFERENCES "public"."keu_akun"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_akun_tujuan_id_keu_akun_id_fk" FOREIGN KEY ("akun_tujuan_id") REFERENCES "public"."keu_akun"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_berita_acara_id_berita_acara_keuangan_id_fk" FOREIGN KEY ("berita_acara_id") REFERENCES "public"."berita_acara_keuangan"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_posted_by_users_id_fk" FOREIGN KEY ("posted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_rejected_by_users_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi_rincian" ADD CONSTRAINT "keu_transaksi_rincian_transaksi_id_keu_transaksi_id_fk" FOREIGN KEY ("transaksi_id") REFERENCES "public"."keu_transaksi"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "keu_transaksi_rincian" ADD CONSTRAINT "keu_transaksi_rincian_kategori_id_keu_kategori_id_fk" FOREIGN KEY ("kategori_id") REFERENCES "public"."keu_kategori"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "keu_anggaran_tahun_kategori_idx" ON "keu_anggaran" USING btree ("tahun","kategori_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_log_transaksi_idx" ON "keu_log" USING btree ("transaksi_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "keu_periode_tahun_bulan_idx" ON "keu_periode" USING btree ("tahun","bulan");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_transaksi_tanggal_idx" ON "keu_transaksi" USING btree ("tanggal");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_transaksi_status_idx" ON "keu_transaksi" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_transaksi_akun_idx" ON "keu_transaksi" USING btree ("akun_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_transaksi_ba_idx" ON "keu_transaksi" USING btree ("berita_acara_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_rincian_transaksi_idx" ON "keu_transaksi_rincian" USING btree ("transaksi_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "keu_rincian_kategori_idx" ON "keu_transaksi_rincian" USING btree ("kategori_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_pemasukan_lain" ADD CONSTRAINT "master_pemasukan_lain_keu_kategori_id_keu_kategori_id_fk" FOREIGN KEY ("keu_kategori_id") REFERENCES "public"."keu_kategori"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_pengeluaran" ADD CONSTRAINT "master_pengeluaran_keu_kategori_id_keu_kategori_id_fk" FOREIGN KEY ("keu_kategori_id") REFERENCES "public"."keu_kategori"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint

-- ─── Integritas data (tidak dikelola drizzle-kit) ────────────────────────────
ALTER TABLE "keu_akun" ADD CONSTRAINT "keu_akun_tipe_chk" CHECK ("tipe" IN ('kas', 'bank', 'ewallet'));--> statement-breakpoint
ALTER TABLE "keu_kategori" ADD CONSTRAINT "keu_kategori_jenis_chk" CHECK ("jenis" IN ('pemasukan', 'pengeluaran'));--> statement-breakpoint
ALTER TABLE "keu_kategori" ADD CONSTRAINT "keu_kategori_aktivitas_chk" CHECK ("aktivitas" IN ('operasional', 'investasi', 'pendanaan'));--> statement-breakpoint
ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_jenis_chk" CHECK ("jenis" IN ('pemasukan', 'pengeluaran', 'transfer'));--> statement-breakpoint
ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_status_chk" CHECK ("status" IN ('draft', 'diajukan', 'posted', 'ditolak', 'batal'));--> statement-breakpoint
ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_total_chk" CHECK ("total" >= 0);--> statement-breakpoint
ALTER TABLE "keu_transaksi" ADD CONSTRAINT "keu_transaksi_transfer_chk" CHECK (
	("jenis" = 'transfer' AND "akun_tujuan_id" IS NOT NULL AND "akun_tujuan_id" <> "akun_id")
	OR ("jenis" <> 'transfer' AND "akun_tujuan_id" IS NULL)
);--> statement-breakpoint
ALTER TABLE "keu_transaksi_rincian" ADD CONSTRAINT "keu_rincian_jumlah_chk" CHECK ("jumlah" > 0);--> statement-breakpoint
ALTER TABLE "keu_anggaran" ADD CONSTRAINT "keu_anggaran_jumlah_chk" CHECK ("jumlah" >= 0);--> statement-breakpoint
ALTER TABLE "keu_periode" ADD CONSTRAINT "keu_periode_bulan_chk" CHECK ("bulan" BETWEEN 1 AND 12);--> statement-breakpoint

-- ─── View mutasi: satu baris per akun yang terdampak transaksi posted ────────
-- Transfer menghasilkan dua baris (keluar dari akun asal, masuk ke akun tujuan).
CREATE OR REPLACE VIEW "keu_mutasi" AS
SELECT t.id AS transaksi_id, t.tanggal, t.jenis, t.akun_id,
	CASE WHEN t.jenis = 'pemasukan' THEN t.total ELSE 0 END::bigint AS masuk,
	CASE WHEN t.jenis = 'pemasukan' THEN 0 ELSE t.total END::bigint AS keluar
FROM keu_transaksi t
WHERE t.status = 'posted'
UNION ALL
SELECT t.id, t.tanggal, t.jenis, t.akun_tujuan_id, t.total::bigint, 0::bigint
FROM keu_transaksi t
WHERE t.status = 'posted' AND t.jenis = 'transfer';--> statement-breakpoint

-- ─── Bagan akun standar gereja ───────────────────────────────────────────────
INSERT INTO "keu_kategori" ("kode", "nama", "jenis", "aktivitas", "is_group", "display_order") VALUES
	('4.1', 'Persembahan Ibadah', 'pemasukan', 'operasional', true, 1),
	('4.2', 'Persembahan Khusus (Sampul)', 'pemasukan', 'operasional', true, 2),
	('4.3', 'Dana Pembangunan', 'pemasukan', 'pendanaan', true, 3),
	('4.4', 'Pemasukan Lain-lain', 'pemasukan', 'operasional', true, 4),
	('5.1', 'Pelayanan Ibadah', 'pengeluaran', 'operasional', true, 1),
	('5.2', 'Setoran & Kewajiban', 'pengeluaran', 'operasional', true, 2),
	('5.3', 'Operasional Gereja', 'pengeluaran', 'operasional', true, 3),
	('5.4', 'Pelayanan, Pembinaan & Diakonia', 'pengeluaran', 'operasional', true, 4),
	('5.5', 'Belanja Modal & Pembangunan', 'pengeluaran', 'investasi', true, 5),
	('5.9', 'Pengeluaran Lain-lain', 'pengeluaran', 'operasional', true, 9)
ON CONFLICT ("kode") DO NOTHING;--> statement-breakpoint
INSERT INTO "keu_kategori" ("kode", "nama", "jenis", "aktivitas", "parent_id", "display_order")
SELECT v.kode, v.nama, p.jenis, v.aktivitas, p.id, v.urut
FROM (VALUES
	('4.1.01', 'Persembahan Ibadah Minggu (Kantong/Sompoi)', 'operasional', '4.1', 1),
	('4.1.02', 'Kotak Persembahan', 'operasional', '4.1', 2),
	('4.1.03', 'Persembahan Ibadah Kolom', 'operasional', '4.1', 3),
	('4.1.04', 'Persembahan Ibadah BIPRA', 'operasional', '4.1', 4),
	('4.1.05', 'Persembahan Hari Raya Gerejawi', 'operasional', '4.1', 5),
	('4.2.01', 'Persembahan Perpuluhan', 'operasional', '4.2', 1),
	('4.2.02', 'Syukur HUT Pribadi/Pernikahan', 'operasional', '4.2', 2),
	('4.2.03', 'Persembahan Perjamuan Kudus', 'operasional', '4.2', 3),
	('4.2.04', 'Persembahan Natal', 'operasional', '4.2', 4),
	('4.2.05', 'Persembahan Akhir Tahun & Tahun Baru', 'operasional', '4.2', 5),
	('4.2.06', 'Persembahan Paskah', 'operasional', '4.2', 6),
	('4.2.07', 'Persembahan Syukur', 'operasional', '4.2', 7),
	('4.2.08', 'Sampul Lainnya', 'operasional', '4.2', 8),
	('4.3.01', 'Kotak Pembangunan', 'pendanaan', '4.3', 1),
	('4.3.02', 'Donasi Pembangunan', 'pendanaan', '4.3', 2),
	('4.4.01', 'Jasa Giro / Bunga Bank', 'operasional', '4.4', 1),
	('4.4.02', 'Sewa Fasilitas Gereja', 'operasional', '4.4', 2),
	('4.4.03', 'Donasi Umum', 'operasional', '4.4', 3),
	('4.4.99', 'Pemasukan Lainnya', 'operasional', '4.4', 99),
	('5.1.01', 'Honor Khadim', 'operasional', '5.1', 1),
	('5.1.02', 'Honor Pemusik', 'operasional', '5.1', 2),
	('5.1.03', 'Honor Kantoria', 'operasional', '5.1', 3),
	('5.1.04', 'Honor Multimedia', 'operasional', '5.1', 4),
	('5.1.05', 'Honor Kostor', 'operasional', '5.1', 5),
	('5.1.06', 'Honor Keamanan', 'operasional', '5.1', 6),
	('5.1.07', 'Honor Pembantu Admin', 'operasional', '5.1', 7),
	('5.1.08', 'Perlengkapan Ibadah & Sakramen', 'operasional', '5.1', 8),
	('5.2.01', 'Setoran ke Sinode', 'operasional', '5.2', 1),
	('5.2.02', 'Setoran ke Wilayah', 'operasional', '5.2', 2),
	('5.3.01', 'Listrik, Air & Internet', 'operasional', '5.3', 1),
	('5.3.02', 'ATK & Percetakan', 'operasional', '5.3', 2),
	('5.3.03', 'Konsumsi', 'operasional', '5.3', 3),
	('5.3.04', 'Transportasi', 'operasional', '5.3', 4),
	('5.3.05', 'Pemeliharaan Gedung & Inventaris', 'operasional', '5.3', 5),
	('5.3.06', 'Biaya Administrasi Bank', 'operasional', '5.3', 6),
	('5.3.07', 'Kebersihan', 'operasional', '5.3', 7),
	('5.4.01', 'Diakonia / Bantuan Sosial', 'operasional', '5.4', 1),
	('5.4.02', 'Kegiatan BIPRA', 'operasional', '5.4', 2),
	('5.4.03', 'Kegiatan Kolom', 'operasional', '5.4', 3),
	('5.4.04', 'Pembinaan & Katekisasi', 'operasional', '5.4', 4),
	('5.4.05', 'Perkunjungan & Duka', 'operasional', '5.4', 5),
	('5.5.01', 'Pembangunan Gedung', 'investasi', '5.5', 1),
	('5.5.02', 'Pembelian Inventaris / Aset', 'investasi', '5.5', 2),
	('5.9.99', 'Pengeluaran Lainnya', 'operasional', '5.9', 99)
) AS v(kode, nama, aktivitas, parent_kode, urut)
JOIN "keu_kategori" p ON p.kode = v.parent_kode
ON CONFLICT ("kode") DO NOTHING;--> statement-breakpoint

-- ─── Akun kas default ────────────────────────────────────────────────────────
INSERT INTO "keu_akun" ("kode", "nama", "tipe", "saldo_awal", "tanggal_saldo_awal", "display_order")
VALUES ('KAS-01', 'Kas Tunai', 'kas', 0, date_trunc('year', now())::date, 1)
ON CONFLICT ("kode") DO NOTHING;--> statement-breakpoint

-- ─── Pengaturan integrasi Berita Acara Keuangan ──────────────────────────────
INSERT INTO "keu_pengaturan" ("key", "value") VALUES
	('izinkan_saldo_minus', 'false'),
	('ba_auto_posting', 'true'),
	('ba_akun_id', (SELECT id::text FROM keu_akun WHERE kode = 'KAS-01')),
	('ba_kategori_kantong', (SELECT id::text FROM keu_kategori WHERE kode = '4.1.01')),
	('ba_kategori_kotak', (SELECT id::text FROM keu_kategori WHERE kode = '4.1.02')),
	('ba_kategori_pembangunan', (SELECT id::text FROM keu_kategori WHERE kode = '4.3.01')),
	('ba_kategori_pemasukan_default', (SELECT id::text FROM keu_kategori WHERE kode = '4.4.99')),
	('ba_kategori_pengeluaran_default', (SELECT id::text FROM keu_kategori WHERE kode = '5.9.99'))
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint

-- Mapping master berita acara -> kategori (data seed bawaan; seed.ts melakukan hal yang sama untuk DB baru)
UPDATE "master_pemasukan_lain" m SET "keu_kategori_id" = k.id
FROM (VALUES
	('Sampul Perpuluhan', '4.2.01'), ('Sampul HUT Pribadi/Pernikahan', '4.2.02'), ('Sampul Perjamuan Kudus', '4.2.03'),
	('Sampul Natal', '4.2.04'), ('Sampul Akhir Tahun', '4.2.05'), ('Sampul Tahun Baru', '4.2.05'), ('Sampul Paskah', '4.2.06'),
	('Sampul Syukur', '4.2.07'), ('Sampul Lainnya', '4.2.08'), ('Persembahan Ibadah Kolom', '4.1.03'),
	('Persembahan Ibadah BIPRA', '4.1.04')
) AS v(name, kode)
JOIN "keu_kategori" k ON k.kode = v.kode
WHERE m.name = v.name AND m.keu_kategori_id IS NULL;--> statement-breakpoint
UPDATE "master_pengeluaran" m SET "keu_kategori_id" = k.id
FROM (VALUES
	('Khadim', '5.1.01'), ('Pemusik', '5.1.02'), ('Kantoria', '5.1.03'), ('Multimedia', '5.1.04'),
	('Kostor', '5.1.05'), ('Keamanan', '5.1.06'), ('Pembantu Admin', '5.1.07')
) AS v(name, kode)
JOIN "keu_kategori" k ON k.kode = v.kode
WHERE m.name = v.name AND m.keu_kategori_id IS NULL;--> statement-breakpoint

-- ─── Hak akses ───────────────────────────────────────────────────────────────
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r.id, p.permission FROM "roles" r
CROSS JOIN (VALUES ('keuangan.view'), ('keuangan.manage'), ('keuangan.master')) AS p(permission)
WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r.id, p.permission FROM "roles" r
CROSS JOIN (VALUES
	('keuangan.view'), ('keuangan.manage'), ('keuangan.approve'), ('keuangan.master'), ('keuangan.tutup_buku')
) AS p(permission)
WHERE r.name = 'bendahara'
ON CONFLICT DO NOTHING;
