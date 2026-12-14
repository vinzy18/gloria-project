import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Music, Plus, X } from "lucide-react";
import { cleanText } from "../lib/ibadah";

const MAX_SUGGESTIONS = 8;

// Dropdown lagu yang bisa diketik bebas. Judul yang belum ada di daftar ditandai "Baru"
// dan akan otomatis masuk ke master lagu saat berita acara disimpan.
export default function LaguPicker({
  value,
  onChange,
  options,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  options: string[];
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const optionByLower = useMemo(() => new Map(options.map((o) => [o.toLowerCase(), o])), [options]);
  const q = cleanText(query);
  const qLower = q.toLowerCase();

  const items = useMemo(() => {
    const selected = new Set(value.map((v) => v.toLowerCase()));
    const matches = options
      .filter((o) => !selected.has(o.toLowerCase()) && o.toLowerCase().includes(qLower))
      .slice(0, MAX_SUGGESTIONS)
      .map((judul) => ({ judul, isNew: false }));
    return q && !optionByLower.has(qLower) ? [...matches, { judul: q, isNew: true }] : matches;
  }, [options, optionByLower, q, qLower, value]);

  const pick = (judul: string) => {
    // Pakai penulisan yang sudah ada di master kalau judulnya sama (beda huruf besar/kecil)
    const v = optionByLower.get(judul.toLowerCase()) ?? cleanText(judul);
    if (!v) return;
    onChange([...value, v]);
    setQuery("");
    setHighlight(0);
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...value];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ol className="divide-y divide-gray-100 rounded-lg border border-gray-200">
          {value.map((judul, i) => (
            <li key={`${i}-${judul}`} className="flex items-center gap-2 px-3 py-2">
              <span className="w-6 text-sm text-gray-400 tabular-nums">{i + 1}.</span>
              <span className="flex-1 min-w-0 text-sm text-gray-800 break-words">{judul}</span>
              {!optionByLower.has(judul.toLowerCase()) && (
                <span className="text-[11px] font-semibold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">Baru</span>
              )}
              <div className="flex items-center">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30" aria-label="Naikkan">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30" aria-label="Turunkan">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="p-1 rounded text-red-500 hover:bg-red-50" aria-label={`Hapus ${judul}`}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="relative">
        <Music className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          className="input-field pl-9"
          placeholder="Cari atau ketik judul lagu, lalu Enter..."
          maxLength={255}
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setHighlight(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHighlight((h) => Math.min(h + 1, items.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Escape") setOpen(false);
            else if (e.key === "Enter") {
              e.preventDefault();
              if (open && items[highlight]) pick(items[highlight].judul);
              else if (q) pick(q);
            }
          }}
        />
        {open && items.length > 0 && (
          <ul
            // preventDefault supaya input tidak blur sebelum klik terproses
            onMouseDown={(e) => e.preventDefault()}
            className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1"
          >
            {items.map((it, i) => (
              <li key={`${it.isNew}-${it.judul}`}>
                <button
                  type="button"
                  onClick={() => pick(it.judul)}
                  onMouseEnter={() => setHighlight(i)}
                  className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 ${i === highlight ? "bg-primary-50 text-primary-800" : "text-gray-700"}`}
                >
                  {it.isNew ? (
                    <><Plus className="w-4 h-4 flex-shrink-0" /> Tambah lagu baru: <span className="font-semibold">"{it.judul}"</span></>
                  ) : (
                    it.judul
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
