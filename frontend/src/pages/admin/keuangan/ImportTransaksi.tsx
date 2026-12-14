import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, ClipboardPaste, Download, FileSpreadsheet, RotateCcw, Upload, XCircle } from "lucide-react";
import { keuanganApi, getApiError, type KeuImportBaris, type KeuImportHasil, type KeuTransaksiPayload } from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatDate, formatRupiah } from "../../../lib/format";
import { bacaFileExcel, bacaTempel, unduhTemplate, KOLOM_TEMPLATE } from "../../../lib/keuanganExcel";
import { Card, Empty, JenisBadge, KeuShell, PageHeader, Tabs } from "../../../components/keuangan/ui";

type Aksi = KeuTransaksiPayload["aksi"];
type Sumber = { baris: KeuImportBaris[]; nama: string | null; info: string };

const AKSI: { key: Aksi; label: string; desc: string; perlu?: "keuangan.approve" }[] = [
  { key: "ajukan", label: "Ajukan untuk approval", desc: "Masuk antrean Menunggu Approval, diperiksa Bendahara satu per satu." },
  { key: "draft", label: "Simpan sebagai Draft", desc: "Masih bisa diubah dulu sebelum diajukan." },
  { key: "posting", label: "Langsung posting", desc: "Langsung dapat nomor bukti & masuk saldo/laporan.", perlu: "keuangan.approve" },
];
const LINK_STATUS: Record<Aksi, string> = { ajukan: "diajukan", draft: "draft", posting: "posted" };

export default function KeuanganImportTransaksi() {
  const qc = useQueryClient();
  const canManage = hasPermission("keuangan.manage");
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "tempel">("file");
  const [aksi, setAksi] = useState<Aksi>("ajukan");
  const [tempel, setTempel] = useState("");
  const [sumber, setSumber] = useState<Sumber | null>(null);
  const [hasil, setHasil] = useState<KeuImportHasil | null>(null);
  const [membaca, setMembaca] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [drag, setDrag] = useState(false);

  const akun = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const kategori = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });

  const proses = useMutation({
    mutationFn: (v: { s: Sumber; aksi: Aksi; simpan: boolean }) =>
      keuanganApi.importTransaksi({ aksi: v.aksi, simpan: v.simpan, namaFile: v.s.nama, baris: v.s.baris }).then((r) => r.data),
    onSuccess: (data, v) => {
      setHasil(data);
      if (data.disimpan) {
        toast.success(`${data.ringkasan.transaksi} transaksi berhasil diimport`);
        qc.invalidateQueries({ queryKey: ["keuangan"] });
      } else if (v.simpan) {
        toast.error("Import dibatalkan: ada data yang bermasalah, tidak ada yang disimpan");
      }
    },
    onError: (err) => {
      setHasil(null);
      toast.error(getApiError(err, "Gagal memproses import"));
    },
  });

  const periksa = (s: Sumber, a = aksi) => {
    setSumber(s);
    setHasil(null);
    proses.mutate({ s, aksi: a, simpan: false });
  };

  const pilihFile = async (file: File | undefined) => {
    if (!file) return;
    setMembaca(true);
    try {
      const { baris, sheet } = await bacaFileExcel(file);
      if (!baris.length) throw new Error(`Sheet "${sheet}" belum berisi data`);
      periksa({ baris, nama: file.name, info: `${file.name} · sheet "${sheet}" · ${baris.length} baris` });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membaca file");
    } finally {
      setMembaca(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const bacaTempelan = () => {
    const baris = bacaTempel(tempel);
    if (!baris.length) return toast.error("Belum ada data yang ditempel");
    periksa({ baris, nama: null, info: `Data tempelan · ${baris.length} baris` });
  };

  const gantiAksi = (a: Aksi) => {
    setAksi(a);
    // Cek ulang: posting langsung juga memeriksa saldo & nomor bukti
    if (sumber && !hasil?.disimpan) periksa(sumber, a);
  };

  const ulang = () => {
    setSumber(null);
    setHasil(null);
    setTempel("");
  };

  const template = async () => {
    if (!akun.data || !kategori.data) return toast.error("Data akun / mata anggaran belum termuat");
    setTemplating(true);
    try {
      await unduhTemplate(akun.data, kategori.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuat template");
    } finally {
      setTemplating(false);
    }
  };

  if (!canManage) {
    return (
      <KeuShell>
        <PageHeader title="Import Transaksi" back="/admin/keuangan/transaksi" />
        <Card><Empty text="Anda tidak punya hak untuk mencatat transaksi" /></Card>
      </KeuShell>
    );
  }

  const sibuk = membaca || proses.isPending;

  return (
    <KeuShell>
      <PageHeader
        title="Import Transaksi"
        subtitle="Input banyak transaksi sekaligus dari Excel"
        back="/admin/keuangan/transaksi"
        actions={
          <button onClick={template} disabled={templating || akun.isLoading || kategori.isLoading} className="btn-outline py-1.5 px-4 flex items-center gap-2 disabled:opacity-50">
            <Download className="w-4 h-4" /> {templating ? "Menyiapkan..." : "Unduh Template"}
          </button>
        }
      />

      {hasil?.disimpan ? (
        <Card bodyClassName="p-6 sm:p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto" />
          <div>
            <p className="text-lg font-semibold text-gray-800">{hasil.ringkasan.transaksi} transaksi berhasil diimport</p>
            <p className="text-sm text-gray-500">
              {hasil.aksi === "posting" ? "Sudah diposting dan masuk ke saldo & laporan." : hasil.aksi === "ajukan" ? "Menunggu approval Bendahara." : "Tersimpan sebagai draft."}
            </p>
          </div>
          <Ringkasan hasil={hasil} />
          <div className="flex flex-wrap justify-center gap-3">
            <Link to={`/admin/keuangan/transaksi?status=${LINK_STATUS[hasil.aksi]}`} className="btn-primary px-5">Lihat transaksi</Link>
            <button onClick={ulang} className="btn-outline px-5 flex items-center gap-2"><RotateCcw className="w-4 h-4" /> Import lagi</button>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid lg:grid-cols-3 gap-4">
            <Card title="1. Masukkan data" className="lg:col-span-2" bodyClassName="p-4 sm:p-6 space-y-4">
              <Tabs value={mode} onChange={setMode} items={[{ key: "file", label: "Upload file Excel" }, { key: "tempel", label: "Tempel dari Excel" }]} />
              {mode === "file" ? (
                <label
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); pilihFile(e.dataTransfer.files[0]); }}
                  className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl py-10 px-4 cursor-pointer text-center transition-colors ${drag ? "border-primary-500 bg-primary-50" : "border-gray-300 hover:border-primary-400 hover:bg-gray-50"}`}
                >
                  <FileSpreadsheet className="w-10 h-10 text-primary-600" />
                  <span className="font-semibold text-gray-700">{membaca ? "Membaca file..." : "Klik untuk pilih file, atau seret file ke sini"}</span>
                  <span className="text-xs text-gray-500">Format .xlsx, sebaiknya dari tombol "Unduh Template". Maks. 500 transaksi per file.</span>
                  <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" disabled={sibuk} onChange={(e) => pilihFile(e.target.files?.[0])} />
                </label>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-gray-600">
                    Blok baris di Excel (boleh termasuk baris judul), <kbd className="px-1 border rounded text-xs">Ctrl+C</kbd>, lalu tempel di sini. Tanpa baris judul, urutan kolom harus sama dengan template:
                  </p>
                  <p className="text-xs text-gray-500">{KOLOM_TEMPLATE.map((k) => k.header).join(" · ")}</p>
                  <textarea
                    className="input-field font-mono text-xs h-48 whitespace-pre"
                    placeholder={"No\tTanggal\tJenis\tAkun\t...\n1\t05/01/2027\tPemasukan\tKAS-01\t..."}
                    value={tempel}
                    onChange={(e) => setTempel(e.target.value)}
                    spellCheck={false}
                  />
                  <div className="flex justify-end">
                    <button onClick={bacaTempelan} disabled={sibuk || !tempel.trim()} className="btn-primary flex items-center gap-2 disabled:opacity-50">
                      <ClipboardPaste className="w-4 h-4" /> Baca & Periksa
                    </button>
                  </div>
                </div>
              )}
              {sumber && <p className="text-sm text-gray-600 flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-gray-400" /> {sumber.info}</p>}
            </Card>

            <Card title="2. Simpan sebagai" bodyClassName="p-4 space-y-2">
              {AKSI.filter((a) => !a.perlu || hasPermission(a.perlu)).map((a) => (
                <label key={a.key} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${aksi === a.key ? "border-primary-500 bg-primary-50" : "border-gray-200 hover:bg-gray-50"}`}>
                  <input type="radio" name="aksi" className="mt-1" checked={aksi === a.key} disabled={sibuk} onChange={() => gantiAksi(a.key)} />
                  <span>
                    <span className="block text-sm font-semibold text-gray-800">{a.label}</span>
                    <span className="block text-xs text-gray-500">{a.desc}</span>
                  </span>
                </label>
              ))}
              <p className="text-xs text-gray-500 pt-1">Semua atau tidak sama sekali: kalau ada satu baris bermasalah, tidak ada yang disimpan.</p>
            </Card>
          </div>

          {proses.isPending && (
            <Card bodyClassName="py-10 text-center text-gray-500">
              <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-primary-200 border-t-primary-700 mb-2" />
              <p>{proses.variables?.simpan ? "Menyimpan transaksi..." : "Memeriksa data..."}</p>
            </Card>
          )}

          {hasil && !proses.isPending && sumber && (
            <HasilPeriksa hasil={hasil} onSimpan={() => proses.mutate({ s: sumber, aksi, simpan: true })} />
          )}
        </>
      )}
    </KeuShell>
  );
}

function Ringkasan({ hasil }: { hasil: KeuImportHasil }) {
  const r = hasil.ringkasan;
  const item = (label: string, v: React.ReactNode, cls = "") => (
    <div className="bg-gray-50 rounded-lg px-3 py-2 text-left">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`font-semibold tabular-nums ${cls}`}>{v}</p>
    </div>
  );
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {item("Transaksi", `${r.transaksi} (${r.baris} baris)`)}
      {item("Pemasukan", formatRupiah(r.masuk), "text-green-700")}
      {item("Pengeluaran", formatRupiah(r.keluar), "text-red-600")}
      {item("Transfer", formatRupiah(r.transfer))}
    </div>
  );
}

function HasilPeriksa({ hasil, onSimpan }: { hasil: KeuImportHasil; onSimpan: () => void }) {
  const [hanyaMasalah, setHanyaMasalah] = useState(!hasil.ok);
  const r = hasil.ringkasan;
  const tampil = hanyaMasalah ? hasil.transaksi.filter((t) => t.galat.length || t.peringatan.length) : hasil.transaksi;
  const th = "text-left px-3 py-2.5 font-semibold text-gray-600 whitespace-nowrap";

  return (
    <Card
      title="3. Hasil pemeriksaan"
      bodyClassName="p-0"
      action={
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={hanyaMasalah} onChange={(e) => setHanyaMasalah(e.target.checked)} />
          Hanya yang bermasalah / perlu dicek
        </label>
      }
    >
      <div className="p-4 sm:p-6 space-y-3 border-b border-gray-100">
        {hasil.ok ? (
          <div className="flex items-start gap-2 text-green-800 bg-green-50 rounded-lg p-3 text-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              Semua data lolos pemeriksaan.
              {r.peringatan > 0 && <> Ada <b>{r.peringatan}</b> transaksi dengan catatan (kuning). Cek dulu, terutama kemungkinan input ganda.</>}
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-2 text-red-800 bg-red-50 rounded-lg p-3 text-sm">
            <XCircle className="w-5 h-5 shrink-0" />
            <span><b>{r.bermasalah}</b> dari {r.transaksi} transaksi bermasalah. Perbaiki di file Excel (lihat nomor barisnya), lalu upload ulang.</span>
          </div>
        )}
        <Ringkasan hasil={hasil} />
      </div>

      {tampil.length ? (
        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 sticky top-0 z-10">
              <tr>
                <th className={th}>Baris</th>
                <th className={th}>Tanggal</th>
                <th className={th}>Jenis</th>
                <th className={th}>Akun</th>
                <th className={th}>Keterangan & rincian</th>
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {tampil.map((t) => (
                <tr key={t.baris.join(",")} className={`align-top ${t.galat.length ? "bg-red-50/60" : ""}`}>
                  <td className="px-3 py-2.5 text-gray-500 whitespace-nowrap">
                    {t.baris.length > 2 ? `${t.baris[0]}–${t.baris[t.baris.length - 1]}` : t.baris.join(", ")}
                    {t.no && <div className="text-xs text-gray-400">No {t.no}</div>}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.tanggal ? formatDate(t.tanggal) : "-"}</td>
                  <td className="px-3 py-2.5">{t.jenis ? <JenisBadge jenis={t.jenis} /> : "-"}</td>
                  <td className="px-3 py-2.5 text-gray-700">
                    {t.akun ?? "-"}
                    {t.akunTujuan && <div className="text-xs text-gray-500">→ {t.akunTujuan}</div>}
                  </td>
                  <td className="px-3 py-2.5 min-w-[18rem]">
                    <p className="font-medium text-gray-800">
                      {t.nomor && <span className="text-primary-700 mr-1.5">{t.nomor}{!hasil.disimpan && "*"}</span>}
                      {t.keterangan || <span className="text-gray-400">(tanpa keterangan)</span>}
                    </p>
                    {t.pihak && <p className="text-xs text-gray-500">{t.pihak}</p>}
                    {t.rincian.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-xs text-gray-600">
                        {t.rincian.map((rc, i) => (
                          <li key={i} className="flex justify-between gap-3">
                            <span><span className="text-gray-400">{rc.kode}</span> {rc.nama}{rc.uraian && <span className="text-gray-400"> · {rc.uraian}</span>}</span>
                            {t.rincian.length > 1 && <span className="tabular-nums whitespace-nowrap">{formatRupiah(rc.jumlah)}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {t.galat.map((g, i) => (
                      <p key={`g${i}`} className="mt-1 text-xs text-red-700 flex items-start gap-1"><XCircle className="w-3.5 h-3.5 mt-px shrink-0" /> {g}</p>
                    ))}
                    {t.peringatan.map((p, i) => (
                      <p key={`p${i}`} className="mt-1 text-xs text-amber-700 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" /> {p}</p>
                    ))}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">{formatRupiah(t.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="Tidak ada transaksi yang perlu dicek" />
      )}

      <div className="p-4 flex flex-wrap items-center justify-end gap-3 border-t border-gray-100">
        {hasil.aksi === "posting" && hasil.ok && <span className="mr-auto text-xs text-gray-500">* Nomor bukti perkiraan, dipastikan saat disimpan.</span>}
        <button onClick={onSimpan} disabled={!hasil.ok} className="btn-primary flex items-center gap-2 disabled:opacity-50">
          <Upload className="w-4 h-4" /> Import {r.transaksi} transaksi
        </button>
      </div>
    </Card>
  );
}
