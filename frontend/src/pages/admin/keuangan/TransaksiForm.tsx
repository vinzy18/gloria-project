import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { format } from "date-fns";
import {
  AlertTriangle, Ban, CheckCircle2, Copy, ExternalLink, FileText, Info, Lock, Paperclip, Plus, Printer, Save, Send,
  Trash2, Upload, XCircle,
} from "lucide-react";
import ConfirmDialog from "../../../components/ConfirmDialog";
import RupiahInput from "../../../components/RupiahInput";
import {
  keuanganApi,
  getApiError,
  type JenisTransaksi,
  type KeuAkun,
  type KeuKategori,
  type KeuLampiran,
  type KeuTransaksi,
  type KeuTransaksiPayload,
} from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatDate, formatHariTanggal, formatRupiah } from "../../../lib/format";
import { terbilang } from "../../../lib/terbilang";
import { JENIS_META, LOG_LABEL, isEditable, siapkanLampiran } from "../../../lib/keuangan";
import {
  AkunSelect, Card, Empty, JenisBadge, KategoriSelect, KeuShell, Loading, Money, PageHeader, PrintHeader, PromptDialog, StatusBadge,
} from "../../../components/keuangan/ui";

const LIST = "/admin/keuangan/transaksi";
const JENIS_LIST: JenisTransaksi[] = ["pemasukan", "pengeluaran", "transfer"];

type Row = { uid: number; kategoriId: number | null; uraian: string; jumlah: number | null };
let uidCounter = 0;
const nextUid = () => ++uidCounter;
const emptyRow = (): Row => ({ uid: nextUid(), kategoriId: null, uraian: "", jumlah: null });

// ─── Loader ──────────────────────────────────────────────────────────────────

export default function KeuanganTransaksiForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const recordId = id && id !== "new" ? Number(id) : null;
  const copyId = recordId == null && params.get("copy") ? Number(params.get("copy")) : null;
  const canManage = hasPermission("keuangan.manage");

  const akun = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const kategori = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });
  const sourceId = recordId ?? copyId;
  const record = useQuery({
    queryKey: ["keuangan", "transaksi", "detail", sourceId],
    queryFn: () => keuanganApi.getTransaksi(sourceId!).then((r) => r.data),
    enabled: sourceId != null,
  });

  const loading = akun.isLoading || kategori.isLoading || (sourceId != null && record.isLoading);
  const failed = akun.isError || kategori.isError || record.isError || (recordId == null && !canManage);
  const jenisParam = params.get("jenis") as JenisTransaksi | null;

  return (
    <KeuShell>
      {loading ? (
        <Loading />
      ) : failed ? (
        <Card>
          <Empty text="Gagal memuat transaksi">
            <Link to={LIST} className="text-primary-700 font-medium hover:underline">Kembali ke daftar</Link>
          </Empty>
        </Card>
      ) : (
        <FormBody
          key={recordId ? `${recordId}-${record.data?.updatedAt}` : `new-${jenisParam}-${copyId}`}
          record={recordId ? record.data! : null}
          copyFrom={copyId ? record.data ?? null : null}
          initialJenis={jenisParam && JENIS_LIST.includes(jenisParam) ? jenisParam : "pemasukan"}
          akun={akun.data!}
          kategori={kategori.data!}
        />
      )}
    </KeuShell>
  );
}

// ─── Form ────────────────────────────────────────────────────────────────────

function FormBody({
  record,
  copyFrom,
  initialJenis,
  akun,
  kategori,
}: {
  record: KeuTransaksi | null;
  copyFrom: KeuTransaksi | null;
  initialJenis: JenisTransaksi;
  akun: KeuAkun[];
  kategori: KeuKategori[];
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canManage = hasPermission("keuangan.manage");
  const canApprove = hasPermission("keuangan.approve");

  const src = record ?? copyFrom;
  const status = record?.status ?? "draft";
  const isManual = (record?.sumber ?? "manual") === "manual";
  const readOnly = !canManage || !isEditable(status) || !isManual;

  const [jenis, setJenis] = useState<JenisTransaksi>(src?.jenis ?? initialJenis);
  const [tanggal, setTanggal] = useState(record?.tanggal ?? format(new Date(), "yyyy-MM-dd"));
  const defaultAkun = akun.find((a) => a.isActive && (jenis === "transfer" ? true : a.tipe === "kas"))?.id ?? akun.find((a) => a.isActive)?.id ?? null;
  const [akunId, setAkunId] = useState<number | null>(src?.akunId ?? defaultAkun);
  const [akunTujuanId, setAkunTujuanId] = useState<number | null>(src?.akunTujuanId ?? null);
  const [jumlahTransfer, setJumlahTransfer] = useState<number | null>(src?.jenis === "transfer" ? src.total : null);
  const [pihak, setPihak] = useState(src?.pihak ?? "");
  const [keterangan, setKeterangan] = useState(src?.keterangan ?? "");
  const [referensi, setReferensi] = useState(record?.referensi ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    src?.rincian.length
      ? src.rincian.map((r) => ({ uid: nextUid(), kategoriId: r.kategoriId, uraian: r.uraian ?? "", jumlah: r.jumlah }))
      : [emptyRow()]
  );

  const [confirm, setConfirm] = useState<null | "posting" | "hapus">(null);
  const [prompt, setPrompt] = useState<null | "tolak" | "batal">(null);

  const total = jenis === "transfer" ? jumlahTransfer ?? 0 : rows.reduce((s, r) => s + (r.jumlah ?? 0), 0);
  const akunDipilih = akun.find((a) => a.id === akunId);
  const saldoKurang = !readOnly && jenis !== "pemasukan" && akunDipilih != null && total > akunDipilih.saldo;
  const tanggalSebelumSaldoAwal = !readOnly && akunDipilih != null && tanggal < akunDipilih.tanggalSaldoAwal;

  const updateRow = (uid: number, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));

  // ─── Simpan ────────────────────────────────────────────────────────────────

  const validate = () => {
    if (!tanggal) return "Tanggal wajib diisi";
    if (!akunId) return jenis === "transfer" ? "Akun asal wajib dipilih" : "Akun kas/bank wajib dipilih";
    if (!keterangan.trim()) return "Keterangan wajib diisi";
    if (jenis === "transfer") {
      if (!akunTujuanId) return "Akun tujuan wajib dipilih";
      if (akunTujuanId === akunId) return "Akun tujuan harus berbeda dari akun asal";
      if (!jumlahTransfer) return "Jumlah transfer wajib diisi";
    } else {
      if (!rows.length) return "Minimal satu rincian";
      if (rows.some((r) => !r.kategoriId)) return "Pilih kategori untuk setiap rincian";
      if (rows.some((r) => !r.jumlah)) return "Isi jumlah untuk setiap rincian";
    }
    return null;
  };

  const payload = (aksi: KeuTransaksiPayload["aksi"]): KeuTransaksiPayload => ({
    jenis,
    tanggal,
    akunId: akunId!,
    akunTujuanId: jenis === "transfer" ? akunTujuanId : null,
    jumlahTransfer: jenis === "transfer" ? jumlahTransfer : null,
    pihak: pihak.trim() || null,
    keterangan: keterangan.trim(),
    referensi: referensi.trim() || null,
    rincian: jenis === "transfer" ? [] : rows.map((r) => ({ kategoriId: r.kategoriId!, uraian: r.uraian.trim() || null, jumlah: r.jumlah! })),
    aksi,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["keuangan"] });

  const save = useMutation({
    mutationFn: (aksi: KeuTransaksiPayload["aksi"]) =>
      record ? keuanganApi.updateTransaksi(record.id, payload(aksi)) : keuanganApi.createTransaksi(payload(aksi)),
    onSuccess: ({ data }, aksi) => {
      invalidate();
      toast.success(aksi === "posting" ? "Transaksi diposting" : aksi === "ajukan" ? "Transaksi diajukan untuk approval" : "Draft disimpan");
      if (!record) navigate(`${LIST}/${data.id}`, { replace: true });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  const doSave = (aksi: KeuTransaksiPayload["aksi"]) => {
    const err = validate();
    if (err) return toast.error(err);
    if (aksi === "posting") return setConfirm("posting");
    save.mutate(aksi);
  };

  const action = useMutation({
    mutationFn: async (a: { type: "posting" | "ajukan" | "hapus" | "tolak" | "batal"; text?: string }) => {
      const id = record!.id;
      if (a.type === "posting") return keuanganApi.posting(id);
      if (a.type === "ajukan") return keuanganApi.ajukan(id);
      if (a.type === "tolak") return keuanganApi.tolak(id, a.text!);
      if (a.type === "batal") return keuanganApi.batal(id, a.text!);
      return keuanganApi.deleteTransaksi(id);
    },
    onSuccess: (_, a) => {
      invalidate();
      setPrompt(null);
      const msg = { posting: "Transaksi diposting", ajukan: "Transaksi diajukan", tolak: "Transaksi dikembalikan untuk revisi", batal: "Transaksi dibatalkan", hapus: "Transaksi dihapus" }[a.type];
      toast.success(msg);
      if (a.type === "hapus") navigate(LIST, { replace: true });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  // Posting langsung dari form = simpan + posting; dari transaksi diajukan = posting saja
  const confirmPosting = () => {
    setConfirm(null);
    if (record && !readOnly) save.mutate("posting");
    else if (record) action.mutate({ type: "posting" });
    else save.mutate("posting");
  };

  const busy = save.isPending || action.isPending;
  const meta = JENIS_META[jenis];

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <div className="space-y-4 print:hidden">
        <PageHeader
          back={LIST}
          title={record ? (record.nomor ?? `${meta.label} (belum diposting)`) : `${meta.label} Baru`}
          subtitle={
            record ? (
              <span className="flex flex-wrap items-center gap-2 mt-1">
                <JenisBadge jenis={record.jenis} /> <StatusBadge status={record.status} />
                {record.sumber === "berita_acara" && <span className="text-xs text-gray-500">dari Berita Acara</span>}
              </span>
            ) : copyFrom ? `Salinan dari ${copyFrom.nomor ?? "transaksi"}` : meta.bukti
          }
          actions={
            record && (
              <>
                {record.status === "posted" && (
                  <button onClick={() => window.print()} className="btn-outline py-1.5 px-4 flex items-center gap-2"><Printer className="w-4 h-4" /> Cetak Bukti</button>
                )}
                {canManage && record.sumber === "manual" && (
                  <button onClick={() => navigate(`${LIST}/new?jenis=${record.jenis}&copy=${record.id}`)} className="btn-outline py-1.5 px-4 flex items-center gap-2" title="Buat transaksi baru dengan isi yang sama">
                    <Copy className="w-4 h-4" /> Duplikat
                  </button>
                )}
              </>
            )
          }
        />

        {/* Banner status */}
        {record?.status === "ditolak" && record.catatanReview && (
          <Banner tone="red" icon={<XCircle className="w-5 h-5" />} title={`Dikembalikan oleh ${record.rejectedByName ?? "approver"}${record.rejectedAt ? ` · ${formatDate(record.rejectedAt, true)}` : ""}`}>
            {record.catatanReview}
          </Banner>
        )}
        {record?.status === "batal" && (
          <Banner tone="gray" icon={<Ban className="w-5 h-5" />} title={`Dibatalkan oleh ${record.voidedByName ?? "-"}${record.voidedAt ? ` · ${formatDate(record.voidedAt, true)}` : ""}`}>
            {record.catatanReview ?? "Transaksi ini tidak dihitung dalam saldo maupun laporan."}
          </Banner>
        )}
        {record?.status === "diajukan" && (
          <Banner tone="amber" icon={<Info className="w-5 h-5" />} title={`Menunggu approval · diajukan oleh ${record.submittedByName ?? "-"}${record.submittedAt ? `, ${formatDate(record.submittedAt, true)}` : ""}`}>
            {canApprove ? "Periksa rincian & lampiran, lalu Posting atau Kembalikan." : "Transaksi tidak bisa diubah selama menunggu approval."}
          </Banner>
        )}
        {record?.periodeTertutup && (
          <Banner tone="gray" icon={<Lock className="w-5 h-5" />} title="Periode sudah tutup buku">
            Transaksi pada bulan ini terkunci. Buka periode di menu Tutup Buku untuk melakukan perubahan.
          </Banner>
        )}
        {record?.beritaAcara && (
          <Banner tone="blue" icon={<FileText className="w-5 h-5" />} title="Dibukukan otomatis dari Berita Acara Keuangan">
            <Link to={`/admin/berita-acara/keuangan/${record.beritaAcara.id}`} className="underline">
              {record.beritaAcara.jenisIbadah} — {formatHariTanggal(record.beritaAcara.tanggalIbadah)}
            </Link>
            . Koreksi dilakukan dengan membatalkan voucher ini lalu membukukan ulang.
          </Banner>
        )}

        {/* Jenis (hanya saat buat baru) */}
        {!record && (
          <div className="flex gap-1 bg-white rounded-xl shadow-sm p-1" role="tablist">
            {JENIS_LIST.map((j) => (
              <button
                key={j}
                role="tab"
                aria-selected={jenis === j}
                onClick={() => setJenis(j)}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${jenis === j ? "bg-primary-700 text-white" : "text-gray-600 hover:bg-gray-100"}`}
              >
                {JENIS_META[j].label}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-4">
            {/* Header voucher */}
            <Card title={meta.bukti}>
              {readOnly && record ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <Field label="Tanggal">{formatHariTanggal(record.tanggal)}</Field>
                  <Field label="No. Bukti">{record.nomor ?? <span className="text-gray-400">Diberikan saat posting</span>}</Field>
                  <Field label={jenis === "transfer" ? "Dari akun" : "Akun kas/bank"}>{record.akunKode} — {record.akunNama}</Field>
                  {jenis === "transfer" && <Field label="Ke akun">{record.akunTujuanKode} — {record.akunTujuanNama}</Field>}
                  <Field label={jenis === "pemasukan" ? "Diterima dari" : jenis === "pengeluaran" ? "Dibayarkan kepada" : "Pihak"}>{record.pihak}</Field>
                  <Field label="No. Referensi">{record.referensi}</Field>
                  <div className="sm:col-span-2"><Field label="Keterangan">{record.keterangan}</Field></div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-field">Tanggal <span className="text-red-500">*</span></label>
                    <input type="date" className="input-field" value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
                    {tanggal && <p className="text-xs text-gray-500 mt-1">{formatHariTanggal(tanggal)}</p>}
                  </div>
                  <div>
                    <label className="label-field">{jenis === "transfer" ? "Dari akun" : "Akun kas/bank"} <span className="text-red-500">*</span></label>
                    <AkunSelect akun={akun} value={akunId} onChange={setAkunId} showSaldo />
                    {tanggalSebelumSaldoAwal && (
                      <p className="text-xs text-red-600 mt-1">Tanggal sebelum saldo awal akun ({formatHariTanggal(akunDipilih!.tanggalSaldoAwal)})</p>
                    )}
                  </div>
                  {jenis === "transfer" && (
                    <>
                      <div>
                        <label className="label-field">Ke akun <span className="text-red-500">*</span></label>
                        <AkunSelect akun={akun} value={akunTujuanId} onChange={setAkunTujuanId} exclude={akunId} showSaldo />
                      </div>
                      <div>
                        <label className="label-field">Jumlah transfer <span className="text-red-500">*</span></label>
                        <RupiahInput value={jumlahTransfer} onChange={setJumlahTransfer} />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="label-field">{jenis === "pemasukan" ? "Diterima dari" : jenis === "pengeluaran" ? "Dibayarkan kepada" : "Pihak"}</label>
                    <input className="input-field" maxLength={150} value={pihak} onChange={(e) => setPihak(e.target.value)}
                      placeholder={jenis === "pemasukan" ? "Contoh: Jemaat, Kolom 3, Bpk. X" : jenis === "pengeluaran" ? "Contoh: PLN, Toko ABC" : ""} />
                  </div>
                  <div>
                    <label className="label-field">No. Referensi</label>
                    <input className="input-field" maxLength={100} value={referensi} onChange={(e) => setReferensi(e.target.value)} placeholder="No. nota / kwitansi / ref. bank" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label-field">Keterangan <span className="text-red-500">*</span></label>
                    <input className="input-field" maxLength={500} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} placeholder="Uraian singkat transaksi" />
                  </div>
                </div>
              )}
            </Card>

            {/* Rincian */}
            {jenis !== "transfer" && (
              <Card
                title="Rincian"
                action={!readOnly && (
                  <button onClick={() => setRows((r) => [...r, emptyRow()])} className="flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:bg-primary-50 px-3 py-1.5 rounded-lg">
                    <Plus className="w-4 h-4" /> Tambah baris
                  </button>
                )}
                bodyClassName="p-0"
              >
                {readOnly && record ? (
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-600"><tr><th className="text-left px-4 sm:px-6 py-2">Kategori</th><th className="text-left px-2 py-2">Uraian</th><th className="text-right px-4 sm:px-6 py-2">Jumlah</th></tr></thead>
                    <tbody className="divide-y divide-gray-100">
                      {record.rincian.map((r, i) => (
                        <tr key={i}>
                          <td className="px-4 sm:px-6 py-2.5"><span className="text-gray-400 mr-1.5">{r.kategoriKode}</span>{r.kategoriNama}</td>
                          <td className="px-2 py-2.5 text-gray-600">{r.uraian || "-"}</td>
                          <td className="px-4 sm:px-6 py-2.5 text-right tabular-nums">{formatRupiah(r.jumlah)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {rows.map((r, i) => (
                      <div key={r.uid} className="grid grid-cols-1 sm:grid-cols-12 gap-2 px-4 sm:px-6 py-3 items-start">
                        <div className="sm:col-span-5">
                          {i === 0 && <label className="label-field sm:hidden">Kategori</label>}
                          <KategoriSelect kategori={kategori} jenis={jenis} value={r.kategoriId} onChange={(v) => updateRow(r.uid, { kategoriId: v })} />
                        </div>
                        <input className="input-field sm:col-span-4" placeholder="Uraian (opsional)" maxLength={255} value={r.uraian} onChange={(e) => updateRow(r.uid, { uraian: e.target.value })} />
                        <div className="sm:col-span-3 flex gap-1">
                          <RupiahInput className="flex-1" value={r.jumlah} onChange={(v) => updateRow(r.uid, { jumlah: v })} />
                          <button
                            onClick={() => setRows((prev) => prev.filter((x) => x.uid !== r.uid))}
                            disabled={rows.length === 1}
                            className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30"
                            aria-label="Hapus baris"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-gray-50 rounded-b-xl">
                  <span className="text-sm font-semibold text-gray-700">Total</span>
                  <span className="text-lg font-bold tabular-nums">{formatRupiah(readOnly && record ? record.total : total)}</span>
                </div>
              </Card>
            )}

            {saldoKurang && (
              <Banner tone="amber" icon={<AlertTriangle className="w-5 h-5" />} title="Saldo akun tidak mencukupi">
                Saldo {akunDipilih!.nama} saat ini {formatRupiah(akunDipilih!.saldo)}. Posting akan ditolak kecuali "Izinkan saldo minus" diaktifkan di Pengaturan.
              </Banner>
            )}

            {/* Lampiran */}
            <LampiranCard record={record} />
          </div>

          {/* Sidebar kanan: ringkasan + riwayat */}
          <div className="space-y-4">
            <Card title="Ringkasan">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-gray-500">Jenis</span><JenisBadge jenis={jenis} /></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Total</span><span className="font-bold tabular-nums">{formatRupiah(readOnly && record ? record.total : total)}</span></div>
                <p className="text-xs italic text-gray-500 pt-1 border-t">{terbilang(readOnly && record ? record.total : total)} rupiah</p>
                {akunDipilih && !readOnly && (
                  <div className="flex justify-between gap-2 pt-1 border-t">
                    <span className="text-gray-500">Saldo {akunDipilih.nama}</span>
                    <span className="text-right">
                      <Money value={akunDipilih.saldo} />
                      {jenis !== "transfer" && total > 0 && (
                        <span className="block text-xs text-gray-500">
                          setelah: <Money value={akunDipilih.saldo + (jenis === "pemasukan" ? total : -total)} />
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            </Card>

            {record && (
              <Card title="Riwayat">
                <ol className="relative border-l border-gray-200 ml-1.5 space-y-4">
                  {record.log.map((l) => (
                    <li key={l.id} className="ml-4">
                      <span className="absolute -left-1.5 mt-1 w-3 h-3 rounded-full bg-primary-200 border-2 border-white" />
                      <p className="text-sm font-medium text-gray-800">{LOG_LABEL[l.aksi] ?? l.aksi}</p>
                      <p className="text-xs text-gray-500">{l.userName ?? "-"} · {formatDate(l.createdAt, true)}</p>
                      {l.catatan && <p className="text-xs text-gray-600 mt-0.5 whitespace-pre-line">{l.catatan}</p>}
                    </li>
                  ))}
                </ol>
              </Card>
            )}
          </div>
        </div>

        {/* Action bar */}
        <ActionBar>
          {!readOnly ? (
            <>
              {record && canManage && (
                <button onClick={() => setConfirm("hapus")} disabled={busy} className="mr-auto flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-50">
                  <Trash2 className="w-4 h-4" /> Hapus
                </button>
              )}
              <button onClick={() => doSave("draft")} disabled={busy} className="btn-outline flex items-center gap-2"><Save className="w-4 h-4" /> Simpan Draft</button>
              <button onClick={() => doSave("ajukan")} disabled={busy} className={`${canApprove ? "btn-outline" : "btn-primary"} flex items-center gap-2`}>
                <Send className="w-4 h-4" /> Ajukan
              </button>
              {canApprove && (
                <button onClick={() => doSave("posting")} disabled={busy} className="btn-primary flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> Simpan & Posting
                </button>
              )}
            </>
          ) : record?.status === "diajukan" && canApprove ? (
            <>
              <button onClick={() => setPrompt("tolak")} disabled={busy} className="flex items-center gap-2 px-5 py-2 rounded-lg font-semibold text-sm text-red-600 border-2 border-red-600 hover:bg-red-600 hover:text-white">
                <XCircle className="w-4 h-4" /> Kembalikan
              </button>
              <button onClick={() => setConfirm("posting")} disabled={busy} className="flex items-center gap-2 px-5 py-2 rounded-lg font-semibold text-sm text-white bg-green-600 hover:bg-green-700">
                <CheckCircle2 className="w-4 h-4" /> Posting
              </button>
            </>
          ) : record?.status === "posted" && canApprove && !record.periodeTertutup ? (
            <button onClick={() => setPrompt("batal")} disabled={busy} className="flex items-center gap-2 px-5 py-2 rounded-lg font-semibold text-sm text-red-600 hover:bg-red-50">
              <Ban className="w-4 h-4" /> Batalkan Transaksi
            </button>
          ) : null}
        </ActionBar>
      </div>

      {/* Bukti kas untuk dicetak */}
      {record?.status === "posted" && <VoucherPrint record={record} />}

      <ConfirmDialog
        open={confirm === "posting"}
        variant="warning"
        title="Posting transaksi?"
        message={`Transaksi ${formatRupiah(readOnly && record ? record.total : total)} akan diberi nomor bukti dan masuk ke saldo & laporan. Setelah posting, koreksi hanya bisa lewat pembatalan.`}
        confirmLabel="Posting"
        onConfirm={confirmPosting}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "hapus"}
        title="Hapus transaksi?"
        message="Draft transaksi beserta lampirannya akan dihapus permanen."
        onConfirm={() => { setConfirm(null); action.mutate({ type: "hapus" }); }}
        onCancel={() => setConfirm(null)}
      />
      {prompt === "tolak" && (
        <PromptDialog
          title="Kembalikan untuk revisi"
          label="Catatan untuk penginput"
          placeholder="Contoh: Lampirkan nota pembelian"
          confirmLabel="Kembalikan"
          pending={action.isPending}
          onSubmit={(text) => action.mutate({ type: "tolak", text })}
          onCancel={() => setPrompt(null)}
        />
      )}
      {prompt === "batal" && (
        <PromptDialog
          title="Batalkan transaksi"
          message="Transaksi tetap tercatat dengan status Dibatalkan (nomor bukti tidak dipakai ulang) dan tidak lagi dihitung dalam saldo maupun laporan."
          label="Alasan pembatalan"
          placeholder="Contoh: Salah input nominal, diganti BKK/2026/11/0004"
          confirmLabel="Batalkan Transaksi"
          pending={action.isPending}
          onSubmit={(text) => action.mutate({ type: "batal", text })}
          onCancel={() => setPrompt(null)}
        />
      )}
    </>
  );
}

// ─── Bagian kecil ────────────────────────────────────────────────────────────

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <p className="text-gray-500">{label}</p>
    <div className="font-medium text-gray-800 break-words">{children || "-"}</div>
  </div>
);

function Banner({ tone, icon, title, children }: { tone: "red" | "amber" | "gray" | "blue"; icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  const cls = {
    red: "border-red-200 bg-red-50 text-red-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    gray: "border-gray-200 bg-gray-50 text-gray-700",
    blue: "border-blue-200 bg-blue-50 text-blue-800",
  }[tone];
  return (
    <div className={`flex gap-3 rounded-xl border p-4 ${cls}`}>
      <span className="flex-shrink-0 mt-0.5">{icon}</span>
      <div className="text-sm">
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-0.5 whitespace-pre-line opacity-90">{children}</div>}
      </div>
    </div>
  );
}

function ActionBar({ children }: { children: React.ReactNode }) {
  const kosong = !children || (Array.isArray(children) && children.every((c) => !c));
  if (kosong) return null;
  return (
    <div className="sticky bottom-4 z-30 bg-white rounded-xl border border-gray-200 shadow-lg">
      <div className="flex flex-wrap justify-end gap-3 p-3">{children}</div>
    </div>
  );
}

// ─── Lampiran ────────────────────────────────────────────────────────────────

function LampiranCard({ record }: { record: KeuTransaksi | null }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const canManage = hasPermission("keuangan.manage");
  const bisaTambah = !!record && canManage && record.status !== "batal";
  const bisaHapus = !!record && canManage && isEditable(record.status);

  const hapus = useMutation({
    mutationFn: (id: number) => keuanganApi.deleteLampiran(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["keuangan", "transaksi"] });
      toast.success("Lampiran dihapus");
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length || !record) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const { namaFile, dataUrl } = await siapkanLampiran(file);
        await keuanganApi.uploadLampiran(record.id, namaFile, dataUrl);
      }
      toast.success("Lampiran diunggah");
      qc.invalidateQueries({ queryKey: ["keuangan", "transaksi"] });
    } catch (err) {
      toast.error(err instanceof Error && !("response" in err) ? err.message : getApiError(err, "Gagal mengunggah"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Card
      title={<span className="flex items-center gap-2"><Paperclip className="w-4 h-4" /> Lampiran bukti</span>}
      action={bisaTambah && (
        <>
          <input ref={inputRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
          <button onClick={() => inputRef.current?.click()} disabled={uploading} className="flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:bg-primary-50 px-3 py-1.5 rounded-lg disabled:opacity-50">
            <Upload className="w-4 h-4" /> {uploading ? "Mengunggah..." : "Unggah"}
          </button>
        </>
      )}
    >
      {!record ? (
        <p className="text-sm text-gray-400">Simpan transaksi dulu untuk menambahkan foto nota / kwitansi.</p>
      ) : record.lampiran.length === 0 ? (
        <p className="text-sm text-gray-400">Belum ada lampiran. Foto nota otomatis diperkecil; PDF maks 2 MB.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {record.lampiran.map((l) => (
            <LampiranItem key={l.id} item={l} onDelete={bisaHapus ? () => hapus.mutate(l.id) : undefined} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// Lampiran butuh header Authorization, jadi diambil sebagai blob lalu ditampilkan lewat object URL
function LampiranItem({ item, onDelete }: { item: KeuLampiran; onDelete?: () => void }) {
  const isImage = item.mimeType.startsWith("image/");
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let aktif = true;
    let dibuat: string | undefined;
    keuanganApi.lampiranBlob(item.id).then((r) => {
      dibuat = URL.createObjectURL(r.data);
      if (aktif) setUrl(dibuat);
      else URL.revokeObjectURL(dibuat);
    }).catch(() => {});
    return () => {
      aktif = false;
      if (dibuat) URL.revokeObjectURL(dibuat);
    };
  }, [item.id]);

  return (
    <li className="group relative rounded-lg border border-gray-200 overflow-hidden">
      <a href={url} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-gray-50 flex items-center justify-center" title={item.namaFile}>
        {isImage && url ? <img src={url} alt={item.namaFile} className="w-full h-full object-cover" /> : <FileText className="w-10 h-10 text-gray-400" />}
      </a>
      <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-xs">
        <span className="truncate text-gray-700" title={item.namaFile}>{item.namaFile}</span>
        <span className="flex items-center gap-1 flex-shrink-0">
          {url && <a href={url} target="_blank" rel="noreferrer" className="p-1 text-gray-400 hover:text-gray-700" aria-label="Buka"><ExternalLink className="w-3.5 h-3.5" /></a>}
          {onDelete && <button onClick={onDelete} className="p-1 text-red-500 hover:bg-red-50 rounded" aria-label={`Hapus ${item.namaFile}`}><Trash2 className="w-3.5 h-3.5" /></button>}
        </span>
      </div>
    </li>
  );
}

// ─── Cetak bukti kas ─────────────────────────────────────────────────────────

function VoucherPrint({ record }: { record: KeuTransaksi }) {
  const meta = JENIS_META[record.jenis];
  const ttd = useMemo(
    () =>
      record.jenis === "pemasukan"
        ? ["Dibuat oleh", "Bendahara", "Penyetor"]
        : record.jenis === "pengeluaran"
          ? ["Dibuat oleh", "Disetujui (Bendahara)", "Penerima"]
          : ["Dibuat oleh", "Disetujui (Bendahara)", "Mengetahui"],
    [record.jenis]
  );
  return (
    <div className="hidden print:block text-sm text-black">
      <PrintHeader title={meta.bukti.toUpperCase()} subtitle={`No. ${record.nomor}`} />
      <table className="w-full mb-4">
        <tbody>
          <tr><td className="py-1 w-44">Tanggal</td><td>: {formatHariTanggal(record.tanggal)}</td></tr>
          <tr><td className="py-1">{record.jenis === "transfer" ? "Dari akun" : "Akun"}</td><td>: {record.akunKode} — {record.akunNama}</td></tr>
          {record.jenis === "transfer" && <tr><td className="py-1">Ke akun</td><td>: {record.akunTujuanKode} — {record.akunTujuanNama}</td></tr>}
          <tr><td className="py-1">{record.jenis === "pemasukan" ? "Diterima dari" : "Dibayarkan kepada"}</td><td>: {record.pihak ?? "-"}</td></tr>
          <tr><td className="py-1">Keterangan</td><td>: {record.keterangan}</td></tr>
          {record.referensi && <tr><td className="py-1">No. Referensi</td><td>: {record.referensi}</td></tr>}
        </tbody>
      </table>
      {record.jenis !== "transfer" && (
        <table className="w-full border border-black border-collapse mb-2">
          <thead>
            <tr className="bg-gray-100"><th className="border border-black px-2 py-1 text-left w-10">No</th><th className="border border-black px-2 py-1 text-left">Kode</th><th className="border border-black px-2 py-1 text-left">Uraian</th><th className="border border-black px-2 py-1 text-right">Jumlah</th></tr>
          </thead>
          <tbody>
            {record.rincian.map((r, i) => (
              <tr key={i}>
                <td className="border border-black px-2 py-1">{i + 1}</td>
                <td className="border border-black px-2 py-1">{r.kategoriKode}</td>
                <td className="border border-black px-2 py-1">{r.kategoriNama}{r.uraian ? ` — ${r.uraian}` : ""}</td>
                <td className="border border-black px-2 py-1 text-right tabular-nums">{formatRupiah(r.jumlah)}</td>
              </tr>
            ))}
            <tr className="font-bold"><td colSpan={3} className="border border-black px-2 py-1 text-right">TOTAL</td><td className="border border-black px-2 py-1 text-right tabular-nums">{formatRupiah(record.total)}</td></tr>
          </tbody>
        </table>
      )}
      {record.jenis === "transfer" && <p className="font-bold text-lg mb-2">Jumlah: {formatRupiah(record.total)}</p>}
      <p className="italic mb-8">Terbilang: {terbilang(record.total)} rupiah</p>
      <div className="grid grid-cols-3 gap-6 text-center">
        {ttd.map((t, i) => (
          <div key={t}>
            <p>{t}</p>
            <div className="h-20" />
            <p className="border-t border-black pt-1">{i === 0 ? record.createdByName ?? "" : i === 1 ? record.postedByName ?? "" : " "}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500 mt-6">Diposting {formatDate(record.postedAt, true)} · dicetak {formatDate(new Date().toISOString(), true)}</p>
    </div>
  );
}
