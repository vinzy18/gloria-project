// Pembaca nilai sel untuk import transaksi massal (Excel / tempel dari Excel).
// Semua fungsi murni: mengembalikan { ok, nilai } atau { ok: false, pesan } supaya galat bisa dikumpulkan per baris.
import { MAX_RUPIAH, type JenisTransaksi } from "./keuangan.js";

export type NilaiSel = string | number | null | undefined;
type Hasil<T> = { ok: true; nilai: T } | { ok: false; pesan: string };

const ok = <T>(nilai: T): Hasil<T> => ({ ok: true, nilai });
const gagal = <T>(pesan: string): Hasil<T> => ({ ok: false, pesan });

export const teks = (v: NilaiSel) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
export const kosong = (v: NilaiSel) => teks(v) === "";

const BULAN: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2, peb: 2, pebruari: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, nop: 11, november: 11, nopember: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

function isoDari(y: number, m: number, d: number): Hasil<string> {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return gagal(`Tanggal tidak valid`);
  }
  return ok(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
}

// Format diterima: 2027-01-05, 05/01/2027, 5-1-27, 5.1.2027, 5 Jan 2027, 5 Januari 2027, angka seri tanggal Excel
export function bacaTanggal(v: NilaiSel): Hasil<string> {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 36526 || v > 73051) return gagal(`Tanggal "${v}" tidak dikenali`);
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000);
    return isoDari(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = teks(v);
  if (!s) return gagal("Tanggal wajib diisi");
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
  if (m) return isoDari(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return isoDari(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s-]+([a-z]+)\.?[\s-]+(\d{2}|\d{4})$/i);
  if (m && BULAN[m[2].toLowerCase()]) return isoDari(+m[3], BULAN[m[2].toLowerCase()], +m[1]);
  if (/^\d+(\.\d+)?$/.test(s)) return bacaTanggal(Number(s));
  return gagal(`Tanggal "${s}" tidak dikenali. Pakai format tgl/bln/tahun, contoh 05/01/2027`);
}

// Rupiah bulat. Menerima 1250000, "1.250.000", "Rp 1.250.000,00", "1,250,000"
export function bacaJumlah(v: NilaiSel): Hasil<number> {
  let n: number;
  if (typeof v === "number") {
    n = v;
  } else {
    let s = teks(v).replace(/rp\.?|idr/gi, "").replace(/\s/g, "");
    if (!s) return gagal("Jumlah wajib diisi");
    if (/^\(.*\)$/.test(s) || s.startsWith("-")) return gagal("Jumlah tidak boleh negatif");
    if (!/^[\d.,]+$/.test(s)) return gagal(`Jumlah "${teks(v)}" bukan angka`);
    const titik = s.includes("."), koma = s.includes(",");
    if (titik && koma) {
      // Pemisah desimal = yang muncul terakhir
      const desimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      const ribuan = desimal === "," ? "." : ",";
      s = s.split(ribuan).join("").replace(desimal, ".");
    } else if (titik || koma) {
      const p = titik ? "." : ",";
      const ribuanPola = new RegExp(`^\\d{1,3}(\\${p}\\d{3})+$`);
      s = ribuanPola.test(s) ? s.split(p).join("") : s.replace(p, ".");
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return gagal(`Jumlah "${teks(v)}" bukan angka`);
    n = Number(s);
  }
  if (!Number.isFinite(n)) return gagal("Jumlah bukan angka");
  if (Math.abs(n - Math.round(n)) > 1e-6) return gagal("Jumlah harus rupiah bulat (tanpa sen)");
  n = Math.round(n);
  if (n < 1) return gagal("Jumlah harus lebih dari 0");
  if (n > MAX_RUPIAH) return gagal("Jumlah terlalu besar");
  return ok(n);
}

const JENIS_ALIAS: Record<string, JenisTransaksi> = {
  pemasukan: "pemasukan", masuk: "pemasukan", pendapatan: "pemasukan", penerimaan: "pemasukan", bkm: "pemasukan", debit: "pemasukan",
  pengeluaran: "pengeluaran", keluar: "pengeluaran", belanja: "pengeluaran", pembayaran: "pengeluaran", bkk: "pengeluaran", kredit: "pengeluaran",
  transfer: "transfer", trf: "transfer", pindah: "transfer", "pindah buku": "transfer", "transfer antar akun": "transfer",
};

export function bacaJenis(v: NilaiSel): Hasil<JenisTransaksi> {
  const s = teks(v).toLowerCase();
  if (!s) return gagal("Jenis wajib diisi (Pemasukan / Pengeluaran / Transfer)");
  const j = JENIS_ALIAS[s] ?? JENIS_ALIAS[s.split(/[\s(]/)[0]];
  return j ? ok(j) : gagal(`Jenis "${teks(v)}" tidak dikenali. Isi Pemasukan, Pengeluaran, atau Transfer`);
}

// "1.3.50.02 Persembahan Ibadah..." -> { kode: "1.3.50.02", nama: "Persembahan Ibadah..." }
// Isi dropdown template berbentuk "kode nama"; mengetik kodenya saja juga boleh.
export function pisahKode(v: NilaiSel): { kode: string; nama: string } {
  // Kode = kata pertama (kode akun seperti "KAS-01" memang mengandung tanda hubung)
  const s = teks(v);
  const i = s.indexOf(" ");
  if (i < 0) return { kode: s, nama: "" };
  return { kode: s.slice(0, i), nama: s.slice(i).replace(/^\s*[-–—·|:]\s*/, "").trim() };
}

export const samaTeks = (a: string, b: string) => a.localeCompare(b, "id", { sensitivity: "base" }) === 0;
