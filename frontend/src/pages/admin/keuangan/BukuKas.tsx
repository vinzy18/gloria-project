import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { keuanganApi } from "../../../lib/api";
import { formatDate } from "../../../lib/format";
import { JENIS_META, TIPE_AKUN_LABEL, formatAngka, labelRentang, rentangBulanIni, downloadCsv, type Rentang } from "../../../lib/keuangan";
import { AkunSelect, Card, Empty, KeuShell, Loading, Money, PageHeader, PrintHeader, RentangPicker } from "../../../components/keuangan/ui";

export default function KeuanganBukuKas() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const def = rentangBulanIni();
  const rentang: Rentang = { dari: params.get("dari") || def.dari, sampai: params.get("sampai") || def.sampai };
  const akunId = params.get("akunId") ? Number(params.get("akunId")) : null;

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const akun = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "buku-kas", akunId, rentang.dari, rentang.sampai],
    queryFn: () => keuanganApi.bukuKas({ akunId, ...rentang }).then((r) => r.data),
  });

  const judul = data?.akun ? `Buku Kas — ${data.akun.kode} ${data.akun.nama}` : "Buku Kas — Semua Akun";
  const gabungan = akunId == null;

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(
      `buku-kas_${data.akun?.kode ?? "semua"}_${rentang.dari}_${rentang.sampai}.csv`,
      ["Tanggal", "No. Bukti", "Jenis", "Keterangan", "Pihak", "Kategori", gabungan ? "Akun" : "Lawan Akun", "Masuk", "Keluar", "Saldo"],
      [
        ["", "", "", "Saldo awal", "", "", "", "", "", data.saldoAwal],
        ...data.baris.map((b) => [
          b.tanggal, b.nomor, b.jenis === "saldo_awal" ? "Saldo awal akun" : JENIS_META[b.jenis].label, b.keterangan, b.pihak, b.kategori, b.lawanAkun,
          b.masuk || "", b.keluar || "", b.saldo,
        ]),
        ["", "", "", "Total", "", "", "", data.totalMasuk, data.totalKeluar, data.saldoAkhir],
      ]
    );
  };

  return (
    <KeuShell>
      <PageHeader
        title="Buku Kas"
        subtitle="Mutasi & saldo berjalan per akun kas/bank (hanya transaksi yang sudah diposting)"
        actions={
          <>
            <button onClick={exportCsv} disabled={!data} className="btn-outline py-1.5 px-4 flex items-center gap-2"><Download className="w-4 h-4" /> CSV</button>
            <button onClick={() => window.print()} disabled={!data} className="btn-outline py-1.5 px-4 flex items-center gap-2"><Printer className="w-4 h-4" /> Cetak</button>
          </>
        }
      />
      <PrintHeader title={judul} subtitle={`Periode ${labelRentang(rentang)}`} />

      <div className="bg-white rounded-xl shadow-sm p-4 flex flex-wrap items-center gap-3 print:hidden">
        <AkunSelect
          akun={akun.data ?? []}
          value={akunId}
          onChange={(v) => setParam({ akunId: v ? String(v) : null })}
          placeholder="Semua akun (gabungan)"
          onlyActive={false}
          showSaldo
          className="input-field w-auto min-w-[16rem]"
        />
        <RentangPicker value={rentang} onChange={(r) => setParam({ dari: r.dari, sampai: r.sampai })} />
      </div>

      {isLoading ? (
        <Loading />
      ) : isError || !data ? (
        <Card><Empty text="Gagal memuat buku kas" /></Card>
      ) : (
        <>
          {data.akun && (data.akun.namaBank || data.akun.nomorRekening) && (
            <p className="text-sm text-gray-600">
              {TIPE_AKUN_LABEL[data.akun.tipe]} · {[data.akun.namaBank, data.akun.nomorRekening].filter(Boolean).join(" ")}
            </p>
          )}
          {gabungan && (
            <p className="text-xs text-gray-500 print:hidden">
              Tampilan gabungan tidak menampilkan transfer antar akun karena tidak mengubah total saldo. Pilih akun untuk melihat transfernya.
            </p>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:grid-cols-4">
            <Summary label="Saldo awal" value={data.saldoAwal} />
            <Summary label="Total masuk" value={data.totalMasuk} tone="text-blue-700" />
            <Summary label="Total keluar" value={data.totalKeluar} tone="text-orange-700" />
            <Summary label="Saldo akhir" value={data.saldoAkhir} strong />
          </div>

          <Card bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm print:text-xs">
                <thead className="bg-gray-50 text-gray-600 print:bg-gray-100">
                  <tr>
                    <th className="text-left px-4 py-2.5 whitespace-nowrap">Tanggal</th>
                    <th className="text-left px-3 py-2.5 whitespace-nowrap">No. Bukti</th>
                    <th className="text-left px-3 py-2.5">Keterangan</th>
                    <th className="text-left px-3 py-2.5">Kategori / {gabungan ? "Akun" : "Lawan"}</th>
                    <th className="text-right px-3 py-2.5">Masuk</th>
                    <th className="text-right px-3 py-2.5">Keluar</th>
                    <th className="text-right px-4 py-2.5">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr className="bg-gray-50/60 font-medium">
                    <td className="px-4 py-2 whitespace-nowrap">{formatDate(rentang.dari)}</td>
                    <td className="px-3 py-2" />
                    <td className="px-3 py-2" colSpan={4}>Saldo awal periode</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatAngka(data.saldoAwal)}</td>
                  </tr>
                  {data.baris.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Tidak ada mutasi pada periode ini</td></tr>
                  )}
                  {data.baris.map((b, i) => (
                    <tr
                      key={i}
                      onClick={() => b.transaksiId && navigate(`/admin/keuangan/transaksi/${b.transaksiId}`)}
                      className={b.transaksiId ? "cursor-pointer hover:bg-gray-50" : "bg-gray-50/60"}
                    >
                      <td className="px-4 py-2 whitespace-nowrap">{formatDate(b.tanggal)}</td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{b.nomor ?? (b.jenis === "saldo_awal" ? "" : "-")}</td>
                      <td className="px-3 py-2">
                        <span className="text-gray-800">{b.keterangan}</span>
                        {b.pihak && <span className="block text-xs text-gray-500">{b.pihak}</span>}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {b.kategori && <span className="block">{b.kategori}</span>}
                        {b.lawanAkun && <span className="block text-xs text-gray-500">{b.jenis === "transfer" ? "↔ " : ""}{b.lawanAkun}</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-blue-700">{b.masuk ? formatAngka(b.masuk) : ""}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-orange-700">{b.keluar ? formatAngka(b.keluar) : ""}</td>
                      <td className={`px-4 py-2 text-right tabular-nums font-medium ${b.saldo < 0 ? "text-red-600" : ""}`}>{formatAngka(b.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gray-50 font-semibold border-t-2 border-gray-200">
                  <tr>
                    <td colSpan={4} className="px-4 py-2.5">Total periode ({data.baris.filter((b) => b.transaksiId).length} mutasi)</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.totalMasuk)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatAngka(data.totalKeluar)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatAngka(data.saldoAkhir)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="hidden print:grid grid-cols-2 gap-6 text-center text-sm mt-10">
            {["Dibuat oleh", "Mengetahui"].map((t) => (
              <div key={t}><p>{t}</p><div className="h-20" /><p className="border-t border-black pt-1 mx-10">&nbsp;</p></div>
            ))}
          </div>
          <p className="hidden print:block text-xs text-gray-500 mt-4">Dicetak {formatDate(new Date().toISOString(), true)}</p>
        </>
      )}
    </KeuShell>
  );
}

function Summary({ label, value, tone = "", strong = false }: { label: string; value: number; tone?: string; strong?: boolean }) {
  return (
    <div className={`bg-white rounded-xl shadow-sm p-4 print:shadow-none print:border ${strong ? "ring-1 ring-primary-200" : ""}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <Money value={value} className={`text-lg font-bold ${tone}`} />
    </div>
  );
}
