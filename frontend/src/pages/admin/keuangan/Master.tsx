import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Banknote, Building2, ChevronRight, FolderPlus, Pencil, Plus, Save, Smartphone, Trash2, X } from "lucide-react";
import ConfirmDialog from "../../../components/ConfirmDialog";
import RupiahInput from "../../../components/RupiahInput";
import {
  keuanganApi, getApiError,
  type KeuAkun, type KeuAkunPayload, type KeuKategori, type KeuKategoriPayload, type KeuMappingItem, type KeuPengaturan, type KeuPengaturanKey, type TipeAkun, type Aktivitas,
} from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatDate, formatRupiah } from "../../../lib/format";
import { AKTIVITAS_LABEL, TIPE_AKUN_LABEL, indentStyle } from "../../../lib/keuangan";
import { AkunSelect, Card, Empty, KategoriSelect, KeuShell, Loading, PageHeader, Tabs } from "../../../components/keuangan/ui";

type Tab = "akun" | "kategori" | "pengaturan";
const TABS: { key: Tab; label: string }[] = [
  { key: "akun", label: "Akun Kas & Bank" },
  { key: "kategori", label: "Kategori (Bagan Akun)" },
  { key: "pengaturan", label: "Pengaturan & Integrasi" },
];

const TIPE_ICON: Record<TipeAkun, React.ReactNode> = {
  kas: <Banknote className="w-5 h-5" />,
  bank: <Building2 className="w-5 h-5" />,
  ewallet: <Smartphone className="w-5 h-5" />,
};

export default function KeuanganMaster() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "akun") as Tab;
  const canMaster = hasPermission("keuangan.master");

  return (
    <KeuShell>
      <PageHeader title="Master & Pengaturan Keuangan" subtitle={canMaster ? undefined : "Mode lihat saja — perubahan butuh hak akses Master Keuangan"} />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={TABS} />
      {tab === "akun" && <AkunTab canEdit={canMaster} />}
      {tab === "kategori" && <KategoriTab canEdit={canMaster} />}
      {tab === "pengaturan" && <PengaturanTab canEdit={canMaster} />}
    </KeuShell>
  );
}

function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100" aria-label="Tutup"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">{children}</div>
        <div className="flex gap-3 px-6 py-4 border-t">{footer}</div>
      </div>
    </div>
  );
}

const useInvalidate = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["keuangan"] });
};

// ─── Akun ────────────────────────────────────────────────────────────────────

const AKUN_KOSONG: KeuAkunPayload = {
  kode: "", nama: "", tipe: "bank", namaBank: null, nomorRekening: null, atasNama: null,
  saldoAwal: 0, tanggalSaldoAwal: `${new Date().getFullYear()}-01-01`, keterangan: null, displayOrder: 0, isActive: true,
};

function AkunTab({ canEdit }: { canEdit: boolean }) {
  const invalidate = useInvalidate();
  const { data, isLoading } = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const [edit, setEdit] = useState<{ id: number | null; form: KeuAkunPayload } | null>(null);
  const [hapus, setHapus] = useState<KeuAkun | null>(null);

  const simpan = useMutation({
    mutationFn: () => (edit!.id ? keuanganApi.updateAkun(edit!.id, edit!.form) : keuanganApi.createAkun(edit!.form)),
    onSuccess: () => { toast.success("Akun disimpan"); setEdit(null); invalidate(); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const del = useMutation({
    mutationFn: (id: number) => keuanganApi.deleteAkun(id),
    onSuccess: () => { toast.success("Akun dihapus"); invalidate(); },
    onError: (err) => toast.error(getApiError(err)),
  });

  const f = edit?.form;
  const setF = (patch: Partial<KeuAkunPayload>) => setEdit((e) => e && { ...e, form: { ...e.form, ...patch } });
  const total = (data ?? []).filter((a) => a.isActive).reduce((s, a) => s + a.saldo, 0);

  if (isLoading) return <Loading />;
  return (
    <>
      <Card
        title={<span>Akun aktif · total saldo <span className="tabular-nums">{formatRupiah(total)}</span></span>}
        action={canEdit && (
          <button onClick={() => setEdit({ id: null, form: { ...AKUN_KOSONG } })} className="btn-primary py-1.5 px-4 flex items-center gap-2"><Plus className="w-4 h-4" /> Tambah Akun</button>
        )}
        bodyClassName="p-0"
      >
        {!data?.length ? <Empty text="Belum ada akun" /> : (
          <ul className="divide-y divide-gray-100">
            {data.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-center gap-4 px-4 sm:px-6 py-3 ${a.isActive ? "" : "opacity-60"}`}>
                <span className="p-2.5 rounded-lg bg-primary-50 text-primary-700">{TIPE_ICON[a.tipe]}</span>
                <div className="flex-1 min-w-[12rem]">
                  <p className="font-medium text-gray-800">
                    <span className="text-gray-400 mr-1.5">{a.kode}</span>{a.nama}
                    {!a.isActive && <span className="ml-2 text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">Nonaktif</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {TIPE_AKUN_LABEL[a.tipe]}
                    {a.namaBank && ` · ${a.namaBank}`}{a.nomorRekening && ` ${a.nomorRekening}`}{a.atasNama && ` a.n. ${a.atasNama}`}
                    {` · saldo awal ${formatRupiah(a.saldoAwal)} per ${formatDate(a.tanggalSaldoAwal)}`}
                  </p>
                </div>
                <div className="text-right">
                  <Link to={`/admin/keuangan/buku-kas?akunId=${a.id}`} className={`font-bold tabular-nums hover:underline ${a.saldo < 0 ? "text-red-600" : "text-gray-900"}`}>{formatRupiah(a.saldo)}</Link>
                  <p className="text-xs text-gray-500">{a.jumlahTransaksi} transaksi</p>
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    <button onClick={() => { const { id, saldo, jumlahTransaksi, ...rest } = a; void saldo; void jumlahTransaksi; setEdit({ id, form: rest }); }} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Ubah ${a.nama}`}><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => setHapus(a)} disabled={a.jumlahTransaksi > 0} title={a.jumlahTransaksi > 0 ? "Sudah ada transaksi, nonaktifkan saja" : "Hapus"} className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30" aria-label={`Hapus ${a.nama}`}><Trash2 className="w-4 h-4" /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {edit && f && (
        <Modal
          title={edit.id ? "Ubah Akun" : "Tambah Akun"}
          onClose={() => setEdit(null)}
          footer={<>
            <button onClick={() => setEdit(null)} className="flex-1 btn-outline">Batal</button>
            <button onClick={() => simpan.mutate()} disabled={simpan.isPending || !f.kode.trim() || !f.nama.trim()} className="flex-1 btn-primary disabled:opacity-50">{simpan.isPending ? "Menyimpan..." : "Simpan"}</button>
          </>}
        >
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-field">Kode *</label>
              <input className="input-field uppercase" maxLength={20} value={f.kode} onChange={(e) => setF({ kode: e.target.value })} placeholder="BANK-01" />
            </div>
            <div className="col-span-2">
              <label className="label-field">Nama akun *</label>
              <input className="input-field" maxLength={100} value={f.nama} onChange={(e) => setF({ nama: e.target.value })} placeholder="Rekening BRI Jemaat" />
            </div>
          </div>
          <div>
            <label className="label-field">Tipe</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(TIPE_AKUN_LABEL) as TipeAkun[]).map((t) => (
                <button key={t} type="button" onClick={() => setF({ tipe: t })}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg border text-sm ${f.tipe === t ? "border-primary-600 bg-primary-50 text-primary-800 font-semibold" : "border-gray-300 text-gray-600"}`}>
                  {TIPE_ICON[t]} {TIPE_AKUN_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          {f.tipe !== "kas" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-field">{f.tipe === "bank" ? "Nama bank" : "Penyedia"}</label>
                <input className="input-field" maxLength={100} value={f.namaBank ?? ""} onChange={(e) => setF({ namaBank: e.target.value })} placeholder={f.tipe === "bank" ? "BRI / BCA / Mandiri" : "GoPay / OVO / QRIS"} />
              </div>
              <div>
                <label className="label-field">{f.tipe === "bank" ? "No. rekening" : "No. akun"}</label>
                <input className="input-field" maxLength={50} value={f.nomorRekening ?? ""} onChange={(e) => setF({ nomorRekening: e.target.value })} />
              </div>
              <div className="col-span-2">
                <label className="label-field">Atas nama</label>
                <input className="input-field" maxLength={100} value={f.atasNama ?? ""} onChange={(e) => setF({ atasNama: e.target.value })} />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-field">Saldo awal</label>
              <RupiahInput value={f.saldoAwal} onChange={(v) => setF({ saldoAwal: v ?? 0 })} />
            </div>
            <div>
              <label className="label-field">Per tanggal</label>
              <input type="date" className="input-field" value={f.tanggalSaldoAwal} onChange={(e) => setF({ tanggalSaldoAwal: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-gray-500 -mt-2">Transaksi akun ini hanya boleh bertanggal sejak tanggal saldo awal.</p>
          <div className="grid grid-cols-3 gap-3 items-end">
            <div className="col-span-2">
              <label className="label-field">Keterangan</label>
              <input className="input-field" maxLength={1000} value={f.keterangan ?? ""} onChange={(e) => setF({ keterangan: e.target.value })} />
            </div>
            <div>
              <label className="label-field">Urutan</label>
              <input type="number" className="input-field" value={f.displayOrder} onChange={(e) => setF({ displayOrder: Number(e.target.value) || 0 })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ isActive: e.target.checked })} /> Akun aktif (bisa dipilih di transaksi baru)
          </label>
        </Modal>
      )}

      <ConfirmDialog
        open={!!hapus}
        title="Hapus akun?"
        message={`Akun "${hapus?.nama}" akan dihapus permanen.`}
        onConfirm={() => { del.mutate(hapus!.id); setHapus(null); }}
        onCancel={() => setHapus(null)}
      />
    </>
  );
}

// ─── Kategori ────────────────────────────────────────────────────────────────

function KategoriTab({ canEdit }: { canEdit: boolean }) {
  const invalidate = useInvalidate();
  const { data, isLoading } = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });
  const [jenis, setJenis] = useState<"pemasukan" | "pengeluaran">("pengeluaran");
  const [edit, setEdit] = useState<{ id: number | null; form: KeuKategoriPayload } | null>(null);
  const [hapus, setHapus] = useState<KeuKategori | null>(null);
  const [tertutup, setTertutup] = useState<Set<number>>(new Set());

  const simpan = useMutation({
    mutationFn: () => (edit!.id ? keuanganApi.updateKategori(edit!.id, edit!.form) : keuanganApi.createKategori(edit!.form)),
    onSuccess: () => { toast.success("Kategori disimpan"); setEdit(null); invalidate(); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const del = useMutation({
    mutationFn: (id: number) => keuanganApi.deleteKategori(id),
    onSuccess: () => { toast.success("Kategori dihapus"); invalidate(); },
    onError: (err) => toast.error(getApiError(err)),
  });

  if (isLoading || !data) return <Loading />;

  const urutKode = (a: KeuKategori, b: KeuKategori) => a.kode.localeCompare(b.kode, "id", { numeric: true });
  const list = data.filter((k) => k.jenis === jenis);
  const ids = new Set(list.map((k) => k.id));
  const anakDari = (id: number | null) =>
    list.filter((k) => (id == null ? k.parentId == null || !ids.has(k.parentId) : k.parentId === id)).sort(urutKode);
  // Kategori + seluruh turunannya: tidak boleh dipilih sebagai induknya sendiri
  const turunan = (id: number): number[] => [id, ...data.filter((k) => k.parentId === id).flatMap((k) => turunan(k.id))];
  const grupList = list.filter((k) => k.isGroup);
  const f = edit?.form;
  const setF = (patch: Partial<KeuKategoriPayload>) => setEdit((e) => e && { ...e, form: { ...e.form, ...patch } });

  // Saran kode: lanjutkan nomor terakhir saudaranya (1.3.05.23 -> 1.3.05.24); bidang baru -> N.0.00.00
  const kodeBerikutnya = (parent: KeuKategori | null) => {
    const saudara = anakDari(parent?.id ?? null).map((k) => k.kode);
    if (!parent) return `${Math.max(0, ...saudara.map((k) => parseInt(k) || 0)) + 1}.0.00.00`;
    const terakhir = saudara[saudara.length - 1];
    const m = terakhir?.match(/^(.*?)(\d+)[a-z]?$/i);
    if (m && !/\.00$/.test(terakhir)) return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0");
    return terakhir ? "" : `${parent.kode}.01`;
  };
  const baru = (parent: KeuKategori | null, isGroup: boolean) =>
    setEdit({
      id: null,
      form: { kode: kodeBerikutnya(parent), nama: "", jenis, aktivitas: parent?.aktivitas ?? "operasional", isGroup, parentId: parent?.id ?? null, keterangan: null, displayOrder: 0, isActive: true },
    });
  const ubah = (k: KeuKategori) => {
    const { id, jumlahPemakaian, ...rest } = k;
    void jumlahPemakaian;
    setEdit({ id, form: rest });
  };
  const toggle = (id: number) =>
    setTertutup((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const jumlahPos = (id: number): number => anakDari(id).reduce((s, k) => s + (k.isGroup ? jumlahPos(k.id) : 1), 0);

  const Simpul = ({ k, level }: { k: KeuKategori; level: number }) => {
    const anak = k.isGroup ? anakDari(k.id) : [];
    const tutup = tertutup.has(k.id);
    return (
      <>
        <div
          className={`flex items-center gap-2 pr-4 sm:pr-6 py-1.5 border-t border-gray-100 ${k.isGroup ? (level === 0 ? "bg-gray-100/80" : "bg-gray-50/60") : ""} ${k.isActive ? "" : "opacity-60"}`}
          style={indentStyle(level)}
        >
          {k.isGroup ? (
            <button onClick={() => toggle(k.id)} className="p-0.5 rounded text-gray-500 hover:bg-gray-200" aria-label={tutup ? "Buka" : "Tutup"} aria-expanded={!tutup}>
              <ChevronRight className={`w-4 h-4 transition-transform ${tutup ? "" : "rotate-90"}`} />
            </button>
          ) : (
            <span className="w-5" />
          )}
          <div className="flex-1 min-w-0">
            <p className={`text-sm ${k.isGroup ? `font-semibold text-primary-800 ${level === 0 ? "uppercase text-xs tracking-wide" : ""}` : "text-gray-800"}`}>
              <span className="text-gray-400 mr-1.5 font-normal normal-case">{k.kode}</span>{k.nama}
              {!k.isActive && <span className="ml-2 text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full font-normal normal-case">Nonaktif</span>}
              {k.isGroup && tutup && <span className="ml-2 text-xs text-gray-400 font-normal normal-case">{jumlahPos(k.id)} pos</span>}
            </p>
            {k.keterangan && <p className="text-xs text-gray-500 truncate">{k.keterangan}</p>}
          </div>
          <span className="hidden md:inline text-xs text-gray-500 w-24">{AKTIVITAS_LABEL[k.aktivitas]}</span>
          <span className="hidden sm:inline text-xs text-gray-400 w-20 text-right">{k.isGroup ? "" : `${k.jumlahPemakaian} dipakai`}</span>
          {canEdit && (
            <div className="flex gap-0.5">
              {k.isGroup && (
                <>
                  <button onClick={() => baru(k, false)} className="p-1.5 rounded-lg text-primary-700 hover:bg-primary-50" title="Tambah pos di grup ini"><Plus className="w-4 h-4" /></button>
                  <button onClick={() => baru(k, true)} className="p-1.5 rounded-lg text-primary-700 hover:bg-primary-50" title="Tambah sub-grup"><FolderPlus className="w-4 h-4" /></button>
                </>
              )}
              <button onClick={() => ubah(k)} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Ubah ${k.nama}`}><Pencil className="w-4 h-4" /></button>
              <button onClick={() => setHapus(k)} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50" aria-label={`Hapus ${k.nama}`}><Trash2 className="w-4 h-4" /></button>
            </div>
          )}
        </div>
        {!tutup && anak.map((a) => <Simpul key={a.id} k={a} level={level + 1} />)}
      </>
    );
  };

  const akar = anakDari(null);
  return (
    <>
      <Card
        title={
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm font-normal">
            {(["pengeluaran", "pemasukan"] as const).map((j) => (
              <button key={j} onClick={() => setJenis(j)} className={`px-4 py-1.5 font-medium ${jenis === j ? "bg-primary-700 text-white" : "text-gray-600 hover:bg-gray-50"}`}>
                {j === "pemasukan" ? "Pendapatan (Pemasukan)" : "Belanja (Pengeluaran)"}
              </button>
            ))}
          </div>
        }
        action={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setTertutup(new Set(grupList.map((g) => g.id)))} className="btn-outline py-1.5 px-3 text-sm">Lipat semua</button>
            <button onClick={() => setTertutup(new Set())} className="btn-outline py-1.5 px-3 text-sm">Buka semua</button>
            {canEdit && <button onClick={() => baru(null, true)} className="btn-primary py-1.5 px-4 flex items-center gap-2"><Plus className="w-4 h-4" /> Tambah Bidang</button>}
          </div>
        }
        bodyClassName="p-0"
      >
        <div className="-mt-px">
          {akar.map((k) => <Simpul key={k.id} k={k} level={0} />)}
          {!list.length && <Empty text="Belum ada kategori" />}
        </div>
      </Card>
      <p className="text-xs text-gray-500">
        Bagan akun mengikuti Mata Anggaran RAB: grup adalah judul (bidang/kelompok) dan bisa bertingkat, sedangkan pos adalah butir yang dipakai di transaksi dan anggaran.
        Aktivitas menentukan bagian di Laporan Arus Kas: Operasional (persembahan, honor, rutin), Investasi (pengadaan aset/pembangunan), Pendanaan (dana pembangunan, dana transit).
      </p>

      {edit && f && (
        <Modal
          title={`${edit.id ? "Ubah" : "Tambah"} ${f.isGroup ? "Grup" : "Pos"} ${f.jenis === "pemasukan" ? "Pendapatan" : "Belanja"}`}
          onClose={() => setEdit(null)}
          footer={<>
            <button onClick={() => setEdit(null)} className="flex-1 btn-outline">Batal</button>
            <button onClick={() => simpan.mutate()} disabled={simpan.isPending || !f.kode.trim() || !f.nama.trim()} className="flex-1 btn-primary disabled:opacity-50">{simpan.isPending ? "Menyimpan..." : "Simpan"}</button>
          </>}
        >
          <div className="grid grid-cols-2 gap-2">
            {([false, true] as const).map((g) => (
              <button key={String(g)} type="button" onClick={() => setF({ isGroup: g })}
                className={`py-2 rounded-lg border text-sm ${f.isGroup === g ? "border-primary-600 bg-primary-50 text-primary-800 font-semibold" : "border-gray-300 text-gray-600"}`}>
                {g ? "Grup (judul)" : "Pos (dipakai transaksi)"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-field">Kode MA *</label>
              <input className="input-field" maxLength={20} value={f.kode} onChange={(e) => setF({ kode: e.target.value })} placeholder="1.3.05.24" />
            </div>
            <div className="col-span-2">
              <label className="label-field">Nama *</label>
              <input className="input-field" maxLength={150} value={f.nama} onChange={(e) => setF({ nama: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label-field">Induk</label>
            <select className="input-field" value={f.parentId ?? ""} onChange={(e) => {
              const p = data.find((k) => k.id === Number(e.target.value));
              setF({ parentId: p?.id ?? null, aktivitas: p?.aktivitas ?? f.aktivitas });
            }}>
              <option value="">{f.isGroup ? "-- Tingkat teratas (bidang) --" : "-- Tanpa grup --"}</option>
              {data
                .filter((k) => k.isGroup && k.jenis === f.jenis && !(edit.id && turunan(edit.id).includes(k.id)))
                .sort(urutKode)
                .map((g) => <option key={g.id} value={g.id}>{g.kode} {g.nama}{g.isActive ? "" : " [nonaktif]"}</option>)}
            </select>
          </div>
          <div>
            <label className="label-field">Aktivitas arus kas</label>
            <select className="input-field" value={f.aktivitas} onChange={(e) => setF({ aktivitas: e.target.value as Aktivitas })}>
              {(Object.keys(AKTIVITAS_LABEL) as Aktivitas[]).map((a) => <option key={a} value={a}>{AKTIVITAS_LABEL[a]}</option>)}
            </select>
          </div>
          <div>
            <label className="label-field">Keterangan</label>
            <input className="input-field" maxLength={1000} value={f.keterangan ?? ""} onChange={(e) => setF({ keterangan: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ isActive: e.target.checked })} /> Aktif (bisa dipilih di transaksi baru)
          </label>
        </Modal>
      )}

      <ConfirmDialog
        open={!!hapus}
        title={`Hapus ${hapus?.isGroup ? "grup" : "pos"}?`}
        message={`"${hapus?.kode} ${hapus?.nama}" akan dihapus. Grup yang masih punya isi atau kategori yang sudah dipakai transaksi tidak bisa dihapus — nonaktifkan saja.`}
        onConfirm={() => { del.mutate(hapus!.id); setHapus(null); }}
        onCancel={() => setHapus(null)}
      />
    </>
  );
}

// ─── Pengaturan ──────────────────────────────────────────────────────────────

function PengaturanTab({ canEdit }: { canEdit: boolean }) {
  const akun = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const kategori = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });
  const pengaturan = useQuery({ queryKey: ["keuangan", "pengaturan"], queryFn: () => keuanganApi.pengaturan().then((r) => r.data) });

  if (akun.isLoading || kategori.isLoading || pengaturan.isLoading) return <Loading />;
  if (!akun.data || !kategori.data || !pengaturan.data) return <Card><Empty text="Gagal memuat pengaturan" /></Card>;
  return <PengaturanForm key={pengaturan.dataUpdatedAt} canEdit={canEdit} akun={akun.data} kategori={kategori.data} awal={pengaturan.data} />;
}

function PengaturanForm({ canEdit, akun, kategori, awal }: { canEdit: boolean; akun: KeuAkun[]; kategori: KeuKategori[]; awal: KeuPengaturan }) {
  const invalidate = useInvalidate();
  const [p, setP] = useState(awal.pengaturan);
  const [mapMasuk, setMapMasuk] = useState(awal.mapping.pemasukanLain);
  const [mapKeluar, setMapKeluar] = useState(awal.mapping.pengeluaran);

  const set = (k: KeuPengaturanKey, v: string | number | boolean | null) => setP((prev) => ({ ...prev, [k]: v == null ? null : String(v) }));
  const num = (k: KeuPengaturanKey) => (p[k] ? Number(p[k]) : null);

  const simpan = useMutation({
    mutationFn: () =>
      keuanganApi.simpanPengaturan({
        pengaturan: p,
        mapping: {
          pemasukanLain: mapMasuk.map((m) => ({ id: m.id, keuKategoriId: m.keuKategoriId })),
          pengeluaran: mapKeluar.map((m) => ({ id: m.id, keuKategoriId: m.keuKategoriId, keuKategoriSoreId: m.keuKategoriSoreId })),
        },
      }),
    onSuccess: () => { toast.success("Pengaturan disimpan"); invalidate(); },
    onError: (err) => toast.error(getApiError(err)),
  });

  const Toggle = ({ k, label, desc }: { k: KeuPengaturanKey; label: string; desc: string }) => (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" className="mt-1" disabled={!canEdit} checked={p[k] === "true"} onChange={(e) => set(k, e.target.checked)} />
      <span><span className="font-medium text-gray-800 text-sm">{label}</span><span className="block text-xs text-gray-500">{desc}</span></span>
    </label>
  );
  const KatField = ({ k, label, jenis }: { k: KeuPengaturanKey; label: string; jenis: "pemasukan" | "pengeluaran" }) => (
    <div>
      <label className="label-field">{label}</label>
      <fieldset disabled={!canEdit}><KategoriSelect kategori={kategori} jenis={jenis} value={num(k)} onChange={(v) => set(k, v)} /></fieldset>
    </div>
  );

  return (
    <>
      <Card title="Umum">
        <Toggle k="izinkan_saldo_minus" label="Izinkan saldo minus" desc="Jika tidak dicentang, posting pengeluaran/transfer yang membuat saldo akun negatif akan ditolak." />
      </Card>

      <Card title="Integrasi Berita Acara Keuangan">
        <div className="space-y-4">
          <Toggle k="ba_auto_posting" label="Bukukan otomatis saat berita acara di-approve"
            desc="Membuat voucher BKM (pemasukan) dan BKK (pengeluaran) berstatus Posted. Jika dimatikan, bukukan manual dari Dashboard Keuangan." />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label-field">Akun penerima kas ibadah</label>
              <fieldset disabled={!canEdit}><AkunSelect akun={akun} value={num("ba_akun_id")} onChange={(v) => set("ba_akun_id", v)} /></fieldset>
            </div>
            <KatField k="ba_kategori_pembangunan" label="Kotak pembangunan" jenis="pemasukan" />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-800">Persembahan kantong & kotak, per jam ibadah</p>
            <p className="text-xs text-gray-500 mb-2">Jam ibadah dibaca dari jenis ibadah berita acara (mengandung kata Subuh / Pagi / Sore). Kosong = pakai kategori pemasukan default.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <KatField k="ba_kategori_persembahan_pagi" label="Ibadah Minggu Pagi" jenis="pemasukan" />
              <KatField k="ba_kategori_persembahan_sore" label="Ibadah Minggu Sore" jenis="pemasukan" />
              <KatField k="ba_kategori_persembahan_subuh" label="Ibadah Subuh" jenis="pemasukan" />
              <KatField k="ba_kategori_persembahan_lainnya" label="Ibadah lainnya" jenis="pemasukan" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <KatField k="ba_kategori_pemasukan_default" label="Pemasukan default (tanpa mapping)" jenis="pemasukan" />
            <KatField k="ba_kategori_pengeluaran_default" label="Pengeluaran default (tanpa mapping)" jenis="pengeluaran" />
          </div>
        </div>
      </Card>

      <MappingCard title="Mapping master Pemasukan Lain" items={mapMasuk} onChange={setMapMasuk} kategori={kategori} jenis="pemasukan" canEdit={canEdit} />
      <MappingCard title="Mapping master Pengeluaran (petugas ibadah)" items={mapKeluar} onChange={setMapKeluar} kategori={kategori} jenis="pengeluaran" canEdit={canEdit} denganSore />

      {canEdit && (
        <div className="sticky bottom-4 z-30 bg-white rounded-xl border border-gray-200 shadow-lg p-3 flex justify-end">
          <button onClick={() => simpan.mutate()} disabled={simpan.isPending} className="btn-primary flex items-center gap-2 disabled:opacity-50">
            <Save className="w-4 h-4" /> {simpan.isPending ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>
        </div>
      )}
    </>
  );
}

// denganSore: kolom tambahan kategori khusus Ibadah Minggu Sore (mis. Khadim Pagi 1.3.05.01 vs Sore 1.3.05.02)
function MappingCard<T extends KeuMappingItem & { keuKategoriSoreId?: number | null }>({
  title, items, onChange, kategori, jenis, canEdit, denganSore = false,
}: {
  title: string;
  items: T[];
  onChange: (v: T[]) => void;
  kategori: KeuKategori[];
  jenis: "pemasukan" | "pengeluaran";
  canEdit: boolean;
  denganSore?: boolean;
}) {
  const ubah = (id: number, patch: Partial<T>) => onChange(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const kolom = denganSore ? "sm:grid-cols-[minmax(8rem,1fr)_2fr_2fr]" : "sm:grid-cols-[minmax(8rem,1fr)_2fr]";
  return (
    <Card title={title} bodyClassName="p-0">
      {!items.length ? <Empty text="Master kosong" /> : (
        <>
          <div className={`hidden sm:grid ${kolom} gap-2 px-4 sm:px-6 py-2 bg-gray-50 text-xs font-medium text-gray-500`}>
            <span>Master berita acara</span>
            <span>{denganSore ? "Kategori (umum / Ibadah Pagi)" : "Kategori"}</span>
            {denganSore && <span>Khusus Ibadah Minggu Sore (opsional)</span>}
          </div>
          <ul className="divide-y divide-gray-100">
            {items.map((m) => (
              <li key={m.id} className={`grid grid-cols-1 ${kolom} gap-2 items-center px-4 sm:px-6 py-2 ${m.isActive ? "" : "opacity-60"}`}>
                <span className="text-sm text-gray-800">{m.name}{!m.isActive && <span className="text-xs text-gray-400 ml-1">[nonaktif]</span>}</span>
                <fieldset disabled={!canEdit}>
                  <KategoriSelect kategori={kategori} jenis={jenis} value={m.keuKategoriId} placeholder="(pakai kategori default)"
                    onChange={(v) => ubah(m.id, { keuKategoriId: v } as Partial<T>)} />
                </fieldset>
                {denganSore && (
                  <fieldset disabled={!canEdit}>
                    <KategoriSelect kategori={kategori} jenis={jenis} value={m.keuKategoriSoreId ?? null} placeholder="(sama dengan kolom umum)"
                      onChange={(v) => ubah(m.id, { keuKategoriSoreId: v } as Partial<T>)} />
                  </fieldset>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
