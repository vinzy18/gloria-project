// Logika inti modul Keuangan yang dipakai bersama oleh route keuangan & berita acara.
import { and, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import * as schema from "../db/schema.js";
import {
  keuAkun,
  keuKategori,
  keuTransaksi,
  keuTransaksiRincian,
  keuLog,
  keuPeriode,
  keuNomorCounter,
  keuPengaturan,
  beritaAcaraKeuangan,
  beritaAcaraPemasukanLain,
  beritaAcaraPengeluaran,
  masterPemasukanLain,
  masterPengeluaran,
} from "../db/schema.js";

// db biasa maupun transaksi (tx) sama-sama memenuhi tipe ini
export type Q = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

// Error bisnis -> dikembalikan ke client sebagai 400 dengan pesan apa adanya
export class KeuError extends Error {}

export const JENIS_TRANSAKSI = ["pemasukan", "pengeluaran", "transfer"] as const;
export type JenisTransaksi = (typeof JENIS_TRANSAKSI)[number];
export const STATUS_TRANSAKSI = ["draft", "diajukan", "posted", "ditolak", "batal"] as const;
export type StatusTransaksi = (typeof STATUS_TRANSAKSI)[number];
export const EDITABLE_STATUS: StatusTransaksi[] = ["draft", "ditolak"];

export const PREFIX_NOMOR: Record<JenisTransaksi, string> = {
  pemasukan: "BKM",
  pengeluaran: "BKK",
  transfer: "TRF",
};

export const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

// Batas aman Number untuk rupiah (jauh di bawah Number.MAX_SAFE_INTEGER)
export const MAX_RUPIAH = 999_999_999_999;

export const num = (v: unknown) => Number(v ?? 0);

export const formatTanggal = (tanggal: string) => {
  const [y, m, d] = tanggal.split("-").map(Number);
  return `${d} ${NAMA_BULAN[m - 1]} ${y}`;
};

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Hasil raw query postgres-js berupa array baris; bigint/numeric datang sebagai string
export async function rows<T>(q: Q, query: SQL): Promise<T[]> {
  return (await q.execute(query)) as unknown as T[];
}

// ─── Periode / tutup buku ────────────────────────────────────────────────────

export async function pastikanPeriodeTerbuka(q: Q, ...tanggal: string[]) {
  for (const t of new Set(tanggal)) {
    const [y, m] = t.split("-").map(Number);
    const [row] = await q
      .select({ id: keuPeriode.id })
      .from(keuPeriode)
      .where(and(eq(keuPeriode.tahun, y), eq(keuPeriode.bulan, m)))
      .limit(1);
    if (row) throw new KeuError(`Periode ${NAMA_BULAN[m - 1]} ${y} sudah tutup buku. Buka periode dulu untuk mengubah transaksi.`);
  }
}

// ─── Nomor bukti ─────────────────────────────────────────────────────────────

// Nomor urut per jenis per bulan transaksi: BKM/2026/12/0001. Aman untuk request bersamaan (upsert atomik).
export async function nomorBaru(q: Q, jenis: JenisTransaksi, tanggal: string) {
  const prefix = PREFIX_NOMOR[jenis];
  const periode = tanggal.slice(0, 7);
  const [row] = await q
    .insert(keuNomorCounter)
    .values({ prefix, periode, last: 1 })
    .onConflictDoUpdate({
      target: [keuNomorCounter.prefix, keuNomorCounter.periode],
      set: { last: sql`${keuNomorCounter.last} + 1` },
    })
    .returning({ last: keuNomorCounter.last });
  return `${prefix}/${periode.replace("-", "/")}/${String(row.last).padStart(4, "0")}`;
}

// ─── Audit trail ─────────────────────────────────────────────────────────────

export async function catatLog(q: Q, transaksiId: number | null, aksi: string, userId: number, catatan?: string | null) {
  await q.insert(keuLog).values({ transaksiId, aksi, userId, catatan: catatan ?? null });
}

// ─── Saldo ───────────────────────────────────────────────────────────────────

// Saldo semua akun. mode "awal" = posisi di awal hari `tanggal`, "akhir" = posisi di akhir hari `tanggal`.
// Saldo awal akun hanya dihitung kalau akun sudah dibuka pada tanggal tsb.
export async function saldoAkun(q: Q, tanggal: string, mode: "awal" | "akhir"): Promise<Map<number, number>> {
  const op = sql.raw(mode === "awal" ? "<" : "<=");
  const data = await rows<{ id: number; saldo: string }>(
    q,
    sql`
      select a.id,
        (case when a.tanggal_saldo_awal <= ${tanggal} then a.saldo_awal else 0 end)
        + coalesce((
            select sum(m.masuk - m.keluar) from keu_mutasi m
            where m.akun_id = a.id and m.tanggal ${op} ${tanggal}
          ), 0) as saldo
      from keu_akun a`
  );
  return new Map(data.map((r) => [r.id, num(r.saldo)]));
}

// Posisi saldo terkini (semua transaksi posted, termasuk yang bertanggal ke depan)
export const saldoTerkini = (q: Q) => saldoAkun(q, "9999-12-31", "akhir");

// ─── Pengaturan ──────────────────────────────────────────────────────────────

export const PENGATURAN_KEYS = [
  "ba_auto_posting",
  "ba_akun_id",
  // Kantong + kotak persembahan dibukukan per jam ibadah (RAB 1.3.50.xx Subuh/Pagi/Sore)
  "ba_kategori_persembahan_subuh",
  "ba_kategori_persembahan_pagi",
  "ba_kategori_persembahan_sore",
  "ba_kategori_persembahan_lainnya",
  "ba_kategori_pembangunan",
  "ba_kategori_pemasukan_default",
  "ba_kategori_pengeluaran_default",
  "izinkan_saldo_minus",
] as const;
export type PengaturanKey = (typeof PENGATURAN_KEYS)[number];

export async function getPengaturan(q: Q): Promise<Record<PengaturanKey, string | null>> {
  const data = await q.select().from(keuPengaturan);
  const map = new Map(data.map((r) => [r.key, r.value]));
  return Object.fromEntries(PENGATURAN_KEYS.map((k) => [k, map.get(k) ?? null])) as Record<PengaturanKey, string | null>;
}

const toId = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);

// Jam ibadah dari teks jenis ibadah berita acara ("Ibadah Minggu Pagi", "Ibadah Minggu Sore", bebas)
export type SesiIbadah = "subuh" | "pagi" | "sore" | "lainnya";
export function sesiIbadah(jenisIbadah: string): SesiIbadah {
  const s = jenisIbadah.toLowerCase();
  if (s.includes("subuh")) return "subuh";
  if (s.includes("pagi")) return "pagi";
  if (s.includes("sore")) return "sore";
  return "lainnya";
}

// ─── Validasi akun & kategori ────────────────────────────────────────────────

export async function ambilAkun(q: Q, id: number, label = "Akun") {
  const [akun] = await q.select().from(keuAkun).where(eq(keuAkun.id, id)).limit(1);
  if (!akun) throw new KeuError(`${label} tidak ditemukan`);
  if (!akun.isActive) throw new KeuError(`${label} "${akun.nama}" sudah nonaktif`);
  return akun;
}

export function pastikanSetelahSaldoAwal(akun: { nama: string; tanggalSaldoAwal: string }, tanggal: string) {
  if (tanggal < akun.tanggalSaldoAwal) {
    throw new KeuError(
      `Tanggal transaksi sebelum tanggal saldo awal akun "${akun.nama}" (${formatTanggal(akun.tanggalSaldoAwal)})`
    );
  }
}

// Kategori harus ada, aktif, bukan grup, dan jenisnya cocok dengan transaksi
export async function validasiKategori(q: Q, ids: number[], jenis: "pemasukan" | "pengeluaran") {
  const unik = [...new Set(ids)];
  if (!unik.length) return new Map<number, typeof keuKategori.$inferSelect>();
  const data = await q.select().from(keuKategori).where(inArray(keuKategori.id, unik));
  const byId = new Map(data.map((k) => [k.id, k]));
  for (const id of unik) {
    const k = byId.get(id);
    if (!k) throw new KeuError("Kategori tidak ditemukan");
    if (k.isGroup) throw new KeuError(`"${k.nama}" adalah grup, pilih pos di bawahnya`);
    if (!k.isActive) throw new KeuError(`Kategori "${k.nama}" sudah nonaktif`);
    if (k.jenis !== jenis) throw new KeuError(`Kategori "${k.nama}" bukan kategori ${jenis}`);
  }
  return byId;
}

// Cegah saldo minus saat posting pengeluaran / transfer (kecuali diizinkan di pengaturan)
export async function pastikanSaldoCukup(q: Q, akunId: number, tanggal: string, jumlah: number) {
  const pengaturan = await getPengaturan(q);
  if (pengaturan.izinkan_saldo_minus === "true") return;
  const [pada, kini] = await Promise.all([saldoAkun(q, tanggal, "akhir"), saldoTerkini(q)]);
  const saldo = Math.min(pada.get(akunId) ?? 0, kini.get(akunId) ?? 0);
  if (saldo - jumlah < 0) {
    const [akun] = await q.select({ nama: keuAkun.nama }).from(keuAkun).where(eq(keuAkun.id, akunId));
    throw new KeuError(
      `Saldo "${akun?.nama ?? "akun"}" tidak cukup (tersedia Rp ${saldo.toLocaleString("id-ID")}). ` +
        `Aktifkan "Izinkan saldo minus" di Pengaturan kalau memang perlu.`
    );
  }
}

// ─── Integrasi Berita Acara Keuangan ─────────────────────────────────────────

// Apakah berita acara sudah punya voucher yang masih berlaku (bukan batal)
export async function sudahDibukukan(q: Q, beritaAcaraId: number) {
  const [row] = await q
    .select({ id: keuTransaksi.id })
    .from(keuTransaksi)
    .where(and(eq(keuTransaksi.beritaAcaraId, beritaAcaraId), ne(keuTransaksi.status, "batal")))
    .limit(1);
  return !!row;
}

// Bukukan berita acara yang sudah Posted menjadi voucher BKM (pemasukan) + BKK (pengeluaran) berstatus posted.
// Panggil di dalam transaksi DB.
export async function bukukanBeritaAcara(q: Q, beritaAcaraId: number, userId: number): Promise<string[]> {
  const [ba] = await q.select().from(beritaAcaraKeuangan).where(eq(beritaAcaraKeuangan.id, beritaAcaraId)).limit(1);
  if (!ba) throw new KeuError("Berita acara tidak ditemukan");
  if (ba.status !== "posted") throw new KeuError("Hanya berita acara berstatus Posted yang bisa dibukukan");
  if (await sudahDibukukan(q, beritaAcaraId)) throw new KeuError("Berita acara ini sudah dibukukan");

  const set = await getPengaturan(q);
  const akunId = toId(set.ba_akun_id);
  if (!akunId) throw new KeuError("Akun kas untuk berita acara belum diatur di Pengaturan Keuangan");
  const akun = await ambilAkun(q, akunId, "Akun kas berita acara");
  pastikanSetelahSaldoAwal(akun, ba.tanggalIbadah);
  await pastikanPeriodeTerbuka(q, ba.tanggalIbadah);

  const defaultMasuk = toId(set.ba_kategori_pemasukan_default);
  const defaultKeluar = toId(set.ba_kategori_pengeluaran_default);

  const [lainRows, keluarRows] = await Promise.all([
    q
      .select({ jumlah: beritaAcaraPemasukanLain.jumlah, keterangan: beritaAcaraPemasukanLain.keterangan, nama: masterPemasukanLain.name, kategoriId: masterPemasukanLain.keuKategoriId })
      .from(beritaAcaraPemasukanLain)
      .innerJoin(masterPemasukanLain, eq(beritaAcaraPemasukanLain.masterId, masterPemasukanLain.id))
      .where(eq(beritaAcaraPemasukanLain.beritaAcaraId, beritaAcaraId))
      .orderBy(beritaAcaraPemasukanLain.urutan),
    q
      .select({
        jumlah: beritaAcaraPengeluaran.jumlah,
        nama: beritaAcaraPengeluaran.nama,
        nomor: beritaAcaraPengeluaran.nomor,
        status: beritaAcaraPengeluaran.status,
        master: masterPengeluaran.name,
        isMultiple: masterPengeluaran.isMultiple,
        kategoriId: masterPengeluaran.keuKategoriId,
        kategoriSoreId: masterPengeluaran.keuKategoriSoreId,
      })
      .from(beritaAcaraPengeluaran)
      .innerJoin(masterPengeluaran, eq(beritaAcaraPengeluaran.masterId, masterPengeluaran.id))
      .where(eq(beritaAcaraPengeluaran.beritaAcaraId, beritaAcaraId))
      .orderBy(beritaAcaraPengeluaran.urutan),
  ]);

  type Line = { kategoriId: number | null; uraian: string; jumlah: number };
  const sesi = sesiIbadah(ba.jenisIbadah);
  const kategoriPersembahan = toId(set[`ba_kategori_persembahan_${sesi}`]);
  const masuk: Line[] = [
    { kategoriId: kategoriPersembahan, uraian: "Kantong/Sompoi Persembahan", jumlah: ba.kantongPersembahan },
    { kategoriId: kategoriPersembahan, uraian: "Kotak Persembahan", jumlah: ba.kotakPersembahan },
    { kategoriId: toId(set.ba_kategori_pembangunan), uraian: "Kotak Pembangunan", jumlah: ba.kotakPembangunan },
    ...lainRows.map((p) => ({ kategoriId: p.kategoriId, uraian: p.keterangan ? `${p.nama} — ${p.keterangan}` : p.nama, jumlah: p.jumlah })),
  ];
  const keluar: Line[] = keluarRows
    .filter((p) => p.status !== "dikembalikan")
    .map((p) => ({
      kategoriId: sesi === "sore" && p.kategoriSoreId ? p.kategoriSoreId : p.kategoriId,
      uraian: `${p.isMultiple ? `${p.master} ${p.nomor}` : p.master}${p.nama ? ` — ${p.nama}` : ""}`,
      jumlah: p.jumlah,
    }));

  // Kategori yang tidak valid (grup / nonaktif / beda jenis / kosong) jatuh ke kategori default
  async function resolve(lines: Line[], jenis: "pemasukan" | "pengeluaran", fallback: number | null) {
    const isi = lines.filter((l) => l.jumlah > 0);
    if (!isi.length) return [];
    const ids = [...new Set(isi.map((l) => l.kategoriId).filter((v): v is number => v != null))];
    const valid = ids.length
      ? await q.select({ id: keuKategori.id }).from(keuKategori)
          .where(and(inArray(keuKategori.id, ids), eq(keuKategori.jenis, jenis), eq(keuKategori.isGroup, false), eq(keuKategori.isActive, true)))
      : [];
    const validIds = new Set(valid.map((k) => k.id));
    const hasil = isi.map((l) => ({ ...l, kategoriId: l.kategoriId != null && validIds.has(l.kategoriId) ? l.kategoriId : fallback }));
    if (hasil.some((l) => l.kategoriId == null)) {
      throw new KeuError(`Kategori default ${jenis} untuk berita acara belum diatur di Pengaturan Keuangan`);
    }
    await validasiKategori(q, hasil.map((l) => l.kategoriId!), jenis);
    return hasil as { kategoriId: number; uraian: string; jumlah: number }[];
  }

  const linesMasuk = await resolve(masuk, "pemasukan", defaultMasuk);
  const linesKeluar = await resolve(keluar, "pengeluaran", defaultKeluar);
  if (!linesMasuk.length && !linesKeluar.length) throw new KeuError("Berita acara tidak memiliki nominal untuk dibukukan");

  const now = new Date();
  const nomorList: string[] = [];
  const buat = async (jenis: "pemasukan" | "pengeluaran", lines: { kategoriId: number; uraian: string; jumlah: number }[]) => {
    if (!lines.length) return;
    const nomor = await nomorBaru(q, jenis, ba.tanggalIbadah);
    const [trx] = await q
      .insert(keuTransaksi)
      .values({
        nomor,
        jenis,
        tanggal: ba.tanggalIbadah,
        akunId,
        total: lines.reduce((s, l) => s + l.jumlah, 0),
        pihak: jenis === "pemasukan" ? "Jemaat" : "Petugas Ibadah",
        keterangan: `${jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"} ${ba.jenisIbadah}, ${formatTanggal(ba.tanggalIbadah)}`,
        referensi: `BA-KEU #${ba.id}`,
        status: "posted",
        sumber: "berita_acara",
        beritaAcaraId: ba.id,
        postedAt: now,
        postedBy: userId,
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: keuTransaksi.id });
    await q.insert(keuTransaksiRincian).values(lines.map((l, i) => ({ transaksiId: trx.id, ...l, urutan: i })));
    await catatLog(q, trx.id, "posting", userId, `Dibukukan otomatis dari Berita Acara Keuangan #${ba.id}`);
    nomorList.push(nomor);
  };

  await buat("pemasukan", linesMasuk);
  await buat("pengeluaran", linesKeluar);
  return nomorList;
}
