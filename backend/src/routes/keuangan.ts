import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../db/index.js";
import {
  users,
  keuAkun,
  keuKategori,
  keuTransaksi,
  keuTransaksiRincian,
  keuLampiran,
  keuLog,
  keuAnggaran,
  keuPeriode,
  keuPengaturan,
  beritaAcaraKeuangan,
  masterPemasukanLain,
  masterPengeluaran,
} from "../db/schema.js";
import { authMiddleware, getPermissionsForRoles, requirePermission } from "../middleware/auth.js";
import {
  EDITABLE_STATUS,
  JENIS_TRANSAKSI,
  KeuError,
  MAX_RUPIAH,
  NAMA_BULAN,
  PENGATURAN_KEYS,
  STATUS_TRANSAKSI,
  ambilAkun,
  bukukanBeritaAcara,
  catatLog,
  getPengaturan,
  nomorBaru,
  num,
  pastikanPeriodeTerbuka,
  pastikanSaldoCukup,
  pastikanSetelahSaldoAwal,
  rows,
  saldoAkun,
  saldoTerkini,
  validasiKategori,
  type JenisTransaksi,
  type Q,
} from "../lib/keuangan.js";
import { bacaJenis, bacaJumlah, bacaTanggal, kosong, pisahKode, samaTeks, teks, type NilaiSel } from "../lib/keuanganImport.js";
import laporanRoutes from "./keuanganLaporan.js";

const router = new Hono();

router.use("*", authMiddleware);

router.onError((err, c) => {
  if (err instanceof KeuError) return c.json({ error: err.message }, 400);
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});

const canView = requirePermission("keuangan.view");
const canManage = requirePermission("keuangan.manage");
const canApprove = requirePermission("keuangan.approve");
const canMaster = requirePermission("keuangan.master");
const canTutupBuku = requirePermission("keuangan.tutup_buku");

router.route("/laporan", laporanRoutes);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD");
const rupiah = z.number().int().min(0).max(MAX_RUPIAH);
const rupiahPositif = z.number().int().min(1, "Jumlah harus lebih dari 0").max(MAX_RUPIAH);
const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => v || null);
const idParam = (v: string) => (/^\d+$/.test(v) ? Number(v) : NaN);

async function namaUser(ids: (number | null | undefined)[]) {
  const unik = [...new Set(ids.filter((v): v is number => v != null))];
  if (!unik.length) return (_: number | null | undefined) => null as string | null;
  const data = await db.select({ id: users.id, username: users.username, fullName: users.fullName }).from(users).where(inArray(users.id, unik));
  const map = new Map(data.map((u) => [u.id, u.fullName || u.username]));
  return (id: number | null | undefined) => (id != null ? map.get(id) ?? null : null);
}

// Subquery id kategori beserta seluruh turunannya (untuk filter grup di semua tingkat)
const turunanKategori = (id: number) =>
  sql`with recursive turun as (
        select id from keu_kategori where id = ${id}
        union all
        select k.id from keu_kategori k join turun t on k.parent_id = t.id
      ) select id from turun`;

async function userCan(roles: string[], permission: string) {
  return (await getPermissionsForRoles(roles)).includes(permission);
}

// ═════════════════════════════════════════════════════════════════════════════
// MASTER: AKUN KAS & BANK
// ═════════════════════════════════════════════════════════════════════════════

const akunSchema = z.object({
  kode: z.string().trim().min(1).max(20).transform((v) => v.toUpperCase()),
  nama: z.string().trim().min(1).max(100),
  tipe: z.enum(["kas", "bank", "ewallet"]),
  namaBank: optText(100),
  nomorRekening: optText(50),
  atasNama: optText(100),
  saldoAwal: z.number().int().min(-MAX_RUPIAH).max(MAX_RUPIAH),
  tanggalSaldoAwal: isoDate,
  keterangan: optText(1000),
  displayOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

router.get("/akun", canView, async (c) => {
  const [data, saldo, usage] = await Promise.all([
    db.select().from(keuAkun).orderBy(asc(keuAkun.displayOrder), asc(keuAkun.kode)),
    saldoTerkini(db as Q),
    rows<{ akun_id: number; n: string }>(
      db as Q,
      sql`select akun_id, count(*) as n from (
            select akun_id from keu_transaksi union all
            select akun_tujuan_id from keu_transaksi where akun_tujuan_id is not null
          ) x group by akun_id`
    ),
  ]);
  const usageMap = new Map(usage.map((u) => [u.akun_id, num(u.n)]));
  return c.json(data.map((a) => ({ ...a, saldo: saldo.get(a.id) ?? 0, jumlahTransaksi: usageMap.get(a.id) ?? 0 })));
});

// Saldo awal / tanggalnya boleh diubah asal (1) tidak ada transaksi sebelum tanggal saldo awal yang baru,
// dan (2) tidak ada periode tutup buku yang saldonya ikut berubah (sejak tanggal paling awal, lama/baru).
async function cekUbahSaldoAwal(akunId: number, tanggalLama: string, tanggalBaru: string) {
  const [awal] = await rows<{ min: string | null }>(
    db as Q,
    sql`select min(tanggal)::text as min from keu_transaksi
        where (akun_id = ${akunId} or akun_tujuan_id = ${akunId}) and status <> 'batal'`
  );
  if (awal?.min && awal.min < tanggalBaru) {
    throw new KeuError(`Sudah ada transaksi sebelum ${tanggalBaru} (transaksi pertama ${awal.min}). Mundurkan tanggal saldo awal.`);
  }
  const sejak = tanggalLama < tanggalBaru ? tanggalLama : tanggalBaru;
  const [y, m] = sejak.split("-").map(Number);
  const [tutup] = await db
    .select({ id: keuPeriode.id })
    .from(keuPeriode)
    .where(sql`(${keuPeriode.tahun} * 100 + ${keuPeriode.bulan}) >= ${y * 100 + m}`)
    .limit(1);
  if (tutup) throw new KeuError("Saldo awal tidak bisa diubah karena sudah ada periode tutup buku yang terpengaruh. Buka periodenya dulu.");
}

router.post("/akun", canMaster, zValidator("json", akunSchema), async (c) => {
  const data = c.req.valid("json");
  const user = c.get("user");
  const [dup] = await db.select({ id: keuAkun.id }).from(keuAkun).where(eq(keuAkun.kode, data.kode)).limit(1);
  if (dup) throw new KeuError(`Kode akun ${data.kode} sudah dipakai`);
  const [item] = await db.insert(keuAkun).values({ ...data, createdBy: user.id, updatedBy: user.id }).returning();
  await catatLog(db as Q, null, "akun_tambah", user.id, `${item.kode} — ${item.nama}`);
  return c.json(item, 201);
});

router.put("/akun/:id", canMaster, zValidator("json", akunSchema), async (c) => {
  const id = idParam(c.req.param("id"));
  const data = c.req.valid("json");
  const user = c.get("user");
  const [lama] = await db.select().from(keuAkun).where(eq(keuAkun.id, id)).limit(1);
  if (!lama) return c.json({ error: "Akun tidak ditemukan" }, 404);
  const [dup] = await db.select({ id: keuAkun.id }).from(keuAkun).where(and(eq(keuAkun.kode, data.kode), ne(keuAkun.id, id))).limit(1);
  if (dup) throw new KeuError(`Kode akun ${data.kode} sudah dipakai`);
  if (lama.saldoAwal !== data.saldoAwal || lama.tanggalSaldoAwal !== data.tanggalSaldoAwal) {
    await cekUbahSaldoAwal(id, lama.tanggalSaldoAwal, data.tanggalSaldoAwal);
  }
  if (!data.isActive && lama.isActive) {
    const set = await getPengaturan(db as Q);
    if (set.ba_akun_id === String(id)) throw new KeuError("Akun ini dipakai untuk pembukuan berita acara. Ganti dulu di Pengaturan.");
  }
  const [item] = await db.update(keuAkun).set({ ...data, updatedAt: new Date(), updatedBy: user.id }).where(eq(keuAkun.id, id)).returning();
  const perubahan =
    lama.saldoAwal !== data.saldoAwal
      ? `Saldo awal Rp ${lama.saldoAwal.toLocaleString("id-ID")} → Rp ${data.saldoAwal.toLocaleString("id-ID")}`
      : null;
  await catatLog(db as Q, null, "akun_ubah", user.id, `${item.kode} — ${item.nama}${perubahan ? ` (${perubahan})` : ""}`);
  return c.json(item);
});

router.delete("/akun/:id", canMaster, async (c) => {
  const id = idParam(c.req.param("id"));
  const user = c.get("user");
  const [dipakai] = await db
    .select({ id: keuTransaksi.id })
    .from(keuTransaksi)
    .where(or(eq(keuTransaksi.akunId, id), eq(keuTransaksi.akunTujuanId, id)))
    .limit(1);
  if (dipakai) throw new KeuError("Akun sudah punya transaksi, tidak bisa dihapus. Nonaktifkan saja.");
  const set = await getPengaturan(db as Q);
  if (set.ba_akun_id === String(id)) throw new KeuError("Akun ini dipakai untuk pembukuan berita acara. Ganti dulu di Pengaturan.");
  const [deleted] = await db.delete(keuAkun).where(eq(keuAkun.id, id)).returning();
  if (!deleted) return c.json({ error: "Akun tidak ditemukan" }, 404);
  await catatLog(db as Q, null, "akun_hapus", user.id, `${deleted.kode} — ${deleted.nama}`);
  return c.json({ message: "Akun berhasil dihapus" });
});

// ═════════════════════════════════════════════════════════════════════════════
// MASTER: KATEGORI (BAGAN AKUN)
// ═════════════════════════════════════════════════════════════════════════════

const kategoriSchema = z.object({
  kode: z.string().trim().min(1).max(20),
  nama: z.string().trim().min(1).max(150),
  jenis: z.enum(["pemasukan", "pengeluaran"]),
  aktivitas: z.enum(["operasional", "investasi", "pendanaan"]),
  isGroup: z.boolean(),
  parentId: z.number().int().nullish().transform((v) => v ?? null),
  keterangan: optText(1000),
  displayOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

router.get("/kategori", canView, async (c) => {
  const [data, usage] = await Promise.all([
    db.select().from(keuKategori).orderBy(asc(keuKategori.kode)),
    rows<{ kategori_id: number; n: string }>(
      db as Q,
      sql`select kategori_id, count(*) as n from keu_transaksi_rincian group by kategori_id`
    ),
  ]);
  const usageMap = new Map(usage.map((u) => [u.kategori_id, num(u.n)]));
  return c.json(data.map((k) => ({ ...k, jumlahPemakaian: usageMap.get(k.id) ?? 0 })));
});

// Bagan akun bertingkat (bidang -> kelompok -> ... -> pos) seperti Mata Anggaran RAB GMIM
const MAKS_KEDALAMAN_KATEGORI = 6;

async function validasiStrukturKategori(data: z.infer<typeof kategoriSchema>, id?: number) {
  const sama = and(eq(keuKategori.jenis, data.jenis), eq(keuKategori.kode, data.kode));
  const [dup] = await db
    .select({ id: keuKategori.id })
    .from(keuKategori)
    .where(id ? and(sama, ne(keuKategori.id, id)) : sama)
    .limit(1);
  if (dup) throw new KeuError(`Kode ${data.kode} sudah dipakai di kategori ${data.jenis}`);

  if (data.parentId) {
    const [parent] = await db.select().from(keuKategori).where(eq(keuKategori.id, data.parentId)).limit(1);
    if (!parent || !parent.isGroup) throw new KeuError("Induk harus berupa grup");
    if (parent.jenis !== data.jenis) throw new KeuError("Jenis kategori harus sama dengan jenis grup induknya");
    // Rantai induk ke atas: tidak boleh memuat diri sendiri (siklus) & tidak terlalu dalam
    const [rantai] = await rows<{ ada_diri: boolean; tingkat: number }>(
      db as Q,
      sql`with recursive naik as (
            select id, parent_id, 1 as tingkat from keu_kategori where id = ${data.parentId}
            union all
            select k.id, k.parent_id, n.tingkat + 1 from keu_kategori k join naik n on k.id = n.parent_id
            where n.tingkat < 50
          )
          select coalesce(bool_or(id = ${id ?? -1}), false) as ada_diri, max(tingkat)::int as tingkat from naik`
    );
    if (rantai?.ada_diri) throw new KeuError("Induk tidak boleh berada di bawah kategori ini sendiri");
    if ((rantai?.tingkat ?? 0) + 1 > MAKS_KEDALAMAN_KATEGORI) {
      throw new KeuError(`Bagan akun maksimal ${MAKS_KEDALAMAN_KATEGORI} tingkat`);
    }
  }
  if (!id) return;

  const [lama] = await db.select().from(keuKategori).where(eq(keuKategori.id, id)).limit(1);
  if (!lama) throw new KeuError("Kategori tidak ditemukan");
  const [pakai] = await db.select({ id: keuTransaksiRincian.id }).from(keuTransaksiRincian).where(eq(keuTransaksiRincian.kategoriId, id)).limit(1);
  if (pakai && lama.jenis !== data.jenis) throw new KeuError("Jenis kategori yang sudah dipakai transaksi tidak bisa diubah");
  if (pakai && data.isGroup) throw new KeuError("Kategori yang sudah dipakai transaksi tidak bisa dijadikan grup");
  const [anak] = await db.select({ id: keuKategori.id, jenis: keuKategori.jenis }).from(keuKategori).where(eq(keuKategori.parentId, id));
  if (anak && !data.isGroup) throw new KeuError("Grup yang masih punya pos di bawahnya tidak bisa diubah jadi pos");
  if (anak && lama.jenis !== data.jenis) throw new KeuError("Jenis grup yang masih punya pos tidak bisa diubah");
}

router.post("/kategori", canMaster, zValidator("json", kategoriSchema), async (c) => {
  const data = c.req.valid("json");
  const user = c.get("user");
  await validasiStrukturKategori(data);
  const [item] = await db.insert(keuKategori).values({ ...data, createdBy: user.id, updatedBy: user.id }).returning();
  return c.json(item, 201);
});

router.put("/kategori/:id", canMaster, zValidator("json", kategoriSchema), async (c) => {
  const id = idParam(c.req.param("id"));
  const data = c.req.valid("json");
  const user = c.get("user");
  if (data.parentId === id) throw new KeuError("Kategori tidak bisa menjadi induk dirinya sendiri");
  await validasiStrukturKategori(data, id);
  const [item] = await db.update(keuKategori).set({ ...data, updatedAt: new Date(), updatedBy: user.id }).where(eq(keuKategori.id, id)).returning();
  if (!item) return c.json({ error: "Kategori tidak ditemukan" }, 404);
  return c.json(item);
});

router.delete("/kategori/:id", canMaster, async (c) => {
  const id = idParam(c.req.param("id"));
  const [pakai] = await db.select({ id: keuTransaksiRincian.id }).from(keuTransaksiRincian).where(eq(keuTransaksiRincian.kategoriId, id)).limit(1);
  if (pakai) throw new KeuError("Kategori sudah dipakai transaksi, tidak bisa dihapus. Nonaktifkan saja.");
  const [anak] = await db.select({ id: keuKategori.id }).from(keuKategori).where(eq(keuKategori.parentId, id)).limit(1);
  if (anak) throw new KeuError("Grup masih punya pos di bawahnya");
  const set = await getPengaturan(db as Q);
  if (Object.entries(set).some(([k, v]) => k.startsWith("ba_kategori") && v === String(id))) {
    throw new KeuError("Kategori dipakai di Pengaturan integrasi berita acara");
  }
  const [deleted] = await db.delete(keuKategori).where(eq(keuKategori.id, id)).returning();
  if (!deleted) return c.json({ error: "Kategori tidak ditemukan" }, 404);
  return c.json({ message: "Kategori berhasil dihapus" });
});

// ═════════════════════════════════════════════════════════════════════════════
// ANGGARAN (RAPB)
// ═════════════════════════════════════════════════════════════════════════════

router.get("/anggaran", canView, async (c) => {
  const tahun = parseInt(c.req.query("tahun") ?? "") || new Date().getFullYear();
  const data = await db
    .select({ kategoriId: keuAnggaran.kategoriId, jumlah: keuAnggaran.jumlah, keterangan: keuAnggaran.keterangan })
    .from(keuAnggaran)
    .where(eq(keuAnggaran.tahun, tahun));
  return c.json({ tahun, items: data });
});

router.put(
  "/anggaran",
  canMaster,
  zValidator(
    "json",
    z.object({
      tahun: z.number().int().min(2000).max(2100),
      items: z.array(z.object({ kategoriId: z.number().int(), jumlah: rupiah, keterangan: optText(500) })).max(1000),
    })
  ),
  async (c) => {
    const { tahun, items } = c.req.valid("json");
    const user = c.get("user");
    const ids = items.map((i) => i.kategoriId);
    if (ids.length) {
      const kat = await db.select({ id: keuKategori.id, isGroup: keuKategori.isGroup }).from(keuKategori).where(inArray(keuKategori.id, ids));
      if (kat.length !== new Set(ids).size || kat.some((k) => k.isGroup)) throw new KeuError("Anggaran hanya untuk pos (bukan grup) yang valid");
    }
    await db.transaction(async (tx) => {
      for (const i of items) {
        if (i.jumlah === 0 && !i.keterangan) {
          await tx.delete(keuAnggaran).where(and(eq(keuAnggaran.tahun, tahun), eq(keuAnggaran.kategoriId, i.kategoriId)));
          continue;
        }
        await tx
          .insert(keuAnggaran)
          .values({ tahun, kategoriId: i.kategoriId, jumlah: i.jumlah, keterangan: i.keterangan, updatedBy: user.id })
          .onConflictDoUpdate({
            target: [keuAnggaran.tahun, keuAnggaran.kategoriId],
            set: { jumlah: i.jumlah, keterangan: i.keterangan, updatedAt: new Date(), updatedBy: user.id },
          });
      }
      await catatLog(tx as unknown as Q, null, "anggaran_simpan", user.id, `Anggaran tahun ${tahun} (${items.length} pos)`);
    });
    return c.json({ message: "Anggaran berhasil disimpan" });
  }
);

// Salin anggaran dari tahun lain, opsional dengan kenaikan persen (dibulatkan ke ribuan)
router.post(
  "/anggaran/salin",
  canMaster,
  zValidator(
    "json",
    z.object({
      dariTahun: z.number().int(),
      keTahun: z.number().int(),
      persen: z.number().min(-100).max(1000).default(0),
      timpa: z.boolean().default(false),
    })
  ),
  async (c) => {
    const { dariTahun, keTahun, persen, timpa } = c.req.valid("json");
    const user = c.get("user");
    if (dariTahun === keTahun) throw new KeuError("Tahun sumber dan tujuan sama");
    const sumber = await db.select().from(keuAnggaran).where(eq(keuAnggaran.tahun, dariTahun));
    if (!sumber.length) throw new KeuError(`Belum ada anggaran tahun ${dariTahun}`);
    let n = 0;
    await db.transaction(async (tx) => {
      for (const s of sumber) {
        const jumlah = Math.max(0, Math.round((s.jumlah * (1 + persen / 100)) / 1000) * 1000);
        const q = tx.insert(keuAnggaran).values({ tahun: keTahun, kategoriId: s.kategoriId, jumlah, keterangan: s.keterangan, updatedBy: user.id });
        const res = timpa
          ? await q.onConflictDoUpdate({ target: [keuAnggaran.tahun, keuAnggaran.kategoriId], set: { jumlah, updatedAt: new Date(), updatedBy: user.id } }).returning({ id: keuAnggaran.id })
          : await q.onConflictDoNothing().returning({ id: keuAnggaran.id });
        n += res.length;
      }
      await catatLog(tx as unknown as Q, null, "anggaran_salin", user.id, `Salin ${dariTahun} → ${keTahun} (${persen >= 0 ? "+" : ""}${persen}%), ${n} pos`);
    });
    return c.json({ message: `${n} pos anggaran disalin ke tahun ${keTahun}`, jumlah: n });
  }
);

// ═════════════════════════════════════════════════════════════════════════════
// PENGATURAN & INTEGRASI BERITA ACARA
// ═════════════════════════════════════════════════════════════════════════════

router.get("/pengaturan", canView, async (c) => {
  const [pengaturan, pemasukanLain, pengeluaran] = await Promise.all([
    getPengaturan(db as Q),
    db.select({ id: masterPemasukanLain.id, name: masterPemasukanLain.name, keuKategoriId: masterPemasukanLain.keuKategoriId, isActive: masterPemasukanLain.isActive })
      .from(masterPemasukanLain).orderBy(asc(masterPemasukanLain.displayOrder), asc(masterPemasukanLain.id)),
    db.select({ id: masterPengeluaran.id, name: masterPengeluaran.name, keuKategoriId: masterPengeluaran.keuKategoriId, keuKategoriSoreId: masterPengeluaran.keuKategoriSoreId, isActive: masterPengeluaran.isActive })
      .from(masterPengeluaran).orderBy(asc(masterPengeluaran.displayOrder), asc(masterPengeluaran.id)),
  ]);
  return c.json({ pengaturan, mapping: { pemasukanLain, pengeluaran } });
});

const mappingItem = z.object({ id: z.number().int(), keuKategoriId: z.number().int().nullable() });
// Pengeluaran boleh punya kategori khusus untuk Ibadah Minggu Sore (mis. Khadim Pagi vs Sore)
const mappingPengeluaran = mappingItem.extend({ keuKategoriSoreId: z.number().int().nullable().default(null) });

router.put(
  "/pengaturan",
  canMaster,
  zValidator(
    "json",
    z.object({
      pengaturan: z.record(z.enum(PENGATURAN_KEYS), z.string().max(50).nullable()),
      mapping: z.object({ pemasukanLain: z.array(mappingItem), pengeluaran: z.array(mappingPengeluaran) }),
    })
  ),
  async (c) => {
    const { pengaturan, mapping } = c.req.valid("json");
    const user = c.get("user");

    // Validasi referensi supaya pembukuan otomatis tidak gagal di belakang
    const akunId = pengaturan.ba_akun_id;
    if (akunId) await ambilAkun(db as Q, Number(akunId), "Akun kas berita acara");
    const cekKat = async (v: string | null | undefined, jenis: "pemasukan" | "pengeluaran") => {
      if (v) await validasiKategori(db as Q, [Number(v)], jenis);
    };
    await cekKat(pengaturan.ba_kategori_persembahan_subuh, "pemasukan");
    await cekKat(pengaturan.ba_kategori_persembahan_pagi, "pemasukan");
    await cekKat(pengaturan.ba_kategori_persembahan_sore, "pemasukan");
    await cekKat(pengaturan.ba_kategori_persembahan_lainnya, "pemasukan");
    await cekKat(pengaturan.ba_kategori_pembangunan, "pemasukan");
    await cekKat(pengaturan.ba_kategori_pemasukan_default, "pemasukan");
    await cekKat(pengaturan.ba_kategori_pengeluaran_default, "pengeluaran");
    await validasiKategori(db as Q, mapping.pemasukanLain.map((m) => m.keuKategoriId).filter((v): v is number => v != null), "pemasukan");
    await validasiKategori(
      db as Q,
      mapping.pengeluaran.flatMap((m) => [m.keuKategoriId, m.keuKategoriSoreId]).filter((v): v is number => v != null),
      "pengeluaran"
    );

    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(pengaturan)) {
        await tx
          .insert(keuPengaturan)
          .values({ key, value, updatedBy: user.id })
          .onConflictDoUpdate({ target: keuPengaturan.key, set: { value, updatedAt: new Date(), updatedBy: user.id } });
      }
      for (const m of mapping.pemasukanLain) {
        await tx.update(masterPemasukanLain).set({ keuKategoriId: m.keuKategoriId }).where(eq(masterPemasukanLain.id, m.id));
      }
      for (const m of mapping.pengeluaran) {
        await tx
          .update(masterPengeluaran)
          .set({ keuKategoriId: m.keuKategoriId, keuKategoriSoreId: m.keuKategoriSoreId })
          .where(eq(masterPengeluaran.id, m.id));
      }
      await catatLog(tx as unknown as Q, null, "pengaturan_ubah", user.id, "Pengaturan keuangan diperbarui");
    });
    return c.json({ message: "Pengaturan berhasil disimpan" });
  }
);

// Berita acara Posted yang belum punya voucher aktif
router.get("/berita-acara/belum-dibukukan", canView, async (c) => {
  const data = await db
    .select({
      id: beritaAcaraKeuangan.id,
      jenisIbadah: beritaAcaraKeuangan.jenisIbadah,
      tanggalIbadah: beritaAcaraKeuangan.tanggalIbadah,
      khadim: beritaAcaraKeuangan.khadim,
      jumlahPemasukan: beritaAcaraKeuangan.jumlahPemasukan,
      jumlahPengeluaran: beritaAcaraKeuangan.jumlahPengeluaran,
      approvedAt: beritaAcaraKeuangan.approvedAt,
    })
    .from(beritaAcaraKeuangan)
    .where(
      and(
        eq(beritaAcaraKeuangan.status, "posted"),
        sql`not exists (select 1 from keu_transaksi t where t.berita_acara_id = ${beritaAcaraKeuangan.id} and t.status <> 'batal')`
      )
    )
    .orderBy(asc(beritaAcaraKeuangan.tanggalIbadah));
  return c.json(data);
});

router.post("/berita-acara/:id/bukukan", canApprove, async (c) => {
  const id = idParam(c.req.param("id"));
  const user = c.get("user");
  const nomor = await db.transaction((tx) => bukukanBeritaAcara(tx as unknown as Q, id, user.id));
  return c.json({ message: `Berhasil dibukukan: ${nomor.join(", ")}`, nomor });
});

// ═════════════════════════════════════════════════════════════════════════════
// TRANSAKSI (VOUCHER)
// ═════════════════════════════════════════════════════════════════════════════

const transaksiSchema = z
  .object({
    jenis: z.enum(JENIS_TRANSAKSI),
    tanggal: isoDate,
    akunId: z.number().int(),
    akunTujuanId: z.number().int().nullish(),
    jumlahTransfer: rupiahPositif.nullish(),
    pihak: optText(150),
    keterangan: z.string().trim().min(1, "Keterangan wajib diisi").max(500),
    referensi: optText(100),
    rincian: z
      .array(z.object({ kategoriId: z.number().int(), uraian: optText(255), jumlah: rupiahPositif }))
      .max(100),
    // draft = simpan saja, ajukan = minta approval, posting = langsung posting (butuh keuangan.approve)
    aksi: z.enum(["draft", "ajukan", "posting"]).default("draft"),
  })
  .superRefine((d, ctx) => {
    if (d.jenis === "transfer") {
      if (!d.akunTujuanId) ctx.addIssue({ code: "custom", message: "Akun tujuan wajib diisi", path: ["akunTujuanId"] });
      else if (d.akunTujuanId === d.akunId) ctx.addIssue({ code: "custom", message: "Akun tujuan harus berbeda dari akun asal", path: ["akunTujuanId"] });
      if (!d.jumlahTransfer) ctx.addIssue({ code: "custom", message: "Jumlah transfer wajib diisi", path: ["jumlahTransfer"] });
    } else if (!d.rincian.length) {
      ctx.addIssue({ code: "custom", message: "Minimal satu rincian kategori", path: ["rincian"] });
    }
  });

type TransaksiInput = z.infer<typeof transaksiSchema>;
type TransaksiRow = typeof keuTransaksi.$inferSelect;

async function siapkanTransaksi(q: Q, d: TransaksiInput) {
  const akun = await ambilAkun(q, d.akunId, "Akun");
  pastikanSetelahSaldoAwal(akun, d.tanggal);
  let total: number;
  let rincian: { kategoriId: number; uraian: string | null; jumlah: number }[] = [];
  if (d.jenis === "transfer") {
    const tujuan = await ambilAkun(q, d.akunTujuanId!, "Akun tujuan");
    pastikanSetelahSaldoAwal(tujuan, d.tanggal);
    total = d.jumlahTransfer!;
  } else {
    await validasiKategori(q, d.rincian.map((r) => r.kategoriId), d.jenis);
    rincian = d.rincian;
    total = rincian.reduce((s, r) => s + r.jumlah, 0);
    if (total > MAX_RUPIAH) throw new KeuError("Total transaksi terlalu besar");
  }
  await pastikanPeriodeTerbuka(q, d.tanggal);
  return {
    header: {
      jenis: d.jenis,
      tanggal: d.tanggal,
      akunId: d.akunId,
      akunTujuanId: d.jenis === "transfer" ? d.akunTujuanId! : null,
      total,
      pihak: d.pihak,
      keterangan: d.keterangan,
      referensi: d.referensi,
    },
    rincian,
  };
}

async function simpanRincian(q: Q, transaksiId: number, rincian: { kategoriId: number; uraian: string | null; jumlah: number }[]) {
  await q.delete(keuTransaksiRincian).where(eq(keuTransaksiRincian.transaksiId, transaksiId));
  if (rincian.length) {
    await q.insert(keuTransaksiRincian).values(rincian.map((r, i) => ({ transaksiId, ...r, urutan: i })));
  }
}

async function postingTransaksi(q: Q, trx: TransaksiRow, userId: number) {
  await pastikanPeriodeTerbuka(q, trx.tanggal);
  if (trx.jenis !== "pemasukan") await pastikanSaldoCukup(q, trx.akunId, trx.tanggal, trx.total);
  const nomor = trx.nomor ?? (await nomorBaru(q, trx.jenis as JenisTransaksi, trx.tanggal));
  const now = new Date();
  await q
    .update(keuTransaksi)
    .set({ status: "posted", nomor, postedAt: now, postedBy: userId, updatedAt: now, updatedBy: userId })
    .where(eq(keuTransaksi.id, trx.id));
  await catatLog(q, trx.id, "posting", userId, `Nomor bukti ${nomor}`);
  return nomor;
}

// Filter bersama untuk daftar & export
function filterTransaksi(qs: Record<string, string>): SQL | undefined {
  const conds: SQL[] = [];
  if (qs.jenis && (JENIS_TRANSAKSI as readonly string[]).includes(qs.jenis)) conds.push(eq(keuTransaksi.jenis, qs.jenis));
  if (qs.status && (STATUS_TRANSAKSI as readonly string[]).includes(qs.status)) conds.push(eq(keuTransaksi.status, qs.status));
  if (qs.status === "perlu_tindakan") conds.push(inArray(keuTransaksi.status, ["draft", "diajukan", "ditolak"]));
  if (qs.sumber) conds.push(eq(keuTransaksi.sumber, qs.sumber));
  if (/^\d+$/.test(qs.akunId ?? "")) {
    const akunId = Number(qs.akunId);
    conds.push(or(eq(keuTransaksi.akunId, akunId), eq(keuTransaksi.akunTujuanId, akunId))!);
  }
  if (/^\d+$/.test(qs.kategoriId ?? "")) {
    // Kategori grup ikut menyaring semua pos di bawahnya (semua tingkat)
    conds.push(
      sql`exists (select 1 from keu_transaksi_rincian r
                  where r.transaksi_id = ${keuTransaksi.id} and r.kategori_id in (${turunanKategori(Number(qs.kategoriId))}))`
    );
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.dari ?? "")) conds.push(gte(keuTransaksi.tanggal, qs.dari));
  if (/^\d{4}-\d{2}-\d{2}$/.test(qs.sampai ?? "")) conds.push(lte(keuTransaksi.tanggal, qs.sampai));
  if (qs.search) {
    const s = `%${qs.search}%`;
    conds.push(or(ilike(keuTransaksi.nomor, s), ilike(keuTransaksi.keterangan, s), ilike(keuTransaksi.pihak, s), ilike(keuTransaksi.referensi, s))!);
  }
  return conds.length ? and(...conds) : undefined;
}

const akunTujuan = alias(keuAkun, "akun_tujuan");
const kategoriRingkas = sql<string | null>`(
  select string_agg(distinct k.nama, ', ') from keu_transaksi_rincian r
  join keu_kategori k on k.id = r.kategori_id where r.transaksi_id = ${keuTransaksi.id})`;

router.get("/transaksi", canView, async (c) => {
  const qs = c.req.query();
  const pageNum = Math.max(1, parseInt(qs.page ?? "1") || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(qs.limit ?? "20") || 20));
  const filter = filterTransaksi(qs);
  const sortAsc = qs.urut === "lama";

  const [data, [agg]] = await Promise.all([
    db
      .select({
        id: keuTransaksi.id,
        nomor: keuTransaksi.nomor,
        jenis: keuTransaksi.jenis,
        tanggal: keuTransaksi.tanggal,
        akunId: keuTransaksi.akunId,
        akunNama: keuAkun.nama,
        akunTujuanId: keuTransaksi.akunTujuanId,
        akunTujuanNama: akunTujuan.nama,
        total: keuTransaksi.total,
        pihak: keuTransaksi.pihak,
        keterangan: keuTransaksi.keterangan,
        status: keuTransaksi.status,
        sumber: keuTransaksi.sumber,
        kategori: kategoriRingkas,
        jumlahLampiran: sql<number>`(select count(*) from keu_lampiran l where l.transaksi_id = ${keuTransaksi.id})`.mapWith(Number),
        updatedAt: keuTransaksi.updatedAt,
      })
      .from(keuTransaksi)
      .innerJoin(keuAkun, eq(keuTransaksi.akunId, keuAkun.id))
      .leftJoin(akunTujuan, eq(keuTransaksi.akunTujuanId, akunTujuan.id))
      .where(filter)
      .orderBy(sortAsc ? asc(keuTransaksi.tanggal) : desc(keuTransaksi.tanggal), sortAsc ? asc(keuTransaksi.id) : desc(keuTransaksi.id))
      .limit(limitNum)
      .offset((pageNum - 1) * limitNum),
    db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        masuk: sql<number>`coalesce(sum(${keuTransaksi.total}) filter (where ${keuTransaksi.jenis} = 'pemasukan' and ${keuTransaksi.status} = 'posted'), 0)`.mapWith(Number),
        keluar: sql<number>`coalesce(sum(${keuTransaksi.total}) filter (where ${keuTransaksi.jenis} = 'pengeluaran' and ${keuTransaksi.status} = 'posted'), 0)`.mapWith(Number),
        transfer: sql<number>`coalesce(sum(${keuTransaksi.total}) filter (where ${keuTransaksi.jenis} = 'transfer' and ${keuTransaksi.status} = 'posted'), 0)`.mapWith(Number),
      })
      .from(keuTransaksi)
      .where(filter),
  ]);

  return c.json({
    data,
    ringkasan: { masuk: agg.masuk, keluar: agg.keluar, transfer: agg.transfer, selisih: agg.masuk - agg.keluar },
    pagination: { page: pageNum, limit: limitNum, total: agg.count, totalPages: Math.ceil(agg.count / limitNum) },
  });
});

// Export CSV per baris rincian (pemisah ";" + BOM supaya rapi dibuka di Excel versi Indonesia)
router.get("/transaksi/export", canView, async (c) => {
  const filter = filterTransaksi(c.req.query());
  const data = await db
    .select({
      nomor: keuTransaksi.nomor,
      tanggal: keuTransaksi.tanggal,
      jenis: keuTransaksi.jenis,
      status: keuTransaksi.status,
      akun: keuAkun.nama,
      akunTujuan: akunTujuan.nama,
      pihak: keuTransaksi.pihak,
      keterangan: keuTransaksi.keterangan,
      referensi: keuTransaksi.referensi,
      total: keuTransaksi.total,
      kategoriKode: keuKategori.kode,
      kategoriNama: keuKategori.nama,
      uraian: keuTransaksiRincian.uraian,
      jumlah: keuTransaksiRincian.jumlah,
    })
    .from(keuTransaksi)
    .innerJoin(keuAkun, eq(keuTransaksi.akunId, keuAkun.id))
    .leftJoin(akunTujuan, eq(keuTransaksi.akunTujuanId, akunTujuan.id))
    .leftJoin(keuTransaksiRincian, eq(keuTransaksiRincian.transaksiId, keuTransaksi.id))
    .leftJoin(keuKategori, eq(keuTransaksiRincian.kategoriId, keuKategori.id))
    .where(filter)
    .orderBy(asc(keuTransaksi.tanggal), asc(keuTransaksi.id), asc(keuTransaksiRincian.urutan))
    .limit(20000);

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Nomor", "Tanggal", "Jenis", "Status", "Akun", "Akun Tujuan", "Kode Kategori", "Kategori", "Uraian", "Keterangan", "Pihak", "Referensi", "Masuk", "Keluar"];
  const lines = data.map((r) => {
    const jumlah = r.jumlah ?? r.total;
    return [
      r.nomor ?? "(belum posting)", r.tanggal, r.jenis, r.status, r.akun, r.akunTujuan, r.kategoriKode, r.kategoriNama, r.uraian,
      r.keterangan, r.pihak, r.referensi,
      r.jenis === "pemasukan" ? jumlah : "",
      r.jenis === "pemasukan" ? "" : jumlah,
    ].map(esc).join(";");
  });
  const csv = "﻿" + [header.join(";"), ...lines].join("\r\n");
  return c.body(csv, 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="transaksi-keuangan.csv"`,
  });
});

router.get("/transaksi/:id{[0-9]+}", canView, async (c) => {
  const id = idParam(c.req.param("id"));
  const [row] = await db
    .select({ trx: keuTransaksi, akunNama: keuAkun.nama, akunKode: keuAkun.kode, akunTujuanNama: akunTujuan.nama, akunTujuanKode: akunTujuan.kode })
    .from(keuTransaksi)
    .innerJoin(keuAkun, eq(keuTransaksi.akunId, keuAkun.id))
    .leftJoin(akunTujuan, eq(keuTransaksi.akunTujuanId, akunTujuan.id))
    .where(eq(keuTransaksi.id, id))
    .limit(1);
  if (!row) return c.json({ error: "Transaksi tidak ditemukan" }, 404);
  const t = row.trx;

  const [rincian, lampiran, log, ba] = await Promise.all([
    db
      .select({
        kategoriId: keuTransaksiRincian.kategoriId,
        kategoriKode: keuKategori.kode,
        kategoriNama: keuKategori.nama,
        uraian: keuTransaksiRincian.uraian,
        jumlah: keuTransaksiRincian.jumlah,
      })
      .from(keuTransaksiRincian)
      .innerJoin(keuKategori, eq(keuTransaksiRincian.kategoriId, keuKategori.id))
      .where(eq(keuTransaksiRincian.transaksiId, id))
      .orderBy(asc(keuTransaksiRincian.urutan)),
    db
      .select({ id: keuLampiran.id, namaFile: keuLampiran.namaFile, mimeType: keuLampiran.mimeType, ukuran: keuLampiran.ukuran, createdAt: keuLampiran.createdAt })
      .from(keuLampiran)
      .where(eq(keuLampiran.transaksiId, id))
      .orderBy(asc(keuLampiran.id)),
    db.select().from(keuLog).where(eq(keuLog.transaksiId, id)).orderBy(asc(keuLog.createdAt), asc(keuLog.id)),
    t.beritaAcaraId
      ? db
          .select({ id: beritaAcaraKeuangan.id, jenisIbadah: beritaAcaraKeuangan.jenisIbadah, tanggalIbadah: beritaAcaraKeuangan.tanggalIbadah })
          .from(beritaAcaraKeuangan)
          .where(eq(beritaAcaraKeuangan.id, t.beritaAcaraId))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const nama = await namaUser([t.createdBy, t.submittedBy, t.postedBy, t.rejectedBy, t.voidedBy, ...log.map((l) => l.userId)]);
  const [y, m] = t.tanggal.split("-").map(Number);
  const [tutup] = await db.select({ id: keuPeriode.id }).from(keuPeriode).where(and(eq(keuPeriode.tahun, y), eq(keuPeriode.bulan, m))).limit(1);

  return c.json({
    ...t,
    akunNama: row.akunNama,
    akunKode: row.akunKode,
    akunTujuanNama: row.akunTujuanNama,
    akunTujuanKode: row.akunTujuanKode,
    createdByName: nama(t.createdBy),
    submittedByName: nama(t.submittedBy),
    postedByName: nama(t.postedBy),
    rejectedByName: nama(t.rejectedBy),
    voidedByName: nama(t.voidedBy),
    periodeTertutup: !!tutup,
    rincian,
    lampiran,
    log: log.map((l) => ({ id: l.id, aksi: l.aksi, catatan: l.catatan, userName: nama(l.userId), createdAt: l.createdAt })),
    beritaAcara: ba,
  });
});

router.post("/transaksi", canManage, zValidator("json", transaksiSchema), async (c) => {
  const data = c.req.valid("json");
  const user = c.get("user");
  if (data.aksi === "posting" && !(await userCan(user.roles, "keuangan.approve"))) {
    return c.json({ error: "Anda tidak punya hak untuk posting transaksi" }, 403);
  }

  const result = await db.transaction(async (tx) => {
    const q = tx as unknown as Q;
    const { header, rincian } = await siapkanTransaksi(q, data);
    const now = new Date();
    const [trx] = await tx
      .insert(keuTransaksi)
      .values({
        ...header,
        status: data.aksi === "ajukan" ? "diajukan" : "draft",
        submittedAt: data.aksi === "draft" ? null : now,
        submittedBy: data.aksi === "draft" ? null : user.id,
        createdBy: user.id,
        updatedBy: user.id,
      })
      .returning();
    await simpanRincian(q, trx.id, rincian);
    await catatLog(q, trx.id, "buat", user.id);
    if (data.aksi === "ajukan") await catatLog(q, trx.id, "ajukan", user.id);
    if (data.aksi === "posting") await postingTransaksi(q, trx, user.id);
    return trx;
  });
  return c.json(result, 201);
});

// ─── Import massal (file Excel / tempel dari Excel) ──────────────────────────
// Satu baris = satu rincian. Baris dengan "No" sama digabung jadi satu bukti.
// Semua atau tidak sama sekali: satu galat saja = tidak ada yang disimpan.
// simpan=false = periksa saja (diproses lengkap termasuk cek periode & saldo, lalu di-rollback).

const MAKS_IMPORT_TRANSAKSI = 500;
const KOLOM_IMPORT = ["no", "tanggal", "jenis", "akun", "akunTujuan", "kategori", "uraian", "jumlah", "keterangan", "pihak", "referensi"] as const;
const selImport = z.union([z.string().max(1000), z.number(), z.null()]).optional();
const importSchema = z.object({
  aksi: z.enum(["draft", "ajukan", "posting"]).default("ajukan"),
  simpan: z.boolean().default(false),
  namaFile: z.string().trim().max(255).nullish(),
  baris: z
    .array(z.object({ baris: z.number().int().min(1), ...Object.fromEntries(KOLOM_IMPORT.map((k) => [k, selImport])) }) as z.ZodType<BarisImport>)
    .max(5000, "Maksimal 5000 baris per import"),
});
type BarisImport = { baris: number } & Partial<Record<(typeof KOLOM_IMPORT)[number], NilaiSel>>;

type HasilImport = {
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

const URUT_JENIS: Record<JenisTransaksi, number> = { pemasukan: 0, transfer: 1, pengeluaran: 2 };
const IMPORT_ROLLBACK = new Error("import-rollback");
const labelSisi = (j: string) => (j === "pemasukan" ? "Pendapatan" : "Belanja");

router.post("/transaksi/import", canManage, zValidator("json", importSchema), async (c) => {
  const { aksi, simpan, namaFile, baris } = c.req.valid("json");
  const user = c.get("user");
  if (aksi === "posting" && !(await userCan(user.roles, "keuangan.approve"))) {
    return c.json({ error: "Anda tidak punya hak untuk posting transaksi" }, 403);
  }

  // Baris yang hanya berisi "No" dianggap kosong
  const isi = baris.filter((b) => KOLOM_IMPORT.some((k) => k !== "no" && !kosong(b[k])));
  if (!isi.length) return c.json({ error: "Tidak ada baris berisi data" }, 400);

  const kelompok = new Map<string, BarisImport[]>();
  for (const b of isi) {
    const key = kosong(b.no) ? `#${b.baris}` : `no:${teks(b.no).toLowerCase()}`;
    kelompok.set(key, [...(kelompok.get(key) ?? []), b]);
  }
  if (kelompok.size > MAKS_IMPORT_TRANSAKSI) {
    return c.json({ error: `Maksimal ${MAKS_IMPORT_TRANSAKSI} transaksi per import (file ini berisi ${kelompok.size}). Pecah jadi beberapa file.` }, 400);
  }

  const [daftarAkun, daftarKategori] = await Promise.all([db.select().from(keuAkun), db.select().from(keuKategori)]);
  type Akun = (typeof daftarAkun)[number];
  type Kategori = (typeof daftarKategori)[number];

  const bacaAkun = (v: NilaiSel) => {
    const s = teks(v);
    if (!s) return { ok: false as const, pesan: "Akun wajib diisi" };
    const { kode } = pisahKode(s);
    const a = daftarAkun.find((x) => samaTeks(x.kode, kode)) ?? daftarAkun.find((x) => samaTeks(x.nama, s));
    if (!a) return { ok: false as const, pesan: `Akun "${s}" tidak ditemukan` };
    if (!a.isActive) return { ok: false as const, pesan: `Akun "${a.nama}" sudah nonaktif` };
    return { ok: true as const, nilai: a };
  };
  const bacaKategori = (v: NilaiSel, jenis: "pemasukan" | "pengeluaran"): { ok: true; nilai: Kategori } | { ok: false; pesan: string } => {
    const { kode, nama } = pisahKode(v);
    if (!kode) return { ok: false, pesan: "Kode mata anggaran wajib diisi" };
    const k = daftarKategori.find((x) => x.jenis === jenis && samaTeks(x.kode, kode));
    const lain = daftarKategori.find((x) => x.jenis !== jenis && samaTeks(x.kode, kode));
    // Kode yang sama ada di dua sisi: kalau nama di sel cocok dengan pos sisi lain, berarti salah pilih jenis
    const salahSisi = lain && !lain.isGroup && (!k || (nama && !samaTeks(k.nama, nama) && samaTeks(lain.nama, nama)));
    if (salahSisi) return { ok: false, pesan: `${lain.kode} ${lain.nama} adalah pos ${labelSisi(lain.jenis)}, tidak cocok untuk transaksi ${jenis}` };
    if (!k) return { ok: false, pesan: `Kode mata anggaran "${kode}" tidak ada di ${labelSisi(jenis)}` };
    if (k.isGroup) return { ok: false, pesan: `${k.kode} ${k.nama} adalah grup, pilih pos di bawahnya` };
    if (!k.isActive) return { ok: false, pesan: `Mata anggaran ${k.kode} ${k.nama} sudah nonaktif` };
    return { ok: true, nilai: k };
  };

  const daftar: { hasil: HasilImport; data: TransaksiInput | null }[] = [];
  const kunciSama = new Map<string, number>();

  for (const rows of kelompok.values()) {
    const no = kosong(rows[0].no) ? null : teks(rows[0].no);
    const h: HasilImport = {
      baris: rows.map((r) => r.baris), no, jenis: null, tanggal: null, akun: null, akunTujuan: null,
      keterangan: "", pihak: null, referensi: null, rincian: [], total: 0, id: null, nomor: null, galat: [], peringatan: [],
    };
    const galat = (b: number, p: string) => h.galat.push(rows.length > 1 ? `Baris ${b}: ${p}` : p);

    // Kolom kepala bukti: diambil dari baris pertama yang terisi; baris lain boleh kosong atau harus sama
    const kepala = <T,>(k: "tanggal" | "jenis" | "akun" | "akunTujuan", baca: (v: NilaiSel) => { ok: true; nilai: T } | { ok: false; pesan: string }, label: string): T | null => {
      const terisi = rows.filter((r) => !kosong(r[k]));
      const r0 = baca(terisi[0]?.[k] ?? null);
      if (!r0.ok) {
        galat(terisi[0]?.baris ?? rows[0].baris, r0.pesan);
        return null;
      }
      for (const r of terisi.slice(1)) {
        const ri = baca(r[k]);
        if (!ri.ok || ri.nilai !== r0.nilai) galat(r.baris, `${label} berbeda dengan baris lain ber-No ${no}`);
      }
      return r0.nilai;
    };

    const jenis = kepala("jenis", bacaJenis, "Jenis");
    const tanggal = kepala("tanggal", bacaTanggal, "Tanggal");
    const akun = kepala<Akun>("akun", bacaAkun, "Akun");
    let akunTujuan: Akun | null = null;
    if (jenis === "transfer") {
      akunTujuan = kepala<Akun>("akunTujuan", (v) => (kosong(v) ? { ok: false, pesan: "Akun tujuan wajib diisi untuk transfer" } : bacaAkun(v)), "Akun tujuan");
      if (akun && akunTujuan && akun.id === akunTujuan.id) galat(rows[0].baris, "Akun tujuan harus berbeda dari akun asal");
    } else if (rows.some((r) => !kosong(r.akunTujuan))) {
      h.peringatan.push("Akun tujuan diabaikan (hanya dipakai untuk transfer)");
    }
    h.jenis = jenis;
    h.tanggal = tanggal;
    h.akun = akun ? `${akun.kode} ${akun.nama}` : null;
    h.akunTujuan = akunTujuan ? `${akunTujuan.kode} ${akunTujuan.nama}` : null;

    const isiPertama = (k: "keterangan" | "pihak" | "referensi" | "uraian") => teks(rows.find((r) => !kosong(r[k]))?.[k]);
    h.pihak = isiPertama("pihak") || null;
    h.referensi = isiPertama("referensi") || null;
    if ((h.pihak?.length ?? 0) > 150) galat(rows[0].baris, "Pihak maksimal 150 karakter");
    if ((h.referensi?.length ?? 0) > 100) galat(rows[0].baris, "No. referensi maksimal 100 karakter");

    // Rincian per baris
    const rincian: { kategoriId: number; uraian: string | null; jumlah: number }[] = [];
    for (const r of rows) {
      const jml = bacaJumlah(r.jumlah);
      if (!jml.ok) galat(r.baris, jml.pesan);
      // Uraian kosong tapi keterangan baris ini beda dari keterangan bukti -> jadikan uraian
      let uraian = teks(r.uraian) || null;
      if (!uraian && rows.length > 1 && !kosong(r.keterangan) && teks(r.keterangan) !== isiPertama("keterangan")) uraian = teks(r.keterangan);
      if ((uraian?.length ?? 0) > 255) galat(r.baris, "Uraian maksimal 255 karakter");

      if (jenis === "transfer") {
        if (jml.ok) h.total += jml.nilai;
        continue;
      }
      if (!jenis) continue;
      const kat = bacaKategori(r.kategori, jenis);
      if (!kat.ok) galat(r.baris, kat.pesan);
      if (kat.ok && jml.ok) {
        rincian.push({ kategoriId: kat.nilai.id, uraian, jumlah: jml.nilai });
        h.rincian.push({ kode: kat.nilai.kode, nama: kat.nilai.nama, uraian, jumlah: jml.nilai });
        h.total += jml.nilai;
      }
    }
    if (jenis === "transfer" && rows.some((r) => !kosong(r.kategori))) h.peringatan.push("Kode mata anggaran diabaikan untuk transfer");
    if (rincian.length > 100) galat(rows[0].baris, "Maksimal 100 rincian per transaksi");
    if (h.total > MAX_RUPIAH) galat(rows[0].baris, "Total transaksi terlalu besar");

    h.keterangan = isiPertama("keterangan") || isiPertama("uraian") || h.rincian[0]?.nama || (jenis === "transfer" ? "Transfer antar akun" : "");
    if (!isiPertama("keterangan") && h.keterangan) h.peringatan.push("Keterangan kosong, diisi otomatis dari uraian/mata anggaran");
    if (!h.keterangan) galat(rows[0].baris, "Keterangan wajib diisi");
    if (h.keterangan.length > 500) galat(rows[0].baris, "Keterangan maksimal 500 karakter");

    // Duplikat di dalam file yang sama
    if (jenis && tanggal && akun) {
      const kunci = [tanggal, akun.id, jenis, h.total, h.keterangan.toLowerCase()].join("|");
      const sebelumnya = kunciSama.get(kunci);
      if (sebelumnya) h.peringatan.push(`Sama persis dengan transaksi di baris ${sebelumnya} (tanggal, akun, jumlah, keterangan)`);
      else kunciSama.set(kunci, rows[0].baris);
    }

    const data: TransaksiInput | null =
      h.galat.length || !jenis || !tanggal || !akun
        ? null
        : {
            jenis, tanggal, akunId: akun.id,
            akunTujuanId: akunTujuan?.id ?? null,
            jumlahTransfer: jenis === "transfer" ? h.total : null,
            pihak: h.pihak, keterangan: h.keterangan, referensi: h.referensi,
            rincian, aksi,
          };
    daftar.push({ hasil: h, data });
  }

  // Kemungkinan sudah pernah diinput (mis. file yang sama diimport dua kali)
  const siap = daftar.filter((d) => d.data);
  if (siap.length) {
    const tgl = siap.map((d) => d.data!.tanggal).sort();
    const ada = await db
      .select({ tanggal: keuTransaksi.tanggal, akunId: keuTransaksi.akunId, jenis: keuTransaksi.jenis, total: keuTransaksi.total, keterangan: keuTransaksi.keterangan, nomor: keuTransaksi.nomor, status: keuTransaksi.status })
      .from(keuTransaksi)
      .where(and(gte(keuTransaksi.tanggal, tgl[0]), lte(keuTransaksi.tanggal, tgl[tgl.length - 1]), ne(keuTransaksi.status, "batal")));
    for (const { hasil: h, data: d } of siap) {
      const m = ada.find((t) => t.tanggal === d!.tanggal && t.akunId === d!.akunId && t.jenis === d!.jenis && num(t.total) === h.total && samaTeks(t.keterangan, d!.keterangan));
      if (m) h.peringatan.push(`Mirip transaksi yang sudah ada: ${m.nomor ?? `(${m.status})`}. Pastikan bukan input ganda.`);
    }
  }

  // Proses ke database. Urut tanggal (pemasukan dulu) supaya cek saldo & nomor bukti berurutan wajar.
  const urut = [...siap].sort(
    (a, b) => a.data!.tanggal.localeCompare(b.data!.tanggal) || URUT_JENIS[a.data!.jenis] - URUT_JENIS[b.data!.jenis] || a.hasil.baris[0] - b.hasil.baris[0]
  );
  const adaGalat = () => daftar.some((d) => d.hasil.galat.length);
  const sumber = `Import${namaFile ? ` dari ${namaFile}` : ""}`;
  try {
    await db.transaction(async (tx) => {
      for (const { hasil: h, data } of urut) {
        try {
          await tx.transaction(async (sp) => {
            const q = sp as unknown as Q;
            const { header, rincian } = await siapkanTransaksi(q, data!);
            const now = new Date();
            const [trx] = await sp
              .insert(keuTransaksi)
              .values({
                ...header,
                status: aksi === "ajukan" ? "diajukan" : "draft",
                submittedAt: aksi === "draft" ? null : now,
                submittedBy: aksi === "draft" ? null : user.id,
                createdBy: user.id,
                updatedBy: user.id,
              })
              .returning();
            await simpanRincian(q, trx.id, rincian);
            await catatLog(q, trx.id, "buat", user.id, `${sumber}, baris ${h.baris.join(", ")}`);
            if (aksi === "ajukan") await catatLog(q, trx.id, "ajukan", user.id);
            if (aksi === "posting") h.nomor = await postingTransaksi(q, trx, user.id);
            h.id = trx.id;
          });
        } catch (e) {
          if (!(e instanceof KeuError)) throw e;
          h.galat.push(e.message);
        }
      }
      if (!simpan || adaGalat()) throw IMPORT_ROLLBACK;
      await catatLog(tx as unknown as Q, null, "import", user.id, `${urut.length} transaksi (${aksi}). ${sumber}`);
    });
  } catch (e) {
    if (e !== IMPORT_ROLLBACK) throw e;
  }

  const hasil = daftar.map((d) => d.hasil);
  const disimpan = simpan && !adaGalat();
  if (!disimpan) hasil.forEach((h) => (h.id = null));
  const jumlahJenis = (j: JenisTransaksi) => hasil.filter((h) => h.jenis === j).reduce((s, h) => s + h.total, 0);
  return c.json({
    ok: !adaGalat(),
    disimpan,
    aksi,
    ringkasan: {
      transaksi: hasil.length,
      baris: isi.length,
      masuk: jumlahJenis("pemasukan"),
      keluar: jumlahJenis("pengeluaran"),
      transfer: jumlahJenis("transfer"),
      bermasalah: hasil.filter((h) => h.galat.length).length,
      peringatan: hasil.filter((h) => h.peringatan.length).length,
    },
    transaksi: hasil,
  });
});

router.put("/transaksi/:id{[0-9]+}", canManage, zValidator("json", transaksiSchema), async (c) => {
  const id = idParam(c.req.param("id"));
  const data = c.req.valid("json");
  const user = c.get("user");
  if (data.aksi === "posting" && !(await userCan(user.roles, "keuangan.approve"))) {
    return c.json({ error: "Anda tidak punya hak untuk posting transaksi" }, 403);
  }

  const result = await db.transaction(async (tx) => {
    const q = tx as unknown as Q;
    const [lama] = await tx.select().from(keuTransaksi).where(eq(keuTransaksi.id, id)).for("update").limit(1);
    if (!lama) throw new KeuError("Transaksi tidak ditemukan");
    if (!EDITABLE_STATUS.includes(lama.status as "draft")) throw new KeuError("Hanya transaksi Draft / Ditolak yang bisa diubah");
    if (lama.sumber !== "manual") throw new KeuError("Transaksi dari berita acara tidak bisa diubah manual");
    // Tanggal lama juga harus di periode terbuka (memindahkan transaksi keluar dari periode tertutup)
    await pastikanPeriodeTerbuka(q, lama.tanggal);

    const { header, rincian } = await siapkanTransaksi(q, data);
    const now = new Date();
    const [trx] = await tx
      .update(keuTransaksi)
      .set({
        ...header,
        status: data.aksi === "ajukan" ? "diajukan" : "draft",
        ...(data.aksi !== "draft" ? { submittedAt: now, submittedBy: user.id } : {}),
        updatedAt: now,
        updatedBy: user.id,
      })
      .where(eq(keuTransaksi.id, id))
      .returning();
    await simpanRincian(q, id, rincian);
    await catatLog(q, id, "ubah", user.id);
    if (data.aksi === "ajukan") await catatLog(q, id, "ajukan", user.id);
    if (data.aksi === "posting") await postingTransaksi(q, trx, user.id);
    return trx;
  });
  return c.json(result);
});

router.delete("/transaksi/:id{[0-9]+}", canManage, async (c) => {
  const id = idParam(c.req.param("id"));
  const [lama] = await db.select().from(keuTransaksi).where(eq(keuTransaksi.id, id)).limit(1);
  if (!lama) return c.json({ error: "Transaksi tidak ditemukan" }, 404);
  if (!EDITABLE_STATUS.includes(lama.status as "draft") || lama.sumber !== "manual") {
    throw new KeuError("Hanya transaksi manual berstatus Draft / Ditolak yang bisa dihapus. Transaksi posted dibatalkan (void).");
  }
  await db.delete(keuTransaksi).where(eq(keuTransaksi.id, id));
  return c.json({ message: "Transaksi berhasil dihapus" });
});

// Ambil transaksi dengan lock + cek status yang diizinkan
async function kunciTransaksi(q: Q, id: number, boleh: string[], pesan: string) {
  const [trx] = await q.select().from(keuTransaksi).where(eq(keuTransaksi.id, id)).for("update").limit(1);
  if (!trx) throw new KeuError("Transaksi tidak ditemukan");
  if (!boleh.includes(trx.status)) throw new KeuError(pesan);
  return trx;
}

router.post("/transaksi/:id{[0-9]+}/ajukan", canManage, async (c) => {
  const id = idParam(c.req.param("id"));
  const user = c.get("user");
  await db.transaction(async (tx) => {
    const q = tx as unknown as Q;
    const trx = await kunciTransaksi(q, id, EDITABLE_STATUS, "Hanya transaksi Draft / Ditolak yang bisa diajukan");
    await pastikanPeriodeTerbuka(q, trx.tanggal);
    const now = new Date();
    await tx.update(keuTransaksi).set({ status: "diajukan", submittedAt: now, submittedBy: user.id, updatedAt: now, updatedBy: user.id }).where(eq(keuTransaksi.id, id));
    await catatLog(q, id, "ajukan", user.id);
  });
  return c.json({ message: "Transaksi diajukan untuk approval" });
});

router.post("/transaksi/:id{[0-9]+}/posting", canApprove, async (c) => {
  const id = idParam(c.req.param("id"));
  const user = c.get("user");
  const nomor = await db.transaction(async (tx) => {
    const q = tx as unknown as Q;
    const trx = await kunciTransaksi(q, id, ["draft", "diajukan", "ditolak"], "Transaksi ini tidak bisa diposting");
    return postingTransaksi(q, trx, user.id);
  });
  return c.json({ message: `Transaksi diposting dengan nomor ${nomor}`, nomor });
});

router.post(
  "/transaksi/:id{[0-9]+}/tolak",
  canApprove,
  zValidator("json", z.object({ catatan: z.string().trim().min(1, "Catatan wajib diisi").max(1000) })),
  async (c) => {
    const id = idParam(c.req.param("id"));
    const { catatan } = c.req.valid("json");
    const user = c.get("user");
    await db.transaction(async (tx) => {
      const q = tx as unknown as Q;
      await kunciTransaksi(q, id, ["diajukan"], "Hanya transaksi yang sedang diajukan yang bisa ditolak");
      const now = new Date();
      await tx.update(keuTransaksi).set({ status: "ditolak", rejectedAt: now, rejectedBy: user.id, catatanReview: catatan, updatedAt: now, updatedBy: user.id }).where(eq(keuTransaksi.id, id));
      await catatLog(q, id, "tolak", user.id, catatan);
    });
    return c.json({ message: "Transaksi dikembalikan untuk revisi" });
  }
);

router.post(
  "/transaksi/:id{[0-9]+}/batal",
  canApprove,
  zValidator("json", z.object({ alasan: z.string().trim().min(1, "Alasan pembatalan wajib diisi").max(1000) })),
  async (c) => {
    const id = idParam(c.req.param("id"));
    const { alasan } = c.req.valid("json");
    const user = c.get("user");
    await db.transaction(async (tx) => {
      const q = tx as unknown as Q;
      const trx = await kunciTransaksi(q, id, ["posted"], "Hanya transaksi Posted yang bisa dibatalkan");
      await pastikanPeriodeTerbuka(q, trx.tanggal);
      // Membatalkan pemasukan / transfer masuk tidak boleh membuat saldo akun penerima minus
      if (trx.jenis === "pemasukan") await pastikanSaldoCukup(q, trx.akunId, trx.tanggal, trx.total);
      if (trx.jenis === "transfer" && trx.akunTujuanId) await pastikanSaldoCukup(q, trx.akunTujuanId, trx.tanggal, trx.total);
      const now = new Date();
      await tx.update(keuTransaksi).set({ status: "batal", voidedAt: now, voidedBy: user.id, catatanReview: alasan, updatedAt: now, updatedBy: user.id }).where(eq(keuTransaksi.id, id));
      await catatLog(q, id, "batal", user.id, alasan);
    });
    return c.json({ message: "Transaksi dibatalkan" });
  }
);

// ─── Lampiran ────────────────────────────────────────────────────────────────

const LAMPIRAN_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const LAMPIRAN_MAX_BYTES = 2 * 1024 * 1024;
const LAMPIRAN_MAX_JUMLAH = 10;

router.post(
  "/transaksi/:id{[0-9]+}/lampiran",
  canManage,
  zValidator("json", z.object({ namaFile: z.string().trim().min(1).max(255), dataUrl: z.string().max(3_000_000) })),
  async (c) => {
    const id = idParam(c.req.param("id"));
    const { namaFile, dataUrl } = c.req.valid("json");
    const user = c.get("user");
    const match = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) throw new KeuError("Format file tidak valid");
    const [, mimeType, data] = match;
    if (!LAMPIRAN_MIME.includes(mimeType)) throw new KeuError("Hanya gambar (JPG/PNG/WEBP) atau PDF yang diizinkan");
    const ukuran = Math.floor((data.length * 3) / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
    if (ukuran > LAMPIRAN_MAX_BYTES) throw new KeuError("Ukuran file maksimal 2 MB");

    const [trx] = await db.select({ status: keuTransaksi.status }).from(keuTransaksi).where(eq(keuTransaksi.id, id)).limit(1);
    if (!trx) return c.json({ error: "Transaksi tidak ditemukan" }, 404);
    if (trx.status === "batal") throw new KeuError("Transaksi yang dibatalkan tidak bisa ditambah lampiran");
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(keuLampiran).where(eq(keuLampiran.transaksiId, id));
    if (n >= LAMPIRAN_MAX_JUMLAH) throw new KeuError(`Maksimal ${LAMPIRAN_MAX_JUMLAH} lampiran per transaksi`);

    const [item] = await db
      .insert(keuLampiran)
      .values({ transaksiId: id, namaFile, mimeType, ukuran, data, createdBy: user.id })
      .returning({ id: keuLampiran.id, namaFile: keuLampiran.namaFile, mimeType: keuLampiran.mimeType, ukuran: keuLampiran.ukuran, createdAt: keuLampiran.createdAt });
    await catatLog(db as Q, id, "lampiran_tambah", user.id, namaFile);
    return c.json(item, 201);
  }
);

router.get("/lampiran/:id{[0-9]+}", canView, async (c) => {
  const id = idParam(c.req.param("id"));
  const [item] = await db.select().from(keuLampiran).where(eq(keuLampiran.id, id)).limit(1);
  if (!item) return c.json({ error: "Lampiran tidak ditemukan" }, 404);
  return c.body(Buffer.from(item.data, "base64"), 200, {
    "Content-Type": item.mimeType,
    "Content-Disposition": `inline; filename="${encodeURIComponent(item.namaFile)}"`,
    "Cache-Control": "private, max-age=3600",
  });
});

router.delete("/lampiran/:id{[0-9]+}", canManage, async (c) => {
  const id = idParam(c.req.param("id"));
  const user = c.get("user");
  const [item] = await db
    .select({ id: keuLampiran.id, namaFile: keuLampiran.namaFile, transaksiId: keuLampiran.transaksiId, status: keuTransaksi.status })
    .from(keuLampiran)
    .innerJoin(keuTransaksi, eq(keuLampiran.transaksiId, keuTransaksi.id))
    .where(eq(keuLampiran.id, id))
    .limit(1);
  if (!item) return c.json({ error: "Lampiran tidak ditemukan" }, 404);
  if (!EDITABLE_STATUS.includes(item.status as "draft")) throw new KeuError("Lampiran hanya bisa dihapus saat transaksi Draft / Ditolak");
  await db.delete(keuLampiran).where(eq(keuLampiran.id, id));
  await catatLog(db as Q, item.transaksiId, "lampiran_hapus", user.id, item.namaFile);
  return c.json({ message: "Lampiran dihapus" });
});

// ═════════════════════════════════════════════════════════════════════════════
// TUTUP BUKU
// ═════════════════════════════════════════════════════════════════════════════

const akhirBulan = (tahun: number, bulan: number) => {
  const d = new Date(Date.UTC(tahun, bulan, 0));
  return d.toISOString().slice(0, 10);
};

router.get("/periode", canView, async (c) => {
  const tahun = parseInt(c.req.query("tahun") ?? "") || new Date().getFullYear();
  const [tutup, stat] = await Promise.all([
    db.select().from(keuPeriode).where(eq(keuPeriode.tahun, tahun)),
    rows<{ bulan: number; posted: string; pending: string; masuk: string; keluar: string }>(
      db as Q,
      sql`select extract(month from tanggal)::int as bulan,
            count(*) filter (where status = 'posted') as posted,
            count(*) filter (where status in ('draft', 'diajukan', 'ditolak')) as pending,
            coalesce(sum(total) filter (where status = 'posted' and jenis = 'pemasukan'), 0) as masuk,
            coalesce(sum(total) filter (where status = 'posted' and jenis = 'pengeluaran'), 0) as keluar
          from keu_transaksi where extract(year from tanggal) = ${tahun}
          group by 1`
    ),
  ]);
  const nama = await namaUser(tutup.map((t) => t.ditutupBy));
  const statMap = new Map(stat.map((s) => [s.bulan, s]));
  return c.json({
    tahun,
    bulan: Array.from({ length: 12 }, (_, i) => {
      const b = i + 1;
      const t = tutup.find((x) => x.bulan === b);
      const s = statMap.get(b);
      return {
        bulan: b,
        nama: NAMA_BULAN[i],
        transaksiPosted: num(s?.posted),
        transaksiPending: num(s?.pending),
        masuk: num(s?.masuk),
        keluar: num(s?.keluar),
        ditutup: t ? { at: t.ditutupAt, oleh: nama(t.ditutupBy), catatan: t.catatan, saldo: t.saldo } : null,
      };
    }),
  });
});

const periodeSchema = z.object({
  tahun: z.number().int().min(2000).max(2100),
  bulan: z.number().int().min(1).max(12),
  catatan: optText(1000),
});

router.post("/periode/tutup", canTutupBuku, zValidator("json", periodeSchema), async (c) => {
  const { tahun, bulan, catatan } = c.req.valid("json");
  const user = c.get("user");
  const label = `${NAMA_BULAN[bulan - 1]} ${tahun}`;
  const akhir = akhirBulan(tahun, bulan);

  await db.transaction(async (tx) => {
    const q = tx as unknown as Q;
    const [ada] = await tx.select({ id: keuPeriode.id }).from(keuPeriode).where(and(eq(keuPeriode.tahun, tahun), eq(keuPeriode.bulan, bulan))).limit(1);
    if (ada) throw new KeuError(`Periode ${label} sudah ditutup`);
    const [pending] = await rows<{ n: string }>(
      q,
      sql`select count(*) as n from keu_transaksi
          where status in ('draft', 'diajukan', 'ditolak') and tanggal between ${`${akhir.slice(0, 8)}01`} and ${akhir}`
    );
    if (num(pending?.n) > 0) {
      throw new KeuError(`Masih ada ${num(pending.n)} transaksi Draft/Diajukan/Ditolak di ${label}. Selesaikan atau hapus dulu.`);
    }
    const saldo = await saldoAkun(q, akhir, "akhir");
    const akun = await tx.select({ id: keuAkun.id, kode: keuAkun.kode, nama: keuAkun.nama }).from(keuAkun).orderBy(asc(keuAkun.kode));
    await tx.insert(keuPeriode).values({
      tahun,
      bulan,
      catatan,
      ditutupBy: user.id,
      saldo: akun.map((a) => ({ akunId: a.id, kode: a.kode, nama: a.nama, saldo: saldo.get(a.id) ?? 0 })),
    });
    await catatLog(q, null, "tutup_buku", user.id, `Tutup buku ${label}${catatan ? `: ${catatan}` : ""}`);
  });
  return c.json({ message: `Periode ${label} berhasil ditutup` });
});

router.post(
  "/periode/buka",
  canTutupBuku,
  zValidator("json", periodeSchema.extend({ catatan: z.string().trim().min(1, "Alasan membuka periode wajib diisi").max(1000) })),
  async (c) => {
    const { tahun, bulan, catatan } = c.req.valid("json");
    const user = c.get("user");
    const label = `${NAMA_BULAN[bulan - 1]} ${tahun}`;
    const [deleted] = await db.delete(keuPeriode).where(and(eq(keuPeriode.tahun, tahun), eq(keuPeriode.bulan, bulan))).returning();
    if (!deleted) throw new KeuError(`Periode ${label} belum ditutup`);
    await catatLog(db as Q, null, "buka_buku", user.id, `Buka kembali ${label}: ${catatan}`);
    return c.json({ message: `Periode ${label} dibuka kembali` });
  }
);

// Riwayat aktivitas non-transaksi (tutup buku, master, pengaturan)
router.get("/log", canView, async (c) => {
  const limit = Math.min(200, parseInt(c.req.query("limit") ?? "50") || 50);
  const data = await db.select().from(keuLog).where(isNull(keuLog.transaksiId)).orderBy(desc(keuLog.createdAt)).limit(limit);
  const nama = await namaUser(data.map((l) => l.userId));
  return c.json(data.map((l) => ({ id: l.id, aksi: l.aksi, catatan: l.catatan, userName: nama(l.userId), createdAt: l.createdAt })));
});

export default router;
