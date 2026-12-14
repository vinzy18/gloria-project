CREATE TABLE IF NOT EXISTS "berita_acara_ibadah" (
	"id" serial PRIMARY KEY NOT NULL,
	"jenis_ibadah" varchar(100) NOT NULL,
	"tanggal_ibadah" date NOT NULL,
	"khadim" varchar(255) NOT NULL,
	"pji" varchar(100),
	"pendamping_khadim" varchar(100),
	"petugas_persembahan" varchar(100),
	"kolom_petugas_id" integer,
	"jumlah_laki" integer DEFAULT 0 NOT NULL,
	"jumlah_perempuan" integer DEFAULT 0 NOT NULL,
	"jumlah_total" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "berita_acara_ibadah_lagu" (
	"id" serial PRIMARY KEY NOT NULL,
	"ibadah_id" integer NOT NULL,
	"lagu_id" integer NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "berita_acara_ibadah_petugas" (
	"id" serial PRIMARY KEY NOT NULL,
	"ibadah_id" integer NOT NULL,
	"peran" varchar(30) NOT NULL,
	"nama" varchar(255) NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "berita_acara_ibadah_presensi" (
	"id" serial PRIMARY KEY NOT NULL,
	"ibadah_id" integer NOT NULL,
	"pelsus_id" integer,
	"nama" varchar(100) NOT NULL,
	"kategori" varchar(30),
	"jabatan" varchar(100),
	"pelayanan" varchar(30),
	"status" varchar(20) DEFAULT 'tidak_hadir' NOT NULL,
	"urutan" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "master_kolom" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "master_kolom_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "master_lagu" (
	"id" serial PRIMARY KEY NOT NULL,
	"judul" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by" integer
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah" ADD CONSTRAINT "berita_acara_ibadah_kolom_petugas_id_master_kolom_id_fk" FOREIGN KEY ("kolom_petugas_id") REFERENCES "public"."master_kolom"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah" ADD CONSTRAINT "berita_acara_ibadah_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah" ADD CONSTRAINT "berita_acara_ibadah_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah_lagu" ADD CONSTRAINT "berita_acara_ibadah_lagu_ibadah_id_berita_acara_ibadah_id_fk" FOREIGN KEY ("ibadah_id") REFERENCES "public"."berita_acara_ibadah"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah_lagu" ADD CONSTRAINT "berita_acara_ibadah_lagu_lagu_id_master_lagu_id_fk" FOREIGN KEY ("lagu_id") REFERENCES "public"."master_lagu"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah_petugas" ADD CONSTRAINT "berita_acara_ibadah_petugas_ibadah_id_berita_acara_ibadah_id_fk" FOREIGN KEY ("ibadah_id") REFERENCES "public"."berita_acara_ibadah"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah_presensi" ADD CONSTRAINT "berita_acara_ibadah_presensi_ibadah_id_berita_acara_ibadah_id_fk" FOREIGN KEY ("ibadah_id") REFERENCES "public"."berita_acara_ibadah"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "berita_acara_ibadah_presensi" ADD CONSTRAINT "berita_acara_ibadah_presensi_pelsus_id_pelsus_id_fk" FOREIGN KEY ("pelsus_id") REFERENCES "public"."pelsus"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_kolom" ADD CONSTRAINT "master_kolom_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_kolom" ADD CONSTRAINT "master_kolom_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "master_lagu" ADD CONSTRAINT "master_lagu_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "berita_acara_ibadah_tanggal_idx" ON "berita_acara_ibadah" USING btree ("tanggal_ibadah");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "master_lagu_judul_lower_idx" ON "master_lagu" USING btree (lower("judul"));--> statement-breakpoint
-- Data awal master kolom: Kolom 1 - Kolom 9
INSERT INTO "master_kolom" ("name", "display_order")
SELECT 'Kolom ' || n, n FROM generate_series(1, 9) AS n
ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint
-- Permission baru Berita Acara Ibadah untuk role admin
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r.id, p.permission FROM "roles" r
CROSS JOIN (VALUES ('ibadah.view'), ('ibadah.manage')) AS p(permission)
WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;