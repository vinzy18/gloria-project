import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Inbox, X } from "lucide-react";
import AdminSidebar from "../AdminSidebar";
import LogoGMIM from "../LogoGMIM";
import type { JenisTransaksi, KeuAkun, KeuKategori, StatusTransaksi } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import { JENIS_META, PRESET_RENTANG, STATUS_META, type Rentang } from "../../lib/keuangan";

// Layout halaman keuangan. Saat dicetak, sidebar disembunyikan & tinggi halaman tidak dikunci.
export function KeuShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col lg:flex-row h-screen bg-gray-100 overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto print:overflow-visible">
        <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4 print:p-0 print:max-w-none">{children}</div>
      </main>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
      <div className="flex items-start gap-3 min-w-0">
        {back && (
          <Link to={back} className="p-2 -ml-2 rounded-lg text-gray-500 hover:bg-gray-200" title="Kembali">
            <ArrowLeft className="w-5 h-5" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-800">{title}</h1>
          {subtitle && <div className="text-gray-500 text-sm">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// Kop laporan, hanya tampil saat dicetak
export function PrintHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="hidden print:flex items-center gap-4 border-b-2 border-gray-800 pb-3 mb-4">
      <LogoGMIM width={48} height={48} />
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide">GMIM Gloria Jakarta Selatan</p>
        <h1 className="text-xl font-bold">{title}</h1>
        {subtitle && <p className="text-sm text-gray-600">{subtitle}</p>}
      </div>
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
  bodyClassName = "p-4 sm:p-6",
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`bg-white rounded-xl shadow-sm print:shadow-none print:rounded-none ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-gray-100">
          {title && <h2 className="font-semibold text-primary-800">{title}</h2>}
          {action && <div className="print:hidden">{action}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  sub,
  icon,
  tone = "default",
  to,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "good" | "bad" | "warn";
  to?: string;
}) {
  const toneCls = { default: "bg-primary-50 text-primary-700", good: "bg-green-50 text-green-700", bad: "bg-red-50 text-red-700", warn: "bg-amber-50 text-amber-700" }[tone];
  const body = (
    <div className="bg-white rounded-xl shadow-sm p-4 sm:p-5 h-full hover:shadow transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-gray-500">{label}</p>
        {icon && <span className={`p-2 rounded-lg ${toneCls}`}>{icon}</span>}
      </div>
      <p className="text-2xl font-bold text-gray-900 mt-1 break-words">{value}</p>
      {sub && <div className="text-xs text-gray-500 mt-1">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

export function Money({ value, className = "", colored = false }: { value: number | null | undefined; className?: string; colored?: boolean }) {
  const v = value ?? 0;
  const color = colored ? (v < 0 ? "text-red-600" : v > 0 ? "text-green-700" : "text-gray-500") : v < 0 ? "text-red-600" : "";
  return <span className={`tabular-nums whitespace-nowrap ${color} ${className}`}>{formatRupiah(v)}</span>;
}

export const StatusBadge = ({ status }: { status: StatusTransaksi }) => (
  <span className={`inline-flex text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS_META[status].cls}`}>
    {STATUS_META[status].label}
  </span>
);

export const JenisBadge = ({ jenis }: { jenis: JenisTransaksi }) => (
  <span className={`inline-flex text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${JENIS_META[jenis].badge}`}>
    {JENIS_META[jenis].label}
  </span>
);

export function Loading({ text = "Memuat data..." }: { text?: string }) {
  return (
    <div className="text-center py-16 text-gray-400">
      <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-primary-200 border-t-primary-700 mb-2" />
      <p>{text}</p>
    </div>
  );
}

export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="text-center py-12 text-gray-400">
      <Inbox className="w-8 h-8 mx-auto mb-2" />
      <p className="text-sm">{text}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

// Preset periode + tanggal bebas
export function RentangPicker({ value, onChange }: { value: Rentang; onChange: (v: Rentang) => void }) {
  const aktif = PRESET_RENTANG.find((p) => {
    const r = p.get();
    return r.dari === value.dari && r.sampai === value.sampai;
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="input-field w-auto"
        value={aktif?.key ?? "custom"}
        onChange={(e) => {
          const p = PRESET_RENTANG.find((x) => x.key === e.target.value);
          if (p) onChange(p.get());
        }}
        aria-label="Periode"
      >
        {PRESET_RENTANG.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        <option value="custom" disabled>Tanggal bebas</option>
      </select>
      <input type="date" className="input-field w-auto" value={value.dari} max={value.sampai}
        onChange={(e) => e.target.value && onChange({ ...value, dari: e.target.value })} aria-label="Dari tanggal" />
      <span className="text-gray-400 text-sm">s.d.</span>
      <input type="date" className="input-field w-auto" value={value.sampai} min={value.dari}
        onChange={(e) => e.target.value && onChange({ ...value, sampai: e.target.value })} aria-label="Sampai tanggal" />
    </div>
  );
}

export function AkunSelect({
  akun,
  value,
  onChange,
  placeholder = "-- Pilih Akun --",
  exclude,
  showSaldo = false,
  onlyActive = true,
  className = "input-field",
}: {
  akun: KeuAkun[];
  value: number | null;
  onChange: (id: number | null) => void;
  placeholder?: string;
  exclude?: number | null;
  showSaldo?: boolean;
  onlyActive?: boolean;
  className?: string;
}) {
  const list = akun.filter((a) => a.id !== exclude && (!onlyActive || a.isActive || a.id === value));
  return (
    <select className={className} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {list.map((a) => (
        <option key={a.id} value={a.id}>
          {a.kode} — {a.nama}{showSaldo ? ` (${formatRupiah(a.saldo)})` : ""}{a.isActive ? "" : " [nonaktif]"}
        </option>
      ))}
    </select>
  );
}

// Dropdown kategori dikelompokkan per grup. allowGroups = grup juga bisa dipilih (untuk filter).
export function KategoriSelect({
  kategori,
  jenis,
  value,
  onChange,
  placeholder = "-- Pilih Kategori --",
  allowGroups = false,
  className = "input-field",
}: {
  kategori: KeuKategori[];
  jenis?: "pemasukan" | "pengeluaran";
  value: number | null;
  onChange: (id: number | null) => void;
  placeholder?: string;
  allowGroups?: boolean;
  className?: string;
}) {
  const list = kategori.filter((k) => !jenis || k.jenis === jenis);
  const grup = list.filter((k) => k.isGroup);
  const pos = list.filter((k) => !k.isGroup && (k.isActive || k.id === value));
  const tanpaGrup = pos.filter((k) => !k.parentId || !grup.some((g) => g.id === k.parentId));
  return (
    <select className={className} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {grup.map((g) => {
        const anak = pos.filter((k) => k.parentId === g.id);
        if (!anak.length && !allowGroups) return null;
        return (
          <optgroup key={g.id} label={`${g.kode} ${g.nama}`}>
            {allowGroups && <option value={g.id}>{g.kode} {g.nama} (semua)</option>}
            {anak.map((k) => <option key={k.id} value={k.id}>{k.kode} {k.nama}{k.isActive ? "" : " [nonaktif]"}</option>)}
          </optgroup>
        );
      })}
      {tanpaGrup.map((k) => <option key={k.id} value={k.id}>{k.kode} {k.nama}</option>)}
    </select>
  );
}

// Dialog isian teks wajib (alasan tolak / batal / buka periode)
export function PromptDialog({
  title,
  message,
  label,
  placeholder,
  confirmLabel,
  danger = true,
  required = true,
  pending,
  onSubmit,
  onCancel,
}: {
  title: string;
  message?: string;
  label: string;
  placeholder?: string;
  confirmLabel: string;
  danger?: boolean;
  required?: boolean;
  pending?: boolean;
  onSubmit: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4 print:hidden">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <h3 className="text-lg font-bold text-gray-900">{title}</h3>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-600" aria-label="Tutup"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-3">
          {message && <p className="text-sm text-gray-600">{message}</p>}
          <div>
            <label className="label-field">{label} {required && <span className="text-red-500">*</span>}</label>
            <textarea className="input-field" rows={3} autoFocus placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-3 px-5 pb-5">
          <button onClick={onCancel} className="btn-outline flex-1">Batal</button>
          <button
            disabled={(required && !text.trim()) || pending}
            onClick={() => onSubmit(text.trim())}
            className={`flex-1 px-4 py-2 rounded-lg font-semibold text-sm text-white disabled:opacity-50 ${danger ? "bg-red-600 hover:bg-red-700" : "bg-primary-700 hover:bg-primary-800"}`}
          >
            {pending ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string }[] }) {
  return (
    <div className="flex gap-1 bg-white rounded-xl shadow-sm p-1 overflow-x-auto print:hidden" role="tablist">
      {items.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`flex-1 whitespace-nowrap py-2 px-3 rounded-lg text-sm font-semibold transition-colors ${
            value === t.key ? "bg-primary-700 text-white" : "text-gray-600 hover:bg-gray-100"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
