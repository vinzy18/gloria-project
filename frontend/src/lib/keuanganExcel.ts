// Template & pembaca file import transaksi massal.
// ExcelJS cukup besar, jadi dimuat hanya saat dibutuhkan (dynamic import).
import { KOLOM_IMPORT, type KeuAkun, type KeuImportBaris, type KeuKategori, type KolomImport } from "./api";
import { downloadBlob } from "./keuangan";

type ExcelJSModule = typeof import("exceljs");
type Workbook = import("exceljs").Workbook;
type Worksheet = import("exceljs").Worksheet;
type CellValue = import("exceljs").CellValue;

async function muatExcelJS(): Promise<ExcelJSModule> {
  const mod = await import("exceljs");
  return ((mod as unknown as { default?: ExcelJSModule }).default ?? mod) as ExcelJSModule;
}

// Kolom template (urutan ini juga dipakai saat menempel data tanpa baris judul)
export const KOLOM_TEMPLATE: { key: KolomImport; header: string; width: number; catatan: string }[] = [
  { key: "no", header: "No", width: 6, catatan: "Beri nomor yang sama untuk beberapa baris yang masuk SATU bukti (beberapa rincian). Kosongkan bila 1 baris = 1 transaksi." },
  { key: "tanggal", header: "Tanggal", width: 13, catatan: "Format tgl/bln/tahun, contoh 05/01/2027." },
  { key: "jenis", header: "Jenis", width: 13, catatan: "Pemasukan, Pengeluaran, atau Transfer." },
  { key: "akun", header: "Akun", width: 26, catatan: "Akun kas/bank. Pilih dari daftar, atau ketik kodenya saja (contoh KAS-01)." },
  { key: "akunTujuan", header: "Akun Tujuan", width: 26, catatan: "Hanya untuk Transfer: akun penerima." },
  { key: "kategori", header: "Mata Anggaran", width: 46, catatan: "Pilih dari daftar, atau ketik kodenya saja (contoh 1.3.50.02). Kosongkan untuk Transfer." },
  { key: "uraian", header: "Uraian", width: 28, catatan: "Rincian baris ini (opsional)." },
  { key: "jumlah", header: "Jumlah", width: 15, catatan: "Rupiah bulat, contoh 1250000." },
  { key: "keterangan", header: "Keterangan", width: 38, catatan: "Keterangan bukti (wajib). Untuk No yang sama cukup diisi di baris pertama." },
  { key: "pihak", header: "Pihak", width: 24, catatan: "Diterima dari / dibayar kepada (opsional)." },
  { key: "referensi", header: "No. Referensi", width: 16, catatan: "No. nota / kuitansi / bukti transfer bank (opsional)." },
];

// Nama judul kolom yang dikenali (setelah dinormalkan), supaya file lama / urutan kolom berbeda tetap terbaca
const ALIAS: Record<KolomImport, string[]> = {
  no: ["no", "no transaksi", "nomor", "kelompok", "no bukti", "no urut"],
  tanggal: ["tanggal", "tgl", "date", "tanggal transaksi"],
  jenis: ["jenis", "jenis transaksi", "tipe"],
  akun: ["akun", "kode akun", "akun kas bank", "akun asal", "dari akun", "kas bank"],
  akunTujuan: ["akun tujuan", "ke akun", "tujuan"],
  kategori: ["mata anggaran", "kode mata anggaran", "kategori", "kode kategori", "kode ma", "ma", "pos", "pos anggaran"],
  uraian: ["uraian", "rincian"],
  jumlah: ["jumlah", "nominal", "nilai", "jumlah rp", "rupiah"],
  keterangan: ["keterangan", "deskripsi", "ket"],
  pihak: ["pihak", "diterima dari dibayar kepada", "dari kepada", "penerima", "penyetor"],
  referensi: ["no referensi", "referensi", "ref", "no ref", "no nota", "no kuitansi"],
};
const normal = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const kenali = (judul: unknown): KolomImport | null => {
  const n = normal(judul);
  return n ? KOLOM_IMPORT.find((k) => ALIAS[k].includes(n)) ?? null : null;
};

// Baris judul dianggap ketemu bila minimal 3 kolom dikenali, termasuk Jumlah
function petaJudul(sel: unknown[]): Map<number, KolomImport> | null {
  const peta = new Map<number, KolomImport>();
  sel.forEach((v, i) => {
    const k = kenali(v);
    if (k && ![...peta.values()].includes(k)) peta.set(i, k);
  });
  return peta.size >= 3 && [...peta.values()].includes("jumlah") ? peta : null;
}

const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

// Nilai sel ExcelJS -> teks/angka sederhana. Tanggal Excel disimpan sebagai UTC.
function nilaiSel(v: CellValue): string | number | null {
  if (v == null) return null;
  if (v instanceof Date) return iso(v);
  if (typeof v === "number") return v;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "boolean") return String(v);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim() || null;
    if ("result" in v) return nilaiSel((v.result ?? null) as CellValue);
    if ("text" in v) return String(v.text).trim() || null;
    if ("error" in v) return null;
  }
  return null;
}

const kosongSemua = (b: KeuImportBaris) => KOLOM_IMPORT.every((k) => b[k] == null || b[k] === "");

// ─── Baca file .xlsx ─────────────────────────────────────────────────────────

export async function bacaFileExcel(file: File): Promise<{ baris: KeuImportBaris[]; sheet: string }> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Format file harus .xlsx. Kalau file .xls / .csv, simpan ulang sebagai Excel Workbook (.xlsx).");
  if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran file maksimal 10 MB");
  const ExcelJS = await muatExcelJS();
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error("File tidak bisa dibaca. Pastikan file Excel (.xlsx) yang valid dan tidak diproteksi password.");
  }

  // Sheet "Transaksi" dulu, lalu sheet lain selain sheet referensi template
  const LEWATI = ["petunjuk", "mataanggaran", "akun"];
  const kandidat = [
    ...wb.worksheets.filter((w) => normal(w.name) === "transaksi"),
    ...wb.worksheets.filter((w) => normal(w.name) !== "transaksi" && !LEWATI.includes(normal(w.name).replace(/ /g, ""))),
  ];
  for (const ws of kandidat) {
    const hasil = bacaSheet(ws);
    if (hasil) return { baris: hasil, sheet: ws.name };
  }
  throw new Error('Judul kolom tidak dikenali. Pakai template dari tombol "Unduh Template" (minimal ada kolom Tanggal, Jenis, Akun, Jumlah).');
}

function bacaSheet(ws: Worksheet): KeuImportBaris[] | null {
  let peta: Map<number, KolomImport> | null = null;
  let barisJudul = 0;
  for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const sel: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => (sel[col] = nilaiSel(cell.value)));
    peta = petaJudul(sel);
    if (peta) {
      barisJudul = r;
      break;
    }
  }
  if (!peta) return null;
  const hasil: KeuImportBaris[] = [];
  for (let r = barisJudul + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const b: KeuImportBaris = { baris: r };
    peta.forEach((k, col) => (b[k] = nilaiSel(row.getCell(col).value)));
    if (!kosongSemua(b)) hasil.push(b);
  }
  return hasil;
}

// ─── Tempel dari Excel (teks dipisah tab) ────────────────────────────────────

function pecahTsv(teks: string): string[][] {
  const hasil: string[][] = [];
  let baris: string[] = [];
  let sel = "";
  let kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const ch = teks[i];
    if (kutip) {
      if (ch === '"' && teks[i + 1] === '"') { sel += '"'; i++; }
      else if (ch === '"') kutip = false;
      else sel += ch;
    } else if (ch === '"' && sel === "") kutip = true;
    else if (ch === "\t") { baris.push(sel); sel = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && teks[i + 1] === "\n") i++;
      baris.push(sel); hasil.push(baris); baris = []; sel = "";
    } else sel += ch;
  }
  if (sel !== "" || baris.length) { baris.push(sel); hasil.push(baris); }
  return hasil;
}

// Boleh dengan atau tanpa baris judul. Tanpa judul, urutan kolom dianggap sama dengan template.
export function bacaTempel(teks: string): KeuImportBaris[] {
  const data = pecahTsv(teks.replace(/^﻿/, ""));
  if (!data.length) return [];
  const pakaiJudul = petaJudul(data[0]);
  const peta = pakaiJudul ?? new Map(KOLOM_TEMPLATE.map((k, i) => [i, k.key] as const));
  const hasil: KeuImportBaris[] = [];
  data.slice(pakaiJudul ? 1 : 0).forEach((sel, i) => {
    const b: KeuImportBaris = { baris: i + (pakaiJudul ? 2 : 1) };
    peta.forEach((k, col) => (b[k] = sel[col]?.trim() || null));
    if (!kosongSemua(b)) hasil.push(b);
  });
  return hasil;
}

// ─── Template ────────────────────────────────────────────────────────────────

const WARNA_JUDUL = "FF1E3A8A";
const BARIS_ISIAN = 1000;

function gayaJudul(ws: Worksheet, kolom: number) {
  const row = ws.getRow(1);
  for (let c = 1; c <= kolom; c++) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA_JUDUL } };
    cell.alignment = { vertical: "middle" };
  }
  row.height = 20;
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

const urutKode = (a: string, b: string) => a.localeCompare(b, "id", { numeric: true });

export async function unduhTemplate(akun: KeuAkun[], kategori: KeuKategori[]) {
  const ExcelJS = await muatExcelJS();
  const wb: Workbook = new ExcelJS.Workbook();
  wb.creator = "Keuangan GMIM Gloria";
  wb.created = new Date();

  const akunAktif = akun.filter((a) => a.isActive).sort((a, b) => a.displayOrder - b.displayOrder || urutKode(a.kode, b.kode));
  const byId = new Map(kategori.map((k) => [k.id, k]));
  const jalur = (k: KeuKategori) => {
    const nama: string[] = [];
    for (let p = k.parentId ? byId.get(k.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) nama.unshift(p.nama);
    return nama.join(" › ");
  };
  const pos = kategori
    .filter((k) => !k.isGroup && k.isActive)
    .sort((a, b) => (a.jenis === b.jenis ? urutKode(a.kode, b.kode) : a.jenis === "pengeluaran" ? -1 : 1));
  const labelKat = (k: KeuKategori) => `${k.kode} ${k.nama}`;
  const labelAkun = (a: KeuAkun) => `${a.kode} ${a.nama}`;

  // Sheet isian
  const ws = wb.addWorksheet("Transaksi", { properties: { tabColor: { argb: WARNA_JUDUL } } });
  ws.columns = KOLOM_TEMPLATE.map((k) => ({ header: k.header, key: k.key, width: k.width }));
  gayaJudul(ws, KOLOM_TEMPLATE.length);
  KOLOM_TEMPLATE.forEach((k, i) => (ws.getRow(1).getCell(i + 1).note = k.catatan));
  const kol = (key: KolomImport) => KOLOM_TEMPLATE.findIndex((k) => k.key === key) + 1;
  ws.getColumn(kol("tanggal")).numFmt = "dd/mm/yyyy";
  ws.getColumn(kol("jumlah")).numFmt = "#,##0";
  // Teks supaya kode seperti 6.10 / 001 tidak diubah Excel jadi angka
  (["no", "akun", "akunTujuan", "kategori", "referensi"] as const).forEach((k) => (ws.getColumn(kol(k)).numFmt = "@"));

  const daftar = (formula: string) => ({ type: "list" as const, allowBlank: true, formulae: [formula], showErrorMessage: false });
  for (let r = 2; r <= BARIS_ISIAN + 1; r++) {
    const row = ws.getRow(r);
    row.getCell(kol("jenis")).dataValidation = daftar('"Pemasukan,Pengeluaran,Transfer"');
    if (akunAktif.length) {
      row.getCell(kol("akun")).dataValidation = daftar(`Akun!$D$2:$D$${akunAktif.length + 1}`);
      row.getCell(kol("akunTujuan")).dataValidation = daftar(`Akun!$D$2:$D$${akunAktif.length + 1}`);
    }
    if (pos.length) row.getCell(kol("kategori")).dataValidation = daftar(`MataAnggaran!$E$2:$E$${pos.length + 1}`);
  }

  // Petunjuk + contoh
  const wp = wb.addWorksheet("Petunjuk");
  wp.getColumn(1).width = 4;
  KOLOM_TEMPLATE.forEach((k, i) => (wp.getColumn(i + 2).width = Math.min(k.width, 30)));
  const petunjuk = [
    "CARA MENGISI TEMPLATE IMPORT TRANSAKSI",
    "",
    "1. Isi data di sheet \"Transaksi\". Satu baris = satu rincian. Jangan ubah judul kolom di baris 1.",
    "2. Satu bukti dengan beberapa rincian (mis. kantong + kotak): beri No yang sama. Tanggal, Jenis, Akun, Keterangan cukup di baris pertama.",
    "3. Kolom Akun & Mata Anggaran: pilih dari daftar (panah di sel), atau ketik kodenya saja. Daftar lengkap ada di sheet \"Akun\" & \"MataAnggaran\".",
    "4. Transfer antar akun: Jenis = Transfer, isi Akun (asal) dan Akun Tujuan, kosongkan Mata Anggaran.",
    "5. Jumlah dalam rupiah bulat tanpa \"Rp\". Tanggal format tgl/bln/tahun.",
    "6. Di aplikasi: Keuangan → Transaksi → Import Excel → pilih file → Periksa. Data baru disimpan setelah semua baris lolos pemeriksaan.",
    "7. Tanggal di bulan yang sudah tutup buku akan ditolak.",
    "",
    "CONTOH (jangan diisi di sheet ini):",
  ];
  petunjuk.forEach((t, i) => {
    const cell = wp.getCell(i + 1, 2);
    cell.value = t;
    if (i === 0 || t.startsWith("CONTOH")) cell.font = { bold: true, size: i === 0 ? 13 : 11, color: { argb: WARNA_JUDUL } };
  });
  const awalContoh = petunjuk.length + 1;
  const judul = wp.getRow(awalContoh);
  KOLOM_TEMPLATE.forEach((k, i) => {
    const cell = judul.getCell(i + 2);
    cell.value = k.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA_JUDUL } };
  });
  const katMasuk = pos.find((k) => k.jenis === "pemasukan" && k.kode === "1.3.50.02") ?? pos.find((k) => k.jenis === "pemasukan");
  const katKeluar = pos.find((k) => k.jenis === "pengeluaran" && k.kode === "1.3.05.01") ?? pos.find((k) => k.jenis === "pengeluaran");
  const a1 = akunAktif[0] ? labelAkun(akunAktif[0]) : "KAS-01 Kas Tunai";
  const a2 = akunAktif[1] ? labelAkun(akunAktif[1]) : "BANK-01 Rekening Bank";
  const contoh: (string | number | null)[][] = [
    ["1", "05/01/2027", "Pemasukan", a1, null, katMasuk ? labelKat(katMasuk) : "", "Kantong", 1_250_000, "Persembahan Ibadah Minggu 5 Jan 2027", null, null],
    ["1", null, null, null, null, katMasuk ? katMasuk.kode : "", "Kotak persembahan", 750_000, null, null, null],
    [null, "06/01/2027", "Pengeluaran", a1, null, katKeluar ? labelKat(katKeluar) : "", null, 150_000, "Honor khadim ibadah 5 Jan 2027", "Bpk. Contoh", "KW-001"],
    [null, "07/01/2027", "Transfer", a1, a2, null, null, 2_000_000, "Setor kas ke bank", null, "Slip 123"],
  ];
  contoh.forEach((isi, i) => {
    const row = wp.getRow(awalContoh + 1 + i);
    isi.forEach((v, j) => {
      const cell = row.getCell(j + 2);
      cell.value = v;
      if (KOLOM_TEMPLATE[j].key === "jumlah") cell.numFmt = "#,##0";
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    });
  });
  wp.getCell(awalContoh + 6, 2).value = "Baris 1–2: satu bukti pemasukan dengan dua rincian (No sama). Baris 3: pengeluaran. Baris 4: transfer kas ke bank.";
  wp.getCell(awalContoh + 6, 2).font = { italic: true, color: { argb: "FF6B7280" } };

  // Referensi mata anggaran
  const wm = wb.addWorksheet("MataAnggaran");
  wm.columns = [
    { header: "Jenis", key: "jenis", width: 14 },
    { header: "Kode", key: "kode", width: 14 },
    { header: "Nama", key: "nama", width: 50 },
    { header: "Bidang / Kelompok", key: "induk", width: 60 },
    { header: "Pilihan (untuk dropdown)", key: "pilihan", width: 60 },
  ];
  pos.forEach((k) => wm.addRow({ jenis: k.jenis === "pemasukan" ? "Pendapatan" : "Belanja", kode: k.kode, nama: k.nama, induk: jalur(k), pilihan: labelKat(k) }));
  gayaJudul(wm, 5);
  wm.autoFilter = { from: "A1", to: `E${pos.length + 1}` };

  // Referensi akun
  const wa = wb.addWorksheet("Akun");
  wa.columns = [
    { header: "Kode", key: "kode", width: 14 },
    { header: "Nama", key: "nama", width: 32 },
    { header: "Tipe", key: "tipe", width: 14 },
    { header: "Pilihan (untuk dropdown)", key: "pilihan", width: 40 },
  ];
  akunAktif.forEach((a) => wa.addRow({ kode: a.kode, nama: a.nama, tipe: a.tipe, pilihan: labelAkun(a) }));
  gayaJudul(wa, 4);

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    "Template-Import-Transaksi.xlsx"
  );
}
