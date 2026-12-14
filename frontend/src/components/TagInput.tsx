import { useState } from "react";
import { Plus, X } from "lucide-react";
import { cleanText } from "../lib/ibadah";

// Input daftar nama/teks (bisa lebih dari satu). Enter / tombol Tambah / pindah fokus = tambahkan.
export default function TagInput({
  value,
  onChange,
  placeholder,
  maxLength = 255,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState("");

  const add = () => {
    const v = cleanText(draft);
    if (!v) return;
    onChange([...value, v]);
    setDraft("");
  };

  return (
    <div>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 mb-2">
          {value.map((v, i) => (
            <li key={`${i}-${v}`} className="inline-flex items-center gap-1 bg-primary-50 text-primary-800 text-sm rounded-full pl-3 pr-1 py-0.5">
              {v}
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                className="p-0.5 rounded-full hover:bg-primary-100"
                aria-label={`Hapus ${v}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          className="input-field"
          value={draft}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          className="flex-shrink-0 flex items-center gap-1 px-3 rounded-lg text-sm font-medium text-primary-700 border border-primary-200 hover:bg-primary-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" /> Tambah
        </button>
      </div>
    </div>
  );
}

// Tampilan read-only dari daftar TagInput
export function TagList({ value }: { value: string[] }) {
  if (!value.length) return <p className="text-sm text-gray-400">-</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {value.map((v, i) => (
        <li key={`${i}-${v}`} className="bg-gray-100 text-gray-800 text-sm rounded-full px-3 py-0.5">{v}</li>
      ))}
    </ul>
  );
}
