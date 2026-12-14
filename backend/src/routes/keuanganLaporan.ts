// Laporan keuangan. Di-mount di bawah /api/keuangan/laporan (auth & error handler dari router induk).
import { Hono } from "hono";
import type { Context } from "hono";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { keuAkun, keuKategori, keuTransaksi } from "../db/schema.js";
import { requirePermission } from "../middleware/auth.js";
import { KeuError, NAMA_BULAN, num, rows, saldoAkun, saldoTerkini, todayISO, type Q } from "../lib/keuangan.js";

const router = new Hono();
const canView = requirePermission("keuangan.view");
const q = db as unknown as Q;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Default: bulan berjalan
function rentang(c: Context) {
  const today = todayISO();
  const [y, m] = today.split("-").map(Number);
  const dari = c.req.query("dari") ?? `${today.slice(0, 7)}-01`;
  const sampai = c.req.query("sampai") ?? new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  if (!ISO.test(dari) || !ISO.test(sampai)) throw new KeuError("Format tanggal harus YYYY-MM-DD");
  if (dari > sampai) throw new KeuError("Tanggal awal harus sebelum tanggal akhir");
  return { dari, sampai };
}

const tahunQuery = (c: Context) => {
  const t = parseInt(c.req.query("tahun") ?? "");
  return t >= 2000 && t <= 2100 ? t : new Date().getFullYear();
};

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

// ─── Ringkasan untuk dashboard ───────────────────────────────────────────────

router.get("/ringkasan", canView, async (c) => {
  const tahun = tahunQuery(c);
  const today = todayISO();
  const awalTahun = `${tahun}-01-01`;
  const akhirTahun = `${tahun}-12-31`;
  const bulanIniAwal = `${today.slice(0, 7)}-01`;

  const [akun, saldo, saldoAwalTahun, tren, akunBaru, bulanIni, topKeluar, komposisiMasuk, status, baBelum, anggaran, terakhir] =
    await Promise.all([
      db.select().from(keuAkun).orderBy(asc(keuAkun.displayOrder), asc(keuAkun.kode)),
      saldoTerkini(q),
      saldoAkun(q, awalTahun, "awal"),
      rows<{ bulan: number; masuk: string; keluar: string; net: string }>(
        q,
        sql`select extract(month from tanggal)::int as bulan,
              coalesce(sum(masuk) filter (where jenis <> 'transfer'), 0) as masuk,
              coalesce(sum(keluar) filter (where jenis <> 'transfer'), 0) as keluar,
              coalesce(sum(masuk - keluar), 0) as net
            from keu_mutasi where tanggal between ${awalTahun} and ${akhirTahun} group by 1`
      ),
      rows<{ bulan: number; saldo: string }>(
        q,
        sql`select extract(month from tanggal_saldo_awal)::int as bulan, sum(saldo_awal) as saldo
            from keu_akun where tanggal_saldo_awal > ${awalTahun} and tanggal_saldo_awal <= ${akhirTahun} group by 1`
      ),
      rows<{ masuk: string; keluar: string; n: string }>(
        q,
        sql`select coalesce(sum(total) filter (where jenis = 'pemasukan'), 0) as masuk,
              coalesce(sum(total) filter (where jenis = 'pengeluaran'), 0) as keluar,
              count(*) as n
            from keu_transaksi where status = 'posted' and tanggal between ${bulanIniAwal} and ${today}`
      ),
      rows<{ id: number; kode: string; nama: string; total: string }>(
        q,
        sql`select k.id, k.kode, k.nama, sum(r.jumlah) as total
            from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id join keu_kategori k on k.id = r.kategori_id
            where t.status = 'posted' and t.jenis = 'pengeluaran' and t.tanggal between ${awalTahun} and ${akhirTahun}
            group by k.id order by total desc limit 6`
      ),
      rows<{ id: number | null; kode: string | null; nama: string | null; total: string }>(
        q,
        // Dikelompokkan per grup induk langsung (mis. "Persembahan Ibadah Minggu"),
        // kecuali induknya bidang tingkat teratas: pos tersebut tampil sendiri (mis. "Persepuluhan")
        sql`select coalesce(p.id, k.id) as id, coalesce(p.kode, k.kode) as kode, coalesce(p.nama, k.nama) as nama, sum(r.jumlah) as total
            from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id
            join keu_kategori k on k.id = r.kategori_id
            left join keu_kategori p on p.id = k.parent_id and p.parent_id is not null
            where t.status = 'posted' and t.jenis = 'pemasukan' and t.tanggal between ${awalTahun} and ${akhirTahun}
            group by 1, 2, 3 order by total desc`
      ),
      rows<{ status: string; n: string }>(q, sql`select status, count(*) as n from keu_transaksi where status in ('draft', 'diajukan', 'ditolak') group by status`),
      rows<{ n: string }>(
        q,
        sql`select count(*) as n from berita_acara_keuangan b where b.status = 'posted'
            and not exists (select 1 from keu_transaksi t where t.berita_acara_id = b.id and t.status <> 'batal')`
      ),
      rows<{ jenis: string; anggaran: string; realisasi: string }>(
        q,
        sql`select k.jenis,
              coalesce((select sum(a.jumlah) from keu_anggaran a join keu_kategori k2 on k2.id = a.kategori_id
                        where a.tahun = ${tahun} and k2.jenis = k.jenis), 0) as anggaran,
              coalesce((select sum(r.jumlah) from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id
                        join keu_kategori k3 on k3.id = r.kategori_id
                        where t.status = 'posted' and k3.jenis = k.jenis and t.tanggal between ${awalTahun} and ${akhirTahun}), 0) as realisasi
            from (values ('pemasukan'), ('pengeluaran')) as k(jenis)`
      ),
      db
        .select({
          id: keuTransaksi.id,
          nomor: keuTransaksi.nomor,
          jenis: keuTransaksi.jenis,
          tanggal: keuTransaksi.tanggal,
          total: keuTransaksi.total,
          keterangan: keuTransaksi.keterangan,
          akunNama: keuAkun.nama,
        })
        .from(keuTransaksi)
        .innerJoin(keuAkun, eq(keuTransaksi.akunId, keuAkun.id))
        .where(eq(keuTransaksi.status, "posted"))
        .orderBy(desc(keuTransaksi.postedAt), desc(keuTransaksi.id))
        .limit(8),
    ]);

  // Saldo total di akhir tiap bulan = saldo awal tahun + mutasi kumulatif + saldo awal akun yang baru dibuka
  const trenMap = new Map(tren.map((t) => [t.bulan, t]));
  const baruMap = new Map(akunBaru.map((a) => [a.bulan, num(a.saldo)]));
  let berjalan = sum([...saldoAwalTahun.values()]);
  const bulanan = NAMA_BULAN.map((nama, i) => {
    const t = trenMap.get(i + 1);
    berjalan += num(t?.net) + (baruMap.get(i + 1) ?? 0);
    return { bulan: i + 1, nama, masuk: num(t?.masuk), keluar: num(t?.keluar), saldo: berjalan };
  });

  const akunAktif = akun
    .map((a) => ({ id: a.id, kode: a.kode, nama: a.nama, tipe: a.tipe, isActive: a.isActive, saldo: saldo.get(a.id) ?? 0 }))
    .filter((a) => a.isActive || a.saldo !== 0);
  const statusMap = Object.fromEntries(status.map((s) => [s.status, num(s.n)]));

  return c.json({
    tahun,
    akun: akunAktif,
    totalSaldo: sum(akunAktif.map((a) => a.saldo)),
    bulanIni: { masuk: num(bulanIni[0]?.masuk), keluar: num(bulanIni[0]?.keluar), transaksi: num(bulanIni[0]?.n) },
    tahunIni: { masuk: sum(bulanan.map((b) => b.masuk)), keluar: sum(bulanan.map((b) => b.keluar)) },
    bulanan,
    topPengeluaran: topKeluar.map((k) => ({ ...k, total: num(k.total) })),
    komposisiPemasukan: komposisiMasuk.map((k) => ({ ...k, total: num(k.total) })),
    perluTindakan: { draft: statusMap.draft ?? 0, diajukan: statusMap.diajukan ?? 0, ditolak: statusMap.ditolak ?? 0 },
    beritaAcaraBelumDibukukan: num(baBelum[0]?.n),
    anggaran: Object.fromEntries(anggaran.map((a) => [a.jenis, { anggaran: num(a.anggaran), realisasi: num(a.realisasi) }])),
    transaksiTerakhir: terakhir,
  });
});

// ─── Buku kas (mutasi + saldo berjalan) ──────────────────────────────────────

type BarisBukuKas = {
  transaksiId: number | null;
  tanggal: string;
  nomor: string | null;
  jenis: string;
  keterangan: string;
  pihak: string | null;
  referensi: string | null;
  kategori: string | null;
  lawanAkun: string | null;
  masuk: number;
  keluar: number;
  saldo: number;
};

router.get("/buku-kas", canView, async (c) => {
  const { dari, sampai } = rentang(c);
  const akunParam = c.req.query("akunId");
  const akunId = akunParam && /^\d+$/.test(akunParam) ? Number(akunParam) : null;

  const daftarAkun = await db.select().from(keuAkun).orderBy(asc(keuAkun.kode));
  const akun = akunId ? daftarAkun.find((a) => a.id === akunId) : null;
  if (akunId && !akun) throw new KeuError("Akun tidak ditemukan");

  const saldoAwalMap = await saldoAkun(q, dari, "awal");
  const saldoAwal = akun ? saldoAwalMap.get(akun.id) ?? 0 : sum([...saldoAwalMap.values()]);

  // Gabungan semua akun: transfer antar akun sendiri tidak ditampilkan (netral)
  const filterAkun = akunId ? sql`m.akun_id = ${akunId}` : sql`m.jenis <> 'transfer'`;
  const data = await rows<{
    transaksi_id: number; tanggal: string; nomor: string | null; jenis: string; keterangan: string; pihak: string | null;
    referensi: string | null; kategori: string | null; lawan_akun: string | null; akun_nama: string; masuk: string; keluar: string;
  }>(
    q,
    sql`select m.transaksi_id, m.tanggal, t.nomor, t.jenis, t.keterangan, t.pihak, t.referensi,
          (select string_agg(distinct k.nama, ', ') from keu_transaksi_rincian r join keu_kategori k on k.id = r.kategori_id
           where r.transaksi_id = t.id) as kategori,
          case when t.jenis = 'transfer' then
            (select a.nama from keu_akun a where a.id = case when m.akun_id = t.akun_id then t.akun_tujuan_id else t.akun_id end)
          end as lawan_akun,
          (select a.nama from keu_akun a where a.id = m.akun_id) as akun_nama,
          m.masuk, m.keluar
        from keu_mutasi m join keu_transaksi t on t.id = m.transaksi_id
        where ${filterAkun} and m.tanggal between ${dari} and ${sampai}
        order by m.tanggal, t.posted_at, t.id`
  );

  // Akun yang dibuka di tengah periode: saldo awalnya muncul sebagai baris tersendiri
  const akunBaru = (akun ? [akun] : daftarAkun).filter((a) => a.tanggalSaldoAwal > dari && a.tanggalSaldoAwal <= sampai && a.saldoAwal !== 0);
  const semua: Omit<BarisBukuKas, "saldo">[] = [
    ...akunBaru.map((a) => ({
      transaksiId: null, tanggal: a.tanggalSaldoAwal, nomor: null, jenis: "saldo_awal",
      keterangan: `Saldo awal ${a.nama}`, pihak: null, referensi: null, kategori: null, lawanAkun: null,
      masuk: Math.max(a.saldoAwal, 0), keluar: Math.max(-a.saldoAwal, 0),
    })),
    ...data.map((r) => ({
      transaksiId: r.transaksi_id, tanggal: r.tanggal, nomor: r.nomor, jenis: r.jenis, keterangan: r.keterangan, pihak: r.pihak,
      referensi: r.referensi, kategori: r.kategori, lawanAkun: r.lawan_akun ?? (akun ? null : r.akun_nama),
      masuk: num(r.masuk), keluar: num(r.keluar),
    })),
  ].sort((a, b) => (a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0));

  let saldo = saldoAwal;
  const baris: BarisBukuKas[] = semua.map((r) => {
    saldo += r.masuk - r.keluar;
    return { ...r, saldo };
  });

  return c.json({
    dari,
    sampai,
    akun: akun ? { id: akun.id, kode: akun.kode, nama: akun.nama, tipe: akun.tipe, nomorRekening: akun.nomorRekening, namaBank: akun.namaBank } : null,
    saldoAwal,
    totalMasuk: sum(baris.map((b) => b.masuk)),
    totalKeluar: sum(baris.map((b) => b.keluar)),
    saldoAkhir: saldo,
    baris,
  });
});

// ─── Laporan Arus Kas ────────────────────────────────────────────────────────

const AKTIVITAS = [
  { key: "operasional", label: "Arus Kas dari Aktivitas Operasional" },
  { key: "investasi", label: "Arus Kas dari Aktivitas Investasi" },
  { key: "pendanaan", label: "Arus Kas dari Aktivitas Pendanaan" },
] as const;

router.get("/arus-kas", canView, async (c) => {
  const { dari, sampai } = rentang(c);

  const [saldoAwalMap, saldoAkhirMap, daftarAkun, lines, mutasiAkun] = await Promise.all([
    saldoAkun(q, dari, "awal"),
    saldoAkun(q, sampai, "akhir"),
    db.select().from(keuAkun).orderBy(asc(keuAkun.kode)),
    rows<{ id: number; kode: string; nama: string; jenis: string; aktivitas: string; parent_kode: string | null; parent_nama: string | null; total: string }>(
      q,
      sql`select k.id, k.kode, k.nama, k.jenis, k.aktivitas, p.kode as parent_kode, p.nama as parent_nama, sum(r.jumlah) as total
          from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id
          join keu_kategori k on k.id = r.kategori_id left join keu_kategori p on p.id = k.parent_id
          where t.status = 'posted' and t.tanggal between ${dari} and ${sampai}
          group by k.id, p.id order by k.kode`
    ),
    rows<{ akun_id: number; masuk: string; keluar: string; trf_masuk: string; trf_keluar: string }>(
      q,
      sql`select akun_id,
            coalesce(sum(masuk) filter (where jenis <> 'transfer'), 0) as masuk,
            coalesce(sum(keluar) filter (where jenis <> 'transfer'), 0) as keluar,
            coalesce(sum(masuk) filter (where jenis = 'transfer'), 0) as trf_masuk,
            coalesce(sum(keluar) filter (where jenis = 'transfer'), 0) as trf_keluar
          from keu_mutasi where tanggal between ${dari} and ${sampai} group by akun_id`
    ),
  ]);

  const toLine = (l: (typeof lines)[number]) => ({
    id: l.id, kode: l.kode, nama: l.nama, grupKode: l.parent_kode, grupNama: l.parent_nama, total: num(l.total),
  });
  const aktivitas = AKTIVITAS.map((a) => {
    const masuk = lines.filter((l) => l.aktivitas === a.key && l.jenis === "pemasukan").map(toLine);
    const keluar = lines.filter((l) => l.aktivitas === a.key && l.jenis === "pengeluaran").map(toLine);
    const totalMasuk = sum(masuk.map((l) => l.total));
    const totalKeluar = sum(keluar.map((l) => l.total));
    return { key: a.key, label: a.label, pemasukan: masuk, pengeluaran: keluar, totalMasuk, totalKeluar, net: totalMasuk - totalKeluar };
  });

  const mutasiMap = new Map(mutasiAkun.map((m) => [m.akun_id, m]));
  const perAkun = daftarAkun
    .map((a) => {
      const m = mutasiMap.get(a.id);
      const dibukaDalamPeriode = a.tanggalSaldoAwal > dari && a.tanggalSaldoAwal <= sampai;
      return {
        id: a.id, kode: a.kode, nama: a.nama,
        saldoAwal: saldoAwalMap.get(a.id) ?? 0,
        saldoAwalAkunBaru: dibukaDalamPeriode ? a.saldoAwal : 0,
        masuk: num(m?.masuk), keluar: num(m?.keluar), transferMasuk: num(m?.trf_masuk), transferKeluar: num(m?.trf_keluar),
        saldoAkhir: saldoAkhirMap.get(a.id) ?? 0,
      };
    })
    .filter((a) => a.saldoAwal || a.saldoAkhir || a.masuk || a.keluar || a.transferMasuk || a.transferKeluar);

  const saldoAwal = sum(perAkun.map((a) => a.saldoAwal));
  const saldoAwalAkunBaru = sum(perAkun.map((a) => a.saldoAwalAkunBaru));
  const kenaikanBersih = sum(aktivitas.map((a) => a.net));
  const saldoAkhir = sum(perAkun.map((a) => a.saldoAkhir));

  return c.json({
    dari,
    sampai,
    saldoAwal,
    saldoAwalAkunBaru,
    aktivitas,
    totalMasuk: sum(aktivitas.map((a) => a.totalMasuk)),
    totalKeluar: sum(aktivitas.map((a) => a.totalKeluar)),
    kenaikanBersih,
    saldoAkhir,
    // Harus 0; selain 0 berarti ada data tidak konsisten
    selisihRekonsiliasi: saldoAkhir - (saldoAwal + saldoAwalAkunBaru + kenaikanBersih),
    perAkun,
  });
});

// ─── Rekap bulanan per kategori ──────────────────────────────────────────────

router.get("/rekap-bulanan", canView, async (c) => {
  const tahun = tahunQuery(c);
  const jenis = c.req.query("jenis") === "pengeluaran" ? "pengeluaran" : "pemasukan";

  const [kategori, data] = await Promise.all([
    db.select().from(keuKategori).where(eq(keuKategori.jenis, jenis)).orderBy(asc(keuKategori.kode)),
    rows<{ kategori_id: number; bulan: number; total: string }>(
      q,
      sql`select r.kategori_id, extract(month from t.tanggal)::int as bulan, sum(r.jumlah) as total
          from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id
          where t.status = 'posted' and t.jenis = ${jenis} and extract(year from t.tanggal) = ${tahun}
          group by 1, 2`
    ),
  ]);

  const nilai = new Map<number, number[]>();
  for (const d of data) {
    const arr = nilai.get(d.kategori_id) ?? Array(12).fill(0);
    arr[d.bulan - 1] = num(d.total);
    nilai.set(d.kategori_id, arr);
  }

  const items = kategori
    .filter((k) => !k.isGroup && (k.isActive || nilai.has(k.id)))
    .map((k) => {
      const bulan = nilai.get(k.id) ?? Array(12).fill(0);
      return { id: k.id, kode: k.kode, nama: k.nama, parentId: k.parentId, bulan, total: sum(bulan) };
    });
  const grup = kategori.filter((k) => k.isGroup).map((g) => ({ id: g.id, kode: g.kode, nama: g.nama, parentId: g.parentId }));
  const totalBulan = Array.from({ length: 12 }, (_, i) => sum(items.map((it) => it.bulan[i])));

  return c.json({ tahun, jenis, grup, items, totalBulan, total: sum(totalBulan) });
});

// ─── Realisasi anggaran ──────────────────────────────────────────────────────

router.get("/anggaran", canView, async (c) => {
  const tahun = tahunQuery(c);
  const sampaiBulan = Math.min(12, Math.max(1, parseInt(c.req.query("sampaiBulan") ?? "12") || 12));
  const sampai = new Date(Date.UTC(tahun, sampaiBulan, 0)).toISOString().slice(0, 10);

  const [kategori, anggaran, realisasi] = await Promise.all([
    db.select().from(keuKategori).orderBy(asc(keuKategori.kode)),
    rows<{ kategori_id: number; jumlah: string; keterangan: string | null }>(
      q,
      sql`select kategori_id, jumlah, keterangan from keu_anggaran where tahun = ${tahun}`
    ),
    rows<{ kategori_id: number; total: string }>(
      q,
      sql`select r.kategori_id, sum(r.jumlah) as total
          from keu_transaksi_rincian r join keu_transaksi t on t.id = r.transaksi_id
          where t.status = 'posted' and t.tanggal between ${`${tahun}-01-01`} and ${sampai}
          group by 1`
    ),
  ]);

  const angMap = new Map(anggaran.map((a) => [a.kategori_id, a]));
  const realMap = new Map(realisasi.map((r) => [r.kategori_id, num(r.total)]));
  // Anggaran pro-rata sampai bulan terpilih, untuk membandingkan realisasi berjalan
  const proRata = sampaiBulan / 12;

  const items = kategori
    .filter((k) => !k.isGroup && (angMap.has(k.id) || realMap.has(k.id)))
    .map((k) => {
      const ang = num(angMap.get(k.id)?.jumlah);
      const real = realMap.get(k.id) ?? 0;
      return {
        id: k.id, kode: k.kode, nama: k.nama, jenis: k.jenis, parentId: k.parentId,
        anggaran: ang,
        anggaranBerjalan: Math.round(ang * proRata),
        realisasi: real,
        selisih: ang - real,
        persen: ang > 0 ? Math.round((real / ang) * 1000) / 10 : null,
        keterangan: angMap.get(k.id)?.keterangan ?? null,
      };
    });
  const grup = kategori.filter((k) => k.isGroup).map((g) => ({ id: g.id, kode: g.kode, nama: g.nama, jenis: g.jenis, parentId: g.parentId }));
  const total = (jenis: string) => {
    const xs = items.filter((i) => i.jenis === jenis);
    const ang = sum(xs.map((i) => i.anggaran));
    const real = sum(xs.map((i) => i.realisasi));
    return { anggaran: ang, anggaranBerjalan: Math.round(ang * proRata), realisasi: real, selisih: ang - real, persen: ang > 0 ? Math.round((real / ang) * 1000) / 10 : null };
  };

  return c.json({ tahun, sampaiBulan, grup, items, total: { pemasukan: total("pemasukan"), pengeluaran: total("pengeluaran") } });
});

export default router;
