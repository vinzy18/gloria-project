// Grafik keuangan dalam SVG murni (tanpa library). Spesifikasi mengikuti panduan dataviz:
// satu sumbu, batang <= 24px dengan ujung membulat 4px, garis 2px, grid hairline,
// legenda untuk >= 2 seri, tooltip saat hover, dan tampilan tabel sebagai alternatif.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { formatRupiah } from "../../lib/format";
import { formatRingkas } from "../../lib/keuangan";

// Palet kategorikal tervalidasi (slot 1 & 2), dicek dengan validate_palette.js
export const SERIES = { masuk: "#257de0", keluar: "#f47230" } as const;
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";
const INK_2 = "#666666";
const SURFACE = "#ffffff";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.clientWidth);
  }, []);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// Tick sumbu yang bulat: 0, 2 jt, 4 jt, ...
function niceTicks(min: number, max: number, count = 4) {
  if (max === min) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

// Batang dengan ujung data membulat 4px dan pangkal persegi di baseline
function barPath(x: number, w: number, yBase: number, yTop: number) {
  const h = yBase - yTop;
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${yBase} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yBase} Z`;
}

function ViewToggle({ table, onChange }: { table: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs print:hidden">
      <button onClick={() => onChange(false)} className={`flex items-center gap-1 px-2 py-1 ${!table ? "bg-gray-100 font-semibold" : "text-gray-500"}`} aria-pressed={!table}>
        <BarChart3 className="w-3.5 h-3.5" /> Grafik
      </button>
      <button onClick={() => onChange(true)} className={`flex items-center gap-1 px-2 py-1 border-l ${table ? "bg-gray-100 font-semibold" : "text-gray-500"}`} aria-pressed={table}>
        <Table2 className="w-3.5 h-3.5" /> Tabel
      </button>
    </div>
  );
}

const Legend = ({ items }: { items: { label: string; color: string }[] }) => (
  <div className="flex flex-wrap gap-4 text-xs text-gray-600">
    {items.map((i) => (
      <span key={i.label} className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: i.color }} /> {i.label}
      </span>
    ))}
  </div>
);

// ─── Kolom berkelompok: pemasukan vs pengeluaran per bulan ───────────────────

export function MonthlyFlowChart({ data, height = 240 }: { data: { label: string; masuk: number; keluar: number }[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const pad = { top: 12, right: 8, bottom: 24, left: 52 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const ticks = niceTicks(0, Math.max(1, ...data.flatMap((d) => [d.masuk, d.keluar])));
  const yMax = ticks[ticks.length - 1];
  const y = (v: number) => pad.top + plotH - (v / yMax) * plotH;
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.max(2, Math.min(24, (band - 10) / 2 - 1));
  const gap = 2;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <Legend items={[{ label: "Pemasukan", color: SERIES.masuk }, { label: "Pengeluaran", color: SERIES.keluar }]} />
        <ViewToggle table={table} onChange={setTable} />
      </div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-gray-500 border-b"><tr><th className="text-left py-1.5">Bulan</th><th className="text-right">Pemasukan</th><th className="text-right">Pengeluaran</th><th className="text-right">Selisih</th></tr></thead>
            <tbody className="divide-y divide-gray-100 tabular-nums">
              {data.map((d) => (
                <tr key={d.label}>
                  <td className="py-1.5">{d.label}</td>
                  <td className="text-right">{formatRupiah(d.masuk)}</td>
                  <td className="text-right">{formatRupiah(d.keluar)}</td>
                  <td className={`text-right ${d.masuk - d.keluar < 0 ? "text-red-600" : ""}`}>{formatRupiah(d.masuk - d.keluar)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
          {width > 0 && (
            <svg width={width} height={height} role="img" aria-label="Grafik pemasukan dan pengeluaran per bulan">
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
                  <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_2} className="tabular-nums">{formatRingkas(t)}</text>
                </g>
              ))}
              {data.map((d, i) => {
                const cx = pad.left + band * i + band / 2;
                return (
                  <g key={d.label}>
                    {hover === i && <rect x={pad.left + band * i} y={pad.top} width={band} height={plotH} fill="#f3f4f6" />}
                    <path d={barPath(cx - gap / 2 - barW, barW, y(0), y(d.masuk))} fill={SERIES.masuk} />
                    <path d={barPath(cx + gap / 2, barW, y(0), y(d.keluar))} fill={SERIES.keluar} />
                    <text x={cx} y={height - 6} textAnchor="middle" fontSize={11} fill={INK_2}>{d.label}</text>
                    {/* Area hover selebar band, lebih besar dari batangnya */}
                    <rect x={pad.left + band * i} y={pad.top} width={band} height={plotH + pad.bottom} fill="transparent" onMouseEnter={() => setHover(i)} />
                  </g>
                );
              })}
            </svg>
          )}
          {hover != null && data[hover] && (
            <div
              className="pointer-events-none absolute z-10 bg-white border border-gray-200 shadow-lg rounded-lg px-3 py-2 text-xs"
              style={{ left: Math.min(Math.max(pad.left + band * hover + band / 2 - 90, 0), Math.max(0, width - 180)), top: 0, width: 180 }}
            >
              <p className="font-semibold text-gray-800 mb-1">{data[hover].label}</p>
              <TipRow color={SERIES.masuk} label="Pemasukan" value={data[hover].masuk} />
              <TipRow color={SERIES.keluar} label="Pengeluaran" value={data[hover].keluar} />
              <div className="border-t mt-1 pt-1"><TipRow label="Selisih" value={data[hover].masuk - data[hover].keluar} /></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const TipRow = ({ color, label, value }: { color?: string; label: string; value: number }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="flex items-center gap-1.5 text-gray-600">{color && <span className="w-2 h-2 rounded-sm" style={{ background: color }} />}{label}</span>
    <span className={`tabular-nums font-medium ${value < 0 ? "text-red-600" : "text-gray-800"}`}>{formatRupiah(value)}</span>
  </div>
);

// ─── Garis saldo akhir bulan (satu seri, tanpa kotak legenda) ────────────────

export function SaldoLineChart({ data, height = 200 }: { data: { label: string; value: number }[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const pad = { top: 16, right: 64, bottom: 24, left: 52 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const values = data.map((d) => d.value);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(1, ...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const y = (v: number) => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const x = (i: number) => pad.left + (data.length > 1 ? (plotW * i) / (data.length - 1) : plotW / 2);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const area = data.length ? `${line} L${x(data.length - 1)},${y(Math.max(0, yMin))} L${x(0)},${y(Math.max(0, yMin))} Z` : "";
  const last = data.length - 1;

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const bx = e.currentTarget.getBoundingClientRect();
    const rel = e.clientX - bx.left;
    const i = data.length > 1 ? Math.round((rel / bx.width) * (data.length - 1)) : 0;
    setHover(Math.max(0, Math.min(last, i)));
  };

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {width > 0 && data.length > 0 && (
        <svg width={width} height={height} role="img" aria-label="Grafik saldo akhir bulan">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} />
              <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_2}>{formatRingkas(t)}</text>
            </g>
          ))}
          <path d={area} fill={SERIES.masuk} opacity={0.1} />
          <path d={line} fill="none" stroke={SERIES.masuk} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (
            <text key={d.label} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={INK_2}>{d.label}</text>
          ))}
          {/* Label nilai hanya di titik akhir */}
          <circle cx={x(last)} cy={y(data[last].value)} r={4} fill={SERIES.masuk} stroke={SURFACE} strokeWidth={2} />
          <text x={x(last) + 8} y={y(data[last].value)} dy="0.32em" fontSize={11} fontWeight={600} fill="#191919">{formatRingkas(data[last].value)}</text>
          {hover != null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + plotH} stroke={AXIS} />
              <circle cx={x(hover)} cy={y(data[hover].value)} r={5} fill={SERIES.masuk} stroke={SURFACE} strokeWidth={2} />
            </g>
          )}
          <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="transparent" onMouseMove={onMove} />
        </svg>
      )}
      {hover != null && data[hover] && (
        <div
          className="pointer-events-none absolute z-10 bg-white border border-gray-200 shadow-lg rounded-lg px-3 py-2 text-xs"
          style={{ left: Math.min(Math.max(x(hover) - 80, 0), Math.max(0, width - 160)), top: 0, width: 160 }}
        >
          <p className="font-semibold text-gray-800">{data[hover].label}</p>
          <p className={`tabular-nums ${data[hover].value < 0 ? "text-red-600" : "text-gray-800"}`}>{formatRupiah(data[hover].value)}</p>
        </div>
      )}
    </div>
  );
}

// ─── Batang horizontal (satu seri) ───────────────────────────────────────────

export function HBarList({ items, color = SERIES.masuk }: { items: { label: string; value: number; hint?: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.label} title={`${i.label}: ${formatRupiah(i.value)}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm mb-1">
            <span className="text-gray-700 truncate">{i.label}</span>
            <span className="tabular-nums text-gray-800 font-medium whitespace-nowrap">
              {formatRupiah(i.value)}
              <span className="text-gray-400 font-normal ml-1.5">{total ? Math.round((i.value / total) * 100) : 0}%</span>
            </span>
          </div>
          <div className="h-2.5 rounded-r bg-gray-100">
            <div className="h-full rounded-r" style={{ width: `${(i.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─── Meter realisasi anggaran ────────────────────────────────────────────────
// lebihBuruk = melewati 100% itu buruk (pengeluaran); untuk pemasukan melewati target itu baik.
export function Meter({ persen, lebihBuruk }: { persen: number | null; lebihBuruk: boolean }) {
  const p = persen ?? 0;
  const over = p > 100;
  const fill = over ? (lebihBuruk ? "#dc3c3d" : "#0aac23") : p >= 90 && lebihBuruk ? "#fbb315" : SERIES.masuk;
  const track = over ? (lebihBuruk ? "#fde2e2" : "#dcfce7") : "#dbeafe";
  return (
    <div className="h-2 rounded-full overflow-hidden" style={{ background: track }} role="meter" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, p)}%`, background: fill }} />
    </div>
  );
}
