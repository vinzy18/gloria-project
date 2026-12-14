import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Printer } from "lucide-react";
import { keuanganApi, type KeuArusKas, type KeuRealisasiAnggaran, type KeuRekapBulanan } from "../../../lib/api";
import { formatDate, formatRupiah } from "../../../lib/format";
import { BULAN_SINGKAT, NAMA_BULAN, barisPohon, downloadCsv, formatAngka, indentStyle, labelRentang, type Rentang } from "../../../lib/keuangan";
import { Card, Empty, KeuShell, Loading, Money, PageHeader, PrintHeader, RentangPicker, Tabs } from "../../../components/keuangan/ui";
import { Meter } from "../../../components/keuangan/charts";

type Tab = "arus-kas" | "rekap-bulanan" | "anggaran";
const TABS: { key: Tab; label: string }[] = [
  { key: "arus-kas", label: "Laporan Arus Kas" },
  { key: "rekap-bulanan", label: "Rekap Bulanan" },
  { key: "anggaran", label: "Realisasi Anggaran" },
];

const tahunIni = new Date().getFullYear();
const TAHUN_OPSI = Array.from({ length: 6 }, (_, i) => tahunIni + 1 - i);

export default function KeuanganLaporan() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "arus-kas") as Tab;
  const setTab = (t: Tab) => {
    const next = new URLSearchParams(params);
    next.set("tab", t);
    setParams(next, { replace: true });
  };

  return (
    <KeuShell>
      <PageHeader title="Laporan Keuangan" subtitle="Seluruh laporan hanya menghitung transaksi berstatus Posted" />
      <div className="print:hidden">
        <Tabs value={tab} onChange={setTab} items={TABS} />
      </div>
      {tab === "arus-kas" && <ArusKas />}
      {tab === "rekap-bulanan" && <RekapBulanan />}
      {tab === "anggaran" && <RealisasiAnggaran />}
    </KeuShell>
  );
}

function Toolbar({ children, onCsv, disabled }: { children: React.ReactNode; onCsv: () => void; disabled: boolean }) {
  return (
    <div className="bg-white rounded-xl shadow-sm p-4 flex flex-wrap items-center gap-3 print:hidden">
      <div className="flex flex-wrap items-center gap-3 flex-1">{children}</div>
      <button onClick={onCsv} disabled={disabled} className="btn-outline py-1.5 px-4 flex items-center gap-2"><Download className="w-4 h-4" /> CSV</button>
      <button onClick={() => window.print()} disabled={disabled} className="btn-outline py-1.5 px-4 flex items-center gap-2"><Printer className="w-4 h-4" /> Cetak</button>
    </div>
  );
}

const TahunSelect = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
  <select className="input-field w-auto" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Tahun">
    {TAHUN_OPSI.map((t) => <option key={t} value={t}>{t}</option>)}
  </select>
);

const Dicetak = () => <p className="hidden print:block text-xs text-gray-500 mt-4">Dicetak {formatDate(new Date().toISOString(), true)}</p>;

// ─── Arus kas ────────────────────────────────────────────────────────────────

function ArusKas() {
  const [rentang, setRentang] = useState<Rentang>(() => {
    const y = new Date().getFullYear();
    return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
  });
  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "arus-kas", rentang.dari, rentang.sampai],
    queryFn: () => keuanganApi.arusKas(rentang.dari, rentang.sampai).then((r) => r.data),
  });

  const exportCsv = (d: KeuArusKas) => {
    const rows: (string | number)[][] = [["Saldo kas awal periode", "", d.saldoAwal]];
    if (d.saldoAwalAkunBaru) rows.push(["Saldo awal akun yang dibuka dalam periode", "", d.saldoAwalAkunBaru]);
    for (const a of d.aktivitas) {
      rows.push([`ARUS KAS DARI AKTIVITAS ${a.label.toUpperCase()}`, "", ""]);
      a.pemasukan.forEach((l) => rows.push([`  ${l.kode} ${l.nama}`, "Masuk", l.total]));
      a.pengeluaran.forEach((l) => rows.push([`  ${l.kode} ${l.nama}`, "Keluar", -l.total]));
      rows.push([`Arus kas bersih aktivitas ${a.label.toLowerCase()}`, "", a.net]);
    }
    rows.push(["Kenaikan (penurunan) kas bersih", "", d.kenaikanBersih], ["Saldo kas akhir periode", "", d.saldoAkhir]);
    downloadCsv(`arus-kas_${d.dari}_${d.sampai}.csv`, ["Uraian", "Arah", "Jumlah"], rows);
  };

  return (
    <>
      <Toolbar onCsv={() => data && exportCsv(data)} disabled={!data}>
        <RentangPicker value={rentang} onChange={setRentang} />
      </Toolbar>
      <PrintHeader title="Laporan Arus Kas" subtitle={`Periode ${labelRentang(rentang)}`} />

      {isLoading ? <Loading /> : isError || !data ? <Card><Empty text="Gagal memuat laporan" /></Card> : (
        <>
          {data.selisihRekonsiliasi !== 0 && (
            <div className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <p>Saldo akhir tidak cocok dengan perhitungan arus kas (selisih {formatRupiah(data.selisihRekonsiliasi)}). Periksa saldo awal akun yang diubah setelah ada transaksi.</p>
            </div>
          )}

          <Card title={`Laporan Arus Kas · ${labelRentang(rentang)}`} bodyClassName="p-0">
            <table className="w-full text-sm">
              <tbody>
                <LineRow label="Saldo kas awal periode" value={data.saldoAwal} bold />
                {data.saldoAwalAkunBaru !== 0 && <LineRow label="Saldo awal akun yang dibuka dalam periode" value={data.saldoAwalAkunBaru} />}
                {data.aktivitas.map((a) => (
                  <AktivitasBlock key={a.key} a={a} />
                ))}
                <LineRow label="Kenaikan (penurunan) kas bersih" value={data.kenaikanBersih} bold border colored />
                <tr className="bg-primary-50 font-bold text-primary-900">
                  <td className="px-4 sm:px-6 py-3">Saldo kas akhir periode</td>
                  <td className="px-4 sm:px-6 py-3 text-right tabular-nums">{formatRupiah(data.saldoAkhir)}</td>
                </tr>
              </tbody>
            </table>
          </Card>

          <Card title="Rincian per Akun" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    <th className="text-left px-4 py-2.5">Akun</th>
                    <th className="text-right px-3 py-2.5">Saldo awal</th>
                    <th className="text-right px-3 py-2.5">Masuk</th>
                    <th className="text-right px-3 py-2.5">Keluar</th>
                    <th className="text-right px-3 py-2.5">Transfer masuk</th>
                    <th className="text-right px-3 py-2.5">Transfer keluar</th>
                    <th className="text-right px-4 py-2.5">Saldo akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.perAkun.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2"><span className="text-gray-400 mr-1.5">{a.kode}</span>{a.nama}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatAngka(a.saldoAwal + a.saldoAwalAkunBaru)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatAngka(a.masuk)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatAngka(a.keluar)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-gray-500">{formatAngka(a.transferMasuk)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-gray-500">{formatAngka(a.transferKeluar)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums font-medium ${a.saldoAkhir < 0 ? "text-red-600" : ""}`}>{formatAngka(a.saldoAkhir)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gray-50 font-semibold border-t-2 border-gray-200">
                  <tr>
                    <td className="px-4 py-2.5">Total</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.saldoAwal + data.saldoAwalAkunBaru)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.totalMasuk)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.totalKeluar)}</td>
                    <td className="px-3 py-2.5" colSpan={2} />
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatAngka(data.saldoAkhir)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
          <Dicetak />
        </>
      )}
    </>
  );
}

function LineRow({ label, value, bold, border, colored, indent }: { label: string; value: number; bold?: boolean; border?: boolean; colored?: boolean; indent?: boolean }) {
  return (
    <tr className={`${bold ? "font-semibold" : ""} ${border ? "border-t-2 border-gray-200" : "border-t border-gray-100"}`}>
      <td className={`py-2 ${indent ? "pl-8 sm:pl-12 pr-4 text-gray-700" : "px-4 sm:px-6"}`}>{label}</td>
      <td className="px-4 sm:px-6 py-2 text-right"><Money value={value} colored={colored} /></td>
    </tr>
  );
}

function AktivitasBlock({ a }: { a: KeuArusKas["aktivitas"][number] }) {
  const kosong = !a.pemasukan.length && !a.pengeluaran.length;
  return (
    <>
      <tr className="border-t-2 border-gray-200 bg-gray-50">
        <td colSpan={2} className="px-4 sm:px-6 py-2 font-semibold text-primary-800 uppercase text-xs tracking-wide">Arus kas dari aktivitas {a.label.toLowerCase()}</td>
      </tr>
      {kosong && <tr><td colSpan={2} className="pl-8 sm:pl-12 py-2 text-gray-400">Tidak ada transaksi</td></tr>}
      {a.pemasukan.length > 0 && <tr><td colSpan={2} className="pl-6 sm:pl-8 pt-2 text-xs text-gray-500 font-medium">Penerimaan</td></tr>}
      {a.pemasukan.map((l) => <LineRow key={`m${l.id}`} label={`${l.kode} ${l.nama}`} value={l.total} indent />)}
      {a.pengeluaran.length > 0 && <tr><td colSpan={2} className="pl-6 sm:pl-8 pt-2 text-xs text-gray-500 font-medium">Pengeluaran</td></tr>}
      {a.pengeluaran.map((l) => <LineRow key={`k${l.id}`} label={`${l.kode} ${l.nama}`} value={-l.total} indent />)}
      {!kosong && <LineRow label={`Arus kas bersih aktivitas ${a.label.toLowerCase()}`} value={a.net} bold colored />}
    </>
  );
}

// ─── Rekap bulanan ───────────────────────────────────────────────────────────

const jumlahBulan = (xs: KeuRekapBulanan["items"]) => Array.from({ length: 12 }, (_, b) => xs.reduce((s, x) => s + x.bulan[b], 0));

function RekapBulanan() {
  const [tahun, setTahun] = useState(tahunIni);
  const [jenis, setJenis] = useState<"pemasukan" | "pengeluaran">("pemasukan");
  const [sembunyikanNol, setSembunyikanNol] = useState(true);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "rekap-bulanan", tahun, jenis],
    queryFn: () => keuanganApi.rekapBulanan(tahun, jenis).then((r) => r.data),
  });

  const items = data ? data.items.filter((i) => !sembunyikanNol || i.total !== 0) : [];
  const baris = data ? barisPohon(data.grup, items) : [];

  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number)[][] = baris.map((b) => {
      const ind = "  ".repeat(b.level);
      if (b.tipe === "grup") return [b.grup.kode, ind + b.grup.nama];
      if (b.tipe === "item") return [b.item.kode, ind + b.item.nama, ...b.item.bulan, b.item.total];
      const sb = jumlahBulan(b.items);
      return ["", `${ind}Jumlah ${b.grup.nama}`, ...sb, sb.reduce((x, y) => x + y, 0)];
    });
    rows.push(["", "TOTAL", ...data.totalBulan, data.total]);
    downloadCsv(`rekap-${jenis}_${tahun}.csv`, ["Kode", "Mata Anggaran", ...BULAN_SINGKAT, "Total"], rows);
  };

  return (
    <>
      <Toolbar onCsv={exportCsv} disabled={!data}>
        <TahunSelect value={tahun} onChange={setTahun} />
        <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm">
          {(["pemasukan", "pengeluaran"] as const).map((j) => (
            <button key={j} onClick={() => setJenis(j)} className={`px-4 py-2 font-medium ${jenis === j ? "bg-primary-700 text-white" : "text-gray-600 hover:bg-gray-50"}`}>
              {j === "pemasukan" ? "Pendapatan" : "Belanja"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={sembunyikanNol} onChange={(e) => setSembunyikanNol(e.target.checked)} /> Sembunyikan mata anggaran kosong
        </label>
      </Toolbar>
      <PrintHeader title={`Rekap ${jenis === "pemasukan" ? "Pendapatan" : "Belanja"} Bulanan`} subtitle={`Tahun ${tahun}`} />

      {isLoading ? <Loading /> : isError || !data ? <Card><Empty text="Gagal memuat laporan" /></Card> : (
        <Card bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm print:text-[9px]">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="text-left px-3 py-2.5 sticky left-0 bg-gray-50 min-w-[16rem]">Mata Anggaran</th>
                  {BULAN_SINGKAT.map((b) => <th key={b} className="text-right px-2 py-2.5">{b}</th>)}
                  <th className="text-right px-3 py-2.5">Total</th>
                </tr>
              </thead>
              <tbody>
                {baris.length === 0 && <tr><td colSpan={14} className="px-4 py-10 text-center text-gray-400">Belum ada transaksi di tahun {tahun}</td></tr>}
                {baris.map((b, i) => {
                  if (b.tipe === "grup") {
                    return (
                      <tr key={i} className={`border-t ${b.level === 0 ? "border-t-2 border-gray-300 bg-gray-100/80" : "border-gray-200 bg-gray-50/60"}`}>
                        <td colSpan={14} className={`py-1.5 sticky left-0 font-semibold text-primary-800 ${b.level === 0 ? "uppercase text-xs tracking-wide" : ""}`} style={indentStyle(b.level)}>
                          <span className="text-gray-400 font-normal mr-1.5">{b.grup.kode}</span>{b.grup.nama}
                        </td>
                      </tr>
                    );
                  }
                  if (b.tipe === "item") {
                    return (
                      <tr key={i} className="border-t border-gray-100">
                        <td className="py-1.5 pr-3 sticky left-0 bg-white" style={indentStyle(b.level)}><span className="text-gray-400 mr-1.5">{b.item.kode}</span>{b.item.nama}</td>
                        {b.item.bulan.map((v, m) => <td key={m} className={`px-2 py-1.5 text-right tabular-nums ${v ? "" : "text-gray-300"}`}>{v ? formatAngka(v) : "–"}</td>)}
                        <td className="px-3 py-1.5 text-right tabular-nums font-medium">{formatAngka(b.item.total)}</td>
                      </tr>
                    );
                  }
                  const sb = jumlahBulan(b.items);
                  return (
                    <tr key={i} className="border-t border-gray-200 font-semibold bg-gray-50/40">
                      <td className="py-1.5 pr-3 sticky left-0 bg-gray-50 text-gray-600" style={indentStyle(b.level)}>Jumlah {b.grup.nama}</td>
                      {sb.map((v, m) => <td key={m} className="px-2 py-1.5 text-right tabular-nums">{formatAngka(v)}</td>)}
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatAngka(sb.reduce((x, y) => x + y, 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-primary-50 font-bold text-primary-900 border-t-2 border-gray-300">
                <tr>
                  <td className="px-3 py-2.5 sticky left-0 bg-primary-50">TOTAL</td>
                  {data.totalBulan.map((v, b) => <td key={b} className="px-2 py-2.5 text-right tabular-nums">{formatAngka(v)}</td>)}
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
      <Dicetak />
    </>
  );
}

// ─── Realisasi anggaran ──────────────────────────────────────────────────────

type BarisRealisasi = Omit<KeuRealisasiAnggaran["total"]["pemasukan"], never>;
const jumlahRealisasi = (xs: BarisRealisasi[]): BarisRealisasi => {
  const anggaran = xs.reduce((s, x) => s + x.anggaran, 0);
  const realisasi = xs.reduce((s, x) => s + x.realisasi, 0);
  return {
    anggaran,
    anggaranBerjalan: xs.reduce((s, x) => s + x.anggaranBerjalan, 0),
    realisasi,
    selisih: anggaran - realisasi,
    persen: anggaran > 0 ? Math.round((realisasi / anggaran) * 1000) / 10 : null,
  };
};

function RealisasiAnggaran() {
  const now = new Date();
  const [tahun, setTahun] = useState(tahunIni);
  const [sampaiBulan, setSampaiBulan] = useState(now.getMonth() + 1);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "realisasi-anggaran", tahun, sampaiBulan],
    queryFn: () => keuanganApi.realisasiAnggaran(tahun, sampaiBulan).then((r) => r.data),
  });

  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number | null)[][] = [];
    for (const jenis of ["pengeluaran", "pemasukan"] as const) {
      const baris = barisPohon(data.grup.filter((g) => g.jenis === jenis), data.items.filter((i) => i.jenis === jenis));
      rows.push([jenis === "pemasukan" ? "PENDAPATAN" : "BELANJA"]);
      for (const b of baris) {
        const ind = "  ".repeat(b.level);
        if (b.tipe === "grup") rows.push([b.grup.kode, ind + b.grup.nama]);
        else {
          const r = b.tipe === "item" ? b.item : jumlahRealisasi(b.items);
          const label = b.tipe === "item" ? ind + b.item.nama : `${ind}Jumlah ${b.grup.nama}`;
          rows.push([b.tipe === "item" ? b.item.kode : "", label, r.anggaran, r.anggaranBerjalan, r.realisasi, r.selisih, r.persen]);
        }
      }
      const t = data.total[jenis];
      rows.push(["", "TOTAL", t.anggaran, t.anggaranBerjalan, t.realisasi, t.selisih, t.persen], []);
    }
    downloadCsv(`realisasi-anggaran_${tahun}_sd-${sampaiBulan}.csv`,
      ["Kode", "Mata Anggaran", "Anggaran setahun", `Anggaran s.d. ${BULAN_SINGKAT[sampaiBulan - 1]}`, "Realisasi", "Sisa anggaran", "% realisasi"], rows);
  };

  return (
    <>
      <Toolbar onCsv={exportCsv} disabled={!data}>
        <TahunSelect value={tahun} onChange={setTahun} />
        <label className="flex items-center gap-2 text-sm text-gray-600">
          s.d.
          <select className="input-field w-auto" value={sampaiBulan} onChange={(e) => setSampaiBulan(Number(e.target.value))}>
            {NAMA_BULAN.map((b, i) => <option key={b} value={i + 1}>{b}</option>)}
          </select>
        </label>
      </Toolbar>
      <PrintHeader title="Laporan Realisasi Anggaran" subtitle={`Tahun ${tahun} · s.d. ${NAMA_BULAN[sampaiBulan - 1]}`} />

      {isLoading ? <Loading /> : isError || !data ? <Card><Empty text="Gagal memuat laporan" /></Card> : data.items.length === 0 ? (
        <Card><Empty text={`Belum ada anggaran maupun transaksi untuk tahun ${tahun}. Isi anggaran di menu Anggaran.`} /></Card>
      ) : (
        (["pengeluaran", "pemasukan"] as const).map((jenis) => <AnggaranSection key={jenis} data={data} jenis={jenis} />)
      )}
      <Dicetak />
    </>
  );
}

function AnggaranSection({ data, jenis }: { data: KeuRealisasiAnggaran; jenis: "pemasukan" | "pengeluaran" }) {
  const items = data.items.filter((i) => i.jenis === jenis);
  const baris = barisPohon(data.grup.filter((g) => g.jenis === jenis), items);
  const t = data.total[jenis];
  const lebihBuruk = jenis === "pengeluaran";
  if (!items.length) return null;

  const Row = ({ r, label, level, strong }: { r: BarisRealisasi; label: React.ReactNode; level: number; strong?: boolean }) => (
    <tr className={`border-t ${strong ? "border-gray-200 font-semibold bg-gray-50/60" : "border-gray-100"}`}>
      <td className="py-2 pr-3" style={indentStyle(level)}>{label}</td>
      <td className="px-3 py-2 text-right tabular-nums">{formatAngka(r.anggaran)}</td>
      <td className="px-3 py-2 text-right tabular-nums text-gray-500">{formatAngka(r.anggaranBerjalan)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{formatAngka(r.realisasi)}</td>
      <td className={`px-3 py-2 text-right tabular-nums ${r.selisih < 0 && lebihBuruk ? "text-red-600" : ""}`}>{formatAngka(r.selisih)}</td>
      <td className="px-4 py-2 w-40">
        {r.persen == null ? (
          <span className="text-xs text-gray-400">tanpa anggaran</span>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex-1"><Meter persen={r.persen} lebihBuruk={lebihBuruk} /></div>
            <span className="text-xs tabular-nums w-12 text-right">{r.persen.toLocaleString("id-ID")}%</span>
          </div>
        )}
      </td>
    </tr>
  );

  return (
    <Card
      title={jenis === "pemasukan" ? "Pendapatan" : "Belanja"}
      action={<span className="text-sm text-gray-500">Target berjalan s.d. {NAMA_BULAN[data.sampaiBulan - 1]}: {formatRupiah(t.anggaranBerjalan)}</span>}
      bodyClassName="p-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="text-left px-3 py-2.5 min-w-[16rem]">Mata Anggaran</th>
              <th className="text-right px-3 py-2.5">Anggaran</th>
              <th className="text-right px-3 py-2.5 whitespace-nowrap">s.d. {BULAN_SINGKAT[data.sampaiBulan - 1]}</th>
              <th className="text-right px-3 py-2.5">Realisasi</th>
              <th className="text-right px-3 py-2.5">Sisa</th>
              <th className="text-left px-4 py-2.5">% Realisasi</th>
            </tr>
          </thead>
          <tbody>
            {baris.map((b, i) =>
              b.tipe === "grup" ? (
                <tr key={i} className={`border-t ${b.level === 0 ? "border-t-2 border-gray-300 bg-gray-100/80" : "border-gray-200 bg-gray-50/60"}`}>
                  <td colSpan={6} className={`py-1.5 font-semibold text-primary-800 ${b.level === 0 ? "uppercase text-xs tracking-wide" : ""}`} style={indentStyle(b.level)}>
                    <span className="text-gray-400 font-normal mr-1.5">{b.grup.kode}</span>{b.grup.nama}
                  </td>
                </tr>
              ) : b.tipe === "item" ? (
                <Row key={i} r={b.item} level={b.level} label={<><span className="text-gray-400 mr-1.5">{b.item.kode}</span>{b.item.nama}</>} />
              ) : (
                <Row key={i} r={jumlahRealisasi(b.items)} level={b.level} label={`Jumlah ${b.grup.nama}`} strong />
              )
            )}
          </tbody>
          <tfoot className="border-t-2 border-gray-300">
            <Row r={t} level={0} label="TOTAL" strong />
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
