import type { PresensiStatus } from "./api";

export const PRESENSI_META: Record<PresensiStatus, { label: string; active: string; badge: string }> = {
  hadir: { label: "Hadir", active: "bg-green-600 text-white border-green-600", badge: "bg-green-100 text-green-700" },
  terlambat: { label: "Terlambat", active: "bg-amber-500 text-white border-amber-500", badge: "bg-amber-100 text-amber-700" },
  tidak_hadir: { label: "Tidak Hadir", active: "bg-gray-500 text-white border-gray-500", badge: "bg-gray-100 text-gray-600" },
};

export const PRESENSI_ORDER: PresensiStatus[] = ["hadir", "terlambat", "tidak_hadir"];

// Kategori Pelsus sama dengan kolom pelsus.pelsus: null = Pendeta
export const KATEGORI_PELSUS: { key: string | null; label: string }[] = [
  { key: null, label: "Pendeta" },
  { key: "kolom", label: "Pelsus Kolom" },
  { key: "bipra", label: "Pelsus BIPRA" },
];

// Kelompokkan Pelsus per kategori; kategori tak dikenal masuk grup "Lainnya"
export function groupByKategori<T extends { kategori: string | null }>(items: T[]) {
  const known = new Set(KATEGORI_PELSUS.map((k) => k.key));
  const groups = KATEGORI_PELSUS.map((k) => ({ ...k, items: items.filter((i) => i.kategori === k.key) }));
  const others = items.filter((i) => !known.has(i.kategori));
  if (others.length) groups.push({ key: "lainnya", label: "Lainnya", items: others });
  return groups.filter((g) => g.items.length > 0);
}

// "Penatua · Kolom 1" (pelayanan Pendeta tidak ditampilkan)
export function pelsusSubLabel(p: { kategori: string | null; jabatan: string | null; pelayanan: string | null }) {
  return [p.jabatan, p.kategori ? p.pelayanan : null].filter(Boolean).join(" · ");
}

// Rapikan spasi berlebih, sama seperti di backend
export const cleanText = (s: string) => s.trim().replace(/\s+/g, " ");
