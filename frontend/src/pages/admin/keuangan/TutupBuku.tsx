import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AlertCircle, CheckCircle2, ChevronDown, Lock, LockOpen } from "lucide-react";
import { keuanganApi, getApiError, type KeuPeriodeBulan } from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatDate, formatRupiah } from "../../../lib/format";
import { LOG_LABEL } from "../../../lib/keuangan";
import { Card, Empty, KeuShell, Loading, PageHeader, PromptDialog } from "../../../components/keuangan/ui";

const tahunIni = new Date().getFullYear();
const TAHUN_OPSI = Array.from({ length: 6 }, (_, i) => tahunIni - i);

export default function KeuanganTutupBuku() {
  const qc = useQueryClient();
  const canTutup = hasPermission("keuangan.tutup_buku");
  const [tahun, setTahun] = useState(tahunIni);
  const [dialog, setDialog] = useState<{ mode: "tutup" | "buka"; bulan: KeuPeriodeBulan } | null>(null);
  const [lihat, setLihat] = useState<number | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "periode", tahun],
    queryFn: () => keuanganApi.periode(tahun).then((r) => r.data),
  });
  const log = useQuery({ queryKey: ["keuangan", "log"], queryFn: () => keuanganApi.log(30).then((r) => r.data) });

  const aksi = useMutation({
    mutationFn: ({ mode, bulan, catatan }: { mode: "tutup" | "buka"; bulan: number; catatan: string }) =>
      mode === "tutup" ? keuanganApi.tutupPeriode(tahun, bulan, catatan || null) : keuanganApi.bukaPeriode(tahun, bulan, catatan),
    onSuccess: (_, v) => {
      toast.success(v.mode === "tutup" ? "Periode ditutup" : "Periode dibuka kembali");
      setDialog(null);
      qc.invalidateQueries({ queryKey: ["keuangan"] });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  const now = new Date();
  const sudahLewat = (b: number) => tahun < now.getFullYear() || (tahun === now.getFullYear() && b < now.getMonth() + 1);

  return (
    <KeuShell>
      <PageHeader
        title="Tutup Buku"
        subtitle="Kunci transaksi per bulan setelah direkonsiliasi. Saldo setiap akun disimpan sebagai arsip saat penutupan."
        actions={
          <select className="input-field w-auto" value={tahun} onChange={(e) => setTahun(Number(e.target.value))} aria-label="Tahun">
            {TAHUN_OPSI.map((t) => <option key={t} value={t}>Tahun {t}</option>)}
          </select>
        }
      />

      {isLoading ? <Loading /> : isError || !data ? <Card><Empty text="Gagal memuat periode" /></Card> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {data.bulan.map((b) => {
            const tutup = !!b.ditutup;
            const bisaTutup = !tutup && sudahLewat(b.bulan);
            return (
              <div key={b.bulan} className={`bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3 ${tutup ? "ring-1 ring-green-200" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-800">{b.nama} {tahun}</p>
                    <p className="text-xs text-gray-500">{b.transaksiPosted} transaksi posted</p>
                  </div>
                  {tutup ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700"><Lock className="w-3 h-3" /> Ditutup</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600"><LockOpen className="w-3 h-3" /> Terbuka</span>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div><dt className="text-xs text-gray-500">Masuk</dt><dd className="tabular-nums font-medium">{formatRupiah(b.masuk)}</dd></div>
                  <div><dt className="text-xs text-gray-500">Keluar</dt><dd className="tabular-nums font-medium">{formatRupiah(b.keluar)}</dd></div>
                </dl>
                {b.transaksiPending > 0 && !tutup && (
                  <Link to={`/admin/keuangan/transaksi?status=perlu_tindakan&dari=${tahun}-${String(b.bulan).padStart(2, "0")}-01&sampai=${tahun}-${String(b.bulan).padStart(2, "0")}-${new Date(tahun, b.bulan, 0).getDate()}`}
                    className="flex items-center gap-1.5 text-xs text-amber-700 hover:underline">
                    <AlertCircle className="w-3.5 h-3.5" /> {b.transaksiPending} transaksi belum selesai (draft/diajukan/ditolak)
                  </Link>
                )}
                {tutup && (
                  <div className="text-xs text-gray-500">
                    <p>Ditutup {formatDate(b.ditutup!.at, true)}{b.ditutup!.oleh ? ` oleh ${b.ditutup!.oleh}` : ""}</p>
                    {b.ditutup!.catatan && <p className="italic">“{b.ditutup!.catatan}”</p>}
                    <button onClick={() => setLihat(lihat === b.bulan ? null : b.bulan)} className="mt-1 inline-flex items-center gap-1 text-primary-700 font-medium hover:underline">
                      Saldo saat ditutup <ChevronDown className={`w-3 h-3 transition-transform ${lihat === b.bulan ? "rotate-180" : ""}`} />
                    </button>
                    {lihat === b.bulan && (
                      <ul className="mt-2 space-y-1 border-t pt-2">
                        {b.ditutup!.saldo.map((s) => (
                          <li key={s.akunId} className="flex justify-between gap-2"><span>{s.kode} {s.nama}</span><span className="tabular-nums text-gray-700">{formatRupiah(s.saldo)}</span></li>
                        ))}
                        <li className="flex justify-between gap-2 font-semibold text-gray-700 border-t pt-1">
                          <span>Total</span><span className="tabular-nums">{formatRupiah(b.ditutup!.saldo.reduce((x, s) => x + s.saldo, 0))}</span>
                        </li>
                      </ul>
                    )}
                  </div>
                )}
                {canTutup && (
                  <div className="mt-auto pt-1">
                    {tutup ? (
                      <button onClick={() => setDialog({ mode: "buka", bulan: b })} className="w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50">
                        <LockOpen className="w-4 h-4" /> Buka kembali
                      </button>
                    ) : (
                      <button
                        onClick={() => setDialog({ mode: "tutup", bulan: b })}
                        disabled={!bisaTutup || b.transaksiPending > 0}
                        title={!sudahLewat(b.bulan) ? "Bulan belum berakhir" : b.transaksiPending > 0 ? "Selesaikan transaksi yang tertunda dulu" : undefined}
                        className="w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-sm font-semibold text-white bg-primary-700 hover:bg-primary-800 disabled:bg-gray-200 disabled:text-gray-400"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Tutup buku
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Card title="Aktivitas master & periode terakhir" bodyClassName="p-0">
        {log.isLoading ? <Loading /> : !log.data?.length ? <Empty text="Belum ada aktivitas" /> : (
          <ul className="divide-y divide-gray-100">
            {log.data.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 sm:px-6 py-2.5 text-sm">
                <span className="font-medium text-gray-800">{LOG_LABEL[l.aksi] ?? l.aksi}</span>
                <span className="text-gray-600 flex-1 min-w-0">{l.catatan}</span>
                <span className="text-xs text-gray-400 whitespace-nowrap">{l.userName ?? "-"} · {formatDate(l.createdAt, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {dialog?.mode === "tutup" && (
        <PromptDialog
          title={`Tutup buku ${dialog.bulan.nama} ${tahun}?`}
          message="Setelah ditutup, transaksi bertanggal di bulan ini tidak bisa ditambah, diubah, diposting, atau dibatalkan sampai periodenya dibuka kembali."
          label="Catatan (opsional)"
          placeholder="Contoh: Sudah dicocokkan dengan rekening koran"
          confirmLabel="Tutup Buku"
          danger={false}
          required={false}
          pending={aksi.isPending}
          onSubmit={(catatan) => aksi.mutate({ mode: "tutup", bulan: dialog.bulan.bulan, catatan })}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.mode === "buka" && (
        <PromptDialog
          title={`Buka kembali ${dialog.bulan.nama} ${tahun}?`}
          message="Arsip saldo penutupan akan dihapus dan transaksi di bulan ini bisa diubah lagi. Tindakan ini dicatat di log."
          label="Alasan membuka periode"
          placeholder="Contoh: Koreksi salah input BKK"
          confirmLabel="Buka Periode"
          pending={aksi.isPending}
          onSubmit={(catatan) => aksi.mutate({ mode: "buka", bulan: dialog.bulan.bulan, catatan })}
          onCancel={() => setDialog(null)}
        />
      )}
    </KeuShell>
  );
}
