import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { BarChart3, CopyPlus, Save, Undo2 } from "lucide-react";
import RupiahInput from "../../../components/RupiahInput";
import { keuanganApi, getApiError, type KeuKategori } from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatRupiah } from "../../../lib/format";
import { barisPohon, indentStyle } from "../../../lib/keuangan";
import { Card, Empty, KeuShell, Loading, PageHeader } from "../../../components/keuangan/ui";

const tahunIni = new Date().getFullYear();
const TAHUN_OPSI = Array.from({ length: 6 }, (_, i) => tahunIni + 1 - i);

type Nilai = { jumlah: number; keterangan: string };

export default function KeuanganAnggaran() {
  const [tahun, setTahun] = useState(tahunIni);
  const kategori = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });
  const anggaran = useQuery({ queryKey: ["keuangan", "anggaran", tahun], queryFn: () => keuanganApi.anggaran(tahun).then((r) => r.data) });

  return (
    <KeuShell>
      <PageHeader
        title="Anggaran (RAPB)"
        subtitle="Rencana anggaran pendapatan & belanja per pos, dipakai di laporan realisasi"
        actions={
          <>
            <select className="input-field w-auto" value={tahun} onChange={(e) => setTahun(Number(e.target.value))} aria-label="Tahun anggaran">
              {TAHUN_OPSI.map((t) => <option key={t} value={t}>Tahun {t}</option>)}
            </select>
            <Link to="/admin/keuangan/laporan?tab=anggaran" className="btn-outline py-1.5 px-4 flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Realisasi</Link>
          </>
        }
      />
      {kategori.isLoading || anggaran.isLoading ? (
        <Loading />
      ) : kategori.isError || anggaran.isError ? (
        <Card><Empty text="Gagal memuat anggaran" /></Card>
      ) : (
        <Editor
          key={`${tahun}-${anggaran.dataUpdatedAt}`}
          tahun={tahun}
          kategori={kategori.data!}
          awal={anggaran.data!.items}
        />
      )}
    </KeuShell>
  );
}

function Editor({ tahun, kategori, awal }: { tahun: number; kategori: KeuKategori[]; awal: { kategoriId: number; jumlah: number; keterangan: string | null }[] }) {
  const qc = useQueryClient();
  const canEdit = hasPermission("keuangan.master");
  const initial = useMemo(() => {
    const m: Record<number, Nilai> = {};
    awal.forEach((a) => (m[a.kategoriId] = { jumlah: a.jumlah, keterangan: a.keterangan ?? "" }));
    return m;
  }, [awal]);
  const [nilai, setNilai] = useState<Record<number, Nilai>>(initial);
  const [salinOpen, setSalinOpen] = useState(false);

  // Pos yang tampil: aktif, atau sudah punya anggaran di tahun ini
  const pos = kategori.filter((k) => !k.isGroup && (k.isActive || initial[k.id]));
  const dirty = pos.some((k) => {
    const a = initial[k.id] ?? { jumlah: 0, keterangan: "" };
    const b = nilai[k.id] ?? { jumlah: 0, keterangan: "" };
    return a.jumlah !== b.jumlah || a.keterangan !== b.keterangan;
  });

  const set = (id: number, patch: Partial<Nilai>) =>
    setNilai((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { jumlah: 0, keterangan: "" }), ...patch } }));

  const total = (jenis: "pemasukan" | "pengeluaran") =>
    pos.filter((k) => k.jenis === jenis).reduce((s, k) => s + (nilai[k.id]?.jumlah ?? 0), 0);
  const totalMasuk = total("pemasukan");
  const totalKeluar = total("pengeluaran");

  const simpan = useMutation({
    mutationFn: () =>
      keuanganApi.simpanAnggaran(
        tahun,
        pos.map((k) => ({ kategoriId: k.id, jumlah: nilai[k.id]?.jumlah ?? 0, keterangan: nilai[k.id]?.keterangan.trim() || null }))
      ),
    onSuccess: () => {
      toast.success("Anggaran disimpan");
      qc.invalidateQueries({ queryKey: ["keuangan"] });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <TotalTile label="Rencana pendapatan" value={totalMasuk} />
        <TotalTile label="Rencana belanja" value={totalKeluar} />
        <TotalTile label={totalMasuk - totalKeluar >= 0 ? "Surplus rencana" : "Defisit rencana"} value={totalMasuk - totalKeluar} tone={totalMasuk - totalKeluar < 0 ? "text-red-600" : "text-green-700"} />
      </div>

      {(["pengeluaran", "pemasukan"] as const).map((jenis) => {
        const grup = kategori.filter((k) => k.isGroup && k.jenis === jenis);
        const baris = barisPohon(grup, pos.filter((k) => k.jenis === jenis)).filter((b) => b.tipe !== "jumlah");
        // Subtotal grup = semua pos di bawahnya (semua tingkat)
        const totalGrup = (id: number): number =>
          kategori.filter((k) => k.parentId === id).reduce((s, k) => s + (k.isGroup ? totalGrup(k.id) : nilai[k.id]?.jumlah ?? 0), 0);
        return (
          <Card
            key={jenis}
            title={jenis === "pemasukan" ? "Anggaran Pendapatan" : "Anggaran Belanja"}
            action={<span className="text-sm font-semibold tabular-nums">{formatRupiah(jenis === "pemasukan" ? totalMasuk : totalKeluar)}</span>}
            bodyClassName="p-0"
          >
            {baris.map((b) =>
              b.tipe === "grup" ? (
                <div
                  key={`g${b.grup.id}`}
                  className={`flex items-center justify-between gap-3 pr-4 sm:pr-6 py-2 border-t text-sm font-semibold text-primary-800 ${b.level === 0 ? "border-gray-300 bg-gray-100/80 uppercase text-xs tracking-wide" : "border-gray-100 bg-gray-50/60"}`}
                  style={indentStyle(b.level)}
                >
                  <span><span className="text-gray-400 font-normal mr-1.5">{b.grup.kode}</span>{b.grup.nama}</span>
                  <span className="tabular-nums normal-case">{formatRupiah(totalGrup(b.grup.id))}</span>
                </div>
              ) : b.tipe === "item" ? (
                <div key={b.item.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pr-4 sm:pr-6 py-1.5 border-t border-gray-50">
                  <div className="sm:col-span-5 text-sm" style={indentStyle(b.level)}>
                    <span className="text-gray-400 mr-1.5">{b.item.kode}</span>{b.item.nama}
                    {!b.item.isActive && <span className="ml-1 text-xs text-gray-400">[nonaktif]</span>}
                  </div>
                  {canEdit ? (
                    <>
                      <RupiahInput className="sm:col-span-3" value={nilai[b.item.id]?.jumlah || null} onChange={(v) => set(b.item.id, { jumlah: v ?? 0 })} placeholder="0" />
                      <input className="input-field sm:col-span-4" placeholder="Catatan / rincian hitungan (opsional)" maxLength={500}
                        value={nilai[b.item.id]?.keterangan ?? ""} onChange={(e) => set(b.item.id, { keterangan: e.target.value })} />
                    </>
                  ) : (
                    <>
                      <span className="sm:col-span-3 text-sm tabular-nums font-medium">{formatRupiah(nilai[b.item.id]?.jumlah ?? 0)}</span>
                      <span className="sm:col-span-4 text-sm text-gray-500">{nilai[b.item.id]?.keterangan}</span>
                    </>
                  )}
                </div>
              ) : null
            )}
          </Card>
        );
      })}

      {canEdit && (
        <div className="sticky bottom-4 z-30 bg-white rounded-xl border border-gray-200 shadow-lg p-3 flex flex-wrap items-center justify-end gap-3">
          <button onClick={() => setSalinOpen(true)} className="mr-auto flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-primary-700 hover:bg-primary-50">
            <CopyPlus className="w-4 h-4" /> Salin dari tahun lain
          </button>
          {dirty && <span className="text-sm text-amber-700">Ada perubahan belum disimpan</span>}
          <button onClick={() => setNilai(initial)} disabled={!dirty || simpan.isPending} className="btn-outline flex items-center gap-2 disabled:opacity-50"><Undo2 className="w-4 h-4" /> Batal</button>
          <button onClick={() => simpan.mutate()} disabled={!dirty || simpan.isPending} className="btn-primary flex items-center gap-2 disabled:opacity-50">
            <Save className="w-4 h-4" /> {simpan.isPending ? "Menyimpan..." : "Simpan Anggaran"}
          </button>
        </div>
      )}

      {salinOpen && <SalinDialog keTahun={tahun} onClose={() => setSalinOpen(false)} />}
    </>
  );
}

const TotalTile = ({ label, value, tone = "" }: { label: string; value: number; tone?: string }) => (
  <div className="bg-white rounded-xl shadow-sm p-4">
    <p className="text-sm text-gray-500">{label}</p>
    <p className={`text-xl font-bold tabular-nums ${tone}`}>{formatRupiah(Math.abs(value))}</p>
  </div>
);

function SalinDialog({ keTahun, onClose }: { keTahun: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [dariTahun, setDariTahun] = useState(keTahun - 1);
  const [persen, setPersen] = useState("0");
  const [timpa, setTimpa] = useState(false);
  const salin = useMutation({
    mutationFn: () => keuanganApi.salinAnggaran({ dariTahun, keTahun, persen: Number(persen) || 0, timpa }),
    onSuccess: ({ data }) => {
      toast.success(data.message);
      qc.invalidateQueries({ queryKey: ["keuangan"] });
      onClose();
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-gray-800">Salin anggaran ke tahun {keTahun}</h3>
        <div>
          <label className="label-field">Dari tahun</label>
          <select className="input-field" value={dariTahun} onChange={(e) => setDariTahun(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, i) => keTahun - 1 - i).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="label-field">Penyesuaian (%)</label>
          <input type="number" className="input-field" value={persen} min={-100} max={1000} step={0.5} onChange={(e) => setPersen(e.target.value)} />
          <p className="text-xs text-gray-500 mt-1">Contoh 10 = naik 10%. Hasil dibulatkan ke ribuan.</p>
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-0.5" checked={timpa} onChange={(e) => setTimpa(e.target.checked)} />
          Timpa pos yang sudah punya anggaran di tahun {keTahun}
        </label>
        <div className="flex gap-3 pt-2">
          <button onClick={onClose} className="flex-1 btn-outline">Batal</button>
          <button onClick={() => salin.mutate()} disabled={salin.isPending} className="flex-1 btn-primary disabled:opacity-50">{salin.isPending ? "Menyalin..." : "Salin"}</button>
        </div>
      </div>
    </div>
  );
}
