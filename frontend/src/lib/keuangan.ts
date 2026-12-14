import { format } from "date-fns";
import type { Aktivitas, JenisTransaksi, StatusTransaksi, TipeAkun } from "./api";

export const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
export const BULAN_SINGKAT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export const JENIS_META: Record<JenisTransaksi, { label: string; bukti: string; prefix: string; badge: string; sign: string }> = {
  pemasukan: { label: "Pemasukan", bukti: "Bukti Kas Masuk", prefix: "BKM", badge: "bg-green-100 text-green-700", sign: "+" },
  pengeluaran: { label: "Pengeluaran", bukti: "Bukti Kas Keluar", prefix: "BKK", badge: "bg-red-100 text-red-700", sign: "−" },
  transfer: { label: "Transfer", bukti: "Bukti Transfer Antar Akun", prefix: "TRF", badge: "bg-blue-100 text-blue-700", sign: "" },
};

export const STATUS_META: Record<StatusTransaksi, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-gray-100 text-gray-600" },
  diajukan: { label: "Menunggu Approval", cls: "bg-amber-100 text-amber-700" },
  posted: { label: "Posted", cls: "bg-green-100 text-green-700" },
  ditolak: { label: "Perlu Revisi", cls: "bg-red-100 text-red-700" },
  batal: { label: "Dibatalkan", cls: "bg-gray-200 text-gray-500 line-through" },
};

export const TIPE_AKUN_LABEL: Record<TipeAkun, string> = { kas: "Kas Tunai", bank: "Rekening Bank", ewallet: "E-Wallet" };

export const AKTIVITAS_LABEL: Record<Aktivitas, string> = {
  operasional: "Operasional",
  investasi: "Investasi",
  pendanaan: "Pendanaan",
};

export const LOG_LABEL: Record<string, string> = {
  buat: "Dibuat",
  ubah: "Diubah",
  ajukan: "Diajukan",
  posting: "Diposting",
  tolak: "Dikembalikan",
  batal: "Dibatalkan",
  lampiran_tambah: "Lampiran ditambah",
  lampiran_hapus: "Lampiran dihapus",
  tutup_buku: "Tutup buku",
  buka_buku: "Buka periode",
  akun_tambah: "Akun ditambah",
  akun_ubah: "Akun diubah",
  akun_hapus: "Akun dihapus",
  anggaran_simpan: "Anggaran disimpan",
  anggaran_salin: "Anggaran disalin",
  pengaturan_ubah: "Pengaturan diubah",
  import: "Import massal",
};

export const isEditable = (s: StatusTransaksi) => s === "draft" || s === "ditolak";

// ─── Pohon Mata Anggaran (bidang -> kelompok -> ... -> pos) ──────────────────

export type GrupRef = { id: number; kode: string; nama: string; parentId: number | null };

// Satu baris tabel laporan bertingkat: judul grup, pos, atau jumlah grup.
// "items" pada baris jumlah = seluruh pos di bawah grup itu (semua tingkat), untuk dijumlahkan.
export type BarisPohon<T> =
  | { tipe: "grup"; level: number; grup: GrupRef }
  | { tipe: "item"; level: number; item: T }
  | { tipe: "jumlah"; level: number; grup: GrupRef; items: T[] };

// Susun daftar datar (grup + pos, urut kode) menjadi baris bertingkat. Grup tanpa pos dibuang.
// Baris "jumlah" dilewati bila grup hanya berisi satu pos (angkanya sama persis).
export function barisPohon<T extends { parentId: number | null }>(grup: GrupRef[], items: T[]): BarisPohon<T>[] {
  const idGrup = new Set(grup.map((g) => g.id));
  const anakGrup = new Map<number | null, GrupRef[]>();
  grup.forEach((g) => {
    const p = g.parentId != null && idGrup.has(g.parentId) ? g.parentId : null;
    anakGrup.set(p, [...(anakGrup.get(p) ?? []), g]);
  });
  const posDi = (id: number) => items.filter((i) => i.parentId === id);
  const semuaPos = (g: GrupRef): T[] => [...posDi(g.id), ...(anakGrup.get(g.id) ?? []).flatMap(semuaPos)];

  const hasil: BarisPohon<T>[] = [];
  const telusuri = (g: GrupRef, level: number) => {
    const isi = semuaPos(g);
    if (!isi.length) return;
    hasil.push({ tipe: "grup", level, grup: g });
    // Pos dan sub-grup ditampilkan berurutan menurut kode, seperti di RAB
    const anak = [
      ...posDi(g.id).map((i) => ({ kode: kodeDari(i), pos: i as T | null, sub: null as GrupRef | null })),
      ...(anakGrup.get(g.id) ?? []).map((sg) => ({ kode: sg.kode, pos: null as T | null, sub: sg })),
    ].sort((a, b) => a.kode.localeCompare(b.kode, "id", { numeric: true }));
    for (const a of anak) {
      if (a.pos) hasil.push({ tipe: "item", level: level + 1, item: a.pos });
      else if (a.sub) telusuri(a.sub, level + 1);
    }
    if (isi.length > 1) hasil.push({ tipe: "jumlah", level, grup: g, items: isi });
  };
  (anakGrup.get(null) ?? []).forEach((g) => telusuri(g, 0));
  // Pos yang induknya bukan grup di daftar ini
  items.filter((i) => i.parentId == null || !idGrup.has(i.parentId)).forEach((i) => hasil.push({ tipe: "item", level: 0, item: i }));
  return hasil;
}
const kodeDari = (i: unknown) => String((i as { kode?: string }).kode ?? "");

// Indentasi per tingkat untuk sel pertama tabel bertingkat
export const indentStyle = (level: number) => ({ paddingLeft: `${0.75 + level * 1.1}rem` });

// ─── Rentang tanggal ─────────────────────────────────────────────────────────

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export type Rentang = { dari: string; sampai: string };

export const PRESET_RENTANG: { key: string; label: string; get: () => Rentang }[] = [
  {
    key: "bulan-ini",
    label: "Bulan ini",
    get: () => {
      const n = new Date();
      return { dari: iso(new Date(n.getFullYear(), n.getMonth(), 1)), sampai: iso(new Date(n.getFullYear(), n.getMonth() + 1, 0)) };
    },
  },
  {
    key: "bulan-lalu",
    label: "Bulan lalu",
    get: () => {
      const n = new Date();
      return { dari: iso(new Date(n.getFullYear(), n.getMonth() - 1, 1)), sampai: iso(new Date(n.getFullYear(), n.getMonth(), 0)) };
    },
  },
  {
    key: "triwulan-ini",
    label: "Triwulan ini",
    get: () => {
      const n = new Date();
      const q = Math.floor(n.getMonth() / 3) * 3;
      return { dari: iso(new Date(n.getFullYear(), q, 1)), sampai: iso(new Date(n.getFullYear(), q + 3, 0)) };
    },
  },
  {
    key: "tahun-ini",
    label: "Tahun ini",
    get: () => {
      const y = new Date().getFullYear();
      return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
    },
  },
  {
    key: "tahun-lalu",
    label: "Tahun lalu",
    get: () => {
      const y = new Date().getFullYear() - 1;
      return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
    },
  },
];

export const rentangBulanIni = () => PRESET_RENTANG[0].get();

export function labelRentang({ dari, sampai }: Rentang) {
  const fmt = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return `${d} ${NAMA_BULAN[m - 1]} ${y}`;
  };
  return dari === sampai ? fmt(dari) : `${fmt(dari)} – ${fmt(sampai)}`;
}

// ─── Angka ───────────────────────────────────────────────────────────────────

// 1250000 -> "1,3 jt" (untuk sumbu grafik & kartu ringkas)
export function formatRingkas(n: number) {
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
  if (a >= 1e6) return `${s}${(a / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (a >= 1e3) return `${s}${(a / 1e3).toLocaleString("id-ID", { maximumFractionDigits: 0 })} rb`;
  return `${s}${a.toLocaleString("id-ID")}`;
}

// Tanpa "Rp", untuk kolom tabel
export const formatAngka = (n: number | null | undefined) => (n ?? 0).toLocaleString("id-ID");

// ─── File ────────────────────────────────────────────────────────────────────

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Export tabel laporan ke CSV (";" + BOM supaya rapi di Excel versi Indonesia)
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), filename);
}

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

// Foto nota diperkecil (maks 1600px, JPEG) supaya hemat ruang; PDF dikirim apa adanya
export async function siapkanLampiran(file: File): Promise<{ namaFile: string; dataUrl: string }> {
  const MAX_BYTES = 2 * 1024 * 1024;
  if (file.type === "application/pdf") {
    if (file.size > MAX_BYTES) throw new Error("Ukuran PDF maksimal 2 MB");
    return { namaFile: file.name, dataUrl: await readAsDataUrl(file) };
  }
  if (!file.type.startsWith("image/")) throw new Error("Hanya gambar atau PDF yang diizinkan");

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  if (dataUrl.length * 0.75 > MAX_BYTES) throw new Error("Gambar terlalu besar setelah dikompres");
  return { namaFile: file.name.replace(/\.[^.]+$/, "") + ".jpg", dataUrl };
}
