import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Filter, Paperclip, Plus, Search, X } from "lucide-react";
import { keuanganApi, getApiError, type KeuTransaksiFilter } from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatHariTanggal, formatRupiah } from "../../../lib/format";
import { JENIS_META, STATUS_META, downloadBlob } from "../../../lib/keuangan";
import { AkunSelect, Card, Empty, JenisBadge, KategoriSelect, KeuShell, Loading, PageHeader, StatusBadge } from "../../../components/keuangan/ui";

const FILTER_KEYS = ["search", "jenis", "status", "akunId", "kategoriId", "sumber", "dari", "sampai"] as const;

export default function KeuanganTransaksi() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const canManage = hasPermission("keuangan.manage");
  const [page, setPage] = useState(1);
  const [showFilter, setShowFilter] = useState(() => FILTER_KEYS.some((k) => k !== "search" && params.get(k)));
  const [exporting, setExporting] = useState(false);

  // Filter disimpan di URL supaya bisa dibagikan / dibuka dari dashboard
  const filter: KeuTransaksiFilter = useMemo(
    () => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || undefined]).filter(([, v]) => v)),
    [params]
  );
  const setFilter = (key: (typeof FILTER_KEYS)[number], value: string | number | null | undefined) => {
    const next = new URLSearchParams(params);
    if (value == null || value === "") next.delete(key);
    else next.set(key, String(value));
    setParams(next, { replace: true });
    setPage(1);
  };
  const activeCount = FILTER_KEYS.filter((k) => k !== "search" && params.get(k)).length;

  const akun = useQuery({ queryKey: ["keuangan", "akun"], queryFn: () => keuanganApi.akun().then((r) => r.data) });
  const kategori = useQuery({ queryKey: ["keuangan", "kategori"], queryFn: () => keuanganApi.kategori().then((r) => r.data) });
  const { data, isLoading } = useQuery({
    queryKey: ["keuangan", "transaksi", filter, page],
    queryFn: () => keuanganApi.transaksi({ ...filter, page, limit: 20 }).then((r) => r.data),
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await keuanganApi.exportTransaksi(filter);
      downloadBlob(res.data, `transaksi-keuangan${filter.dari ? `-${filter.dari}` : ""}${filter.sampai ? `-sd-${filter.sampai}` : ""}.csv`);
    } catch (err) {
      toast.error(getApiError(err, "Gagal export"));
    } finally {
      setExporting(false);
    }
  };

  const open = (id: number) => navigate(`/admin/keuangan/transaksi/${id}`);
  const th = "text-left px-4 py-3 font-semibold text-gray-600 whitespace-nowrap";

  return (
    <KeuShell>
      <PageHeader
        title="Transaksi"
        subtitle={data ? `${data.pagination.total} transaksi` : "Memuat..."}
        actions={
          canManage && (
            <>
              {(["pemasukan", "pengeluaran", "transfer"] as const).map((j, i) => (
                <button
                  key={j}
                  onClick={() => navigate(`/admin/keuangan/transaksi/new?jenis=${j}`)}
                  className={`${i === 0 ? "btn-primary py-2" : "btn-outline py-1.5"} flex items-center gap-2 px-4`}
                >
                  <Plus className="w-4 h-4" /> {JENIS_META[j].label}
                </button>
              ))}
              <button onClick={() => navigate("/admin/keuangan/transaksi/import")} className="btn-outline py-1.5 flex items-center gap-2 px-4" title="Input banyak transaksi sekaligus dari Excel">
                <FileSpreadsheet className="w-4 h-4" /> Import Excel
              </button>
            </>
          )
        }
      />

      <Card bodyClassName="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              className="input-field pl-9"
              placeholder="Cari nomor bukti, keterangan, pihak, referensi..."
              value={filter.search ?? ""}
              onChange={(e) => setFilter("search", e.target.value)}
            />
          </div>
          <select className="input-field w-auto" value={filter.jenis ?? ""} onChange={(e) => setFilter("jenis", e.target.value)} aria-label="Jenis">
            <option value="">Semua Jenis</option>
            {Object.entries(JENIS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="input-field w-auto" value={filter.status ?? ""} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">Semua Status</option>
            <option value="perlu_tindakan">Perlu tindakan (draft/diajukan/ditolak)</option>
            {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <button onClick={() => setShowFilter((s) => !s)} className="flex items-center gap-2 px-3 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50">
            <Filter className="w-4 h-4" /> Filter lain {activeCount > 0 && <span className="bg-primary-700 text-white text-xs rounded-full px-1.5">{activeCount}</span>}
          </button>
          <button onClick={exportCsv} disabled={exporting} className="flex items-center gap-2 px-3 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <Download className="w-4 h-4" /> {exporting ? "Mengekspor..." : "Export CSV"}
          </button>
        </div>

        {showFilter && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-gray-100">
            <div>
              <label className="label-field">Dari tanggal</label>
              <input type="date" className="input-field" value={filter.dari ?? ""} onChange={(e) => setFilter("dari", e.target.value)} />
            </div>
            <div>
              <label className="label-field">Sampai tanggal</label>
              <input type="date" className="input-field" value={filter.sampai ?? ""} onChange={(e) => setFilter("sampai", e.target.value)} />
            </div>
            <div>
              <label className="label-field">Akun</label>
              <AkunSelect akun={akun.data ?? []} value={filter.akunId ? Number(filter.akunId) : null} onChange={(v) => setFilter("akunId", v)} placeholder="Semua akun" onlyActive={false} />
            </div>
            <div>
              <label className="label-field">Kategori</label>
              <KategoriSelect kategori={kategori.data ?? []} value={filter.kategoriId ? Number(filter.kategoriId) : null} onChange={(v) => setFilter("kategoriId", v)} placeholder="Semua kategori" allowGroups />
            </div>
            <div>
              <label className="label-field">Sumber</label>
              <select className="input-field" value={filter.sumber ?? ""} onChange={(e) => setFilter("sumber", e.target.value)}>
                <option value="">Semua sumber</option>
                <option value="manual">Input manual</option>
                <option value="berita_acara">Berita acara</option>
              </select>
            </div>
            {activeCount > 0 && (
              <button
                onClick={() => { setParams(filter.search ? { search: filter.search } : {}, { replace: true }); setPage(1); }}
                className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 justify-self-start"
              >
                <X className="w-4 h-4" /> Reset filter
              </button>
            )}
          </div>
        )}
      </Card>

      {/* Ringkasan sesuai filter (hanya transaksi posted) */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Pemasukan (posted)", value: data.ringkasan.masuk, cls: "text-green-700" },
            { label: "Pengeluaran (posted)", value: data.ringkasan.keluar, cls: "text-red-600" },
            { label: "Selisih", value: data.ringkasan.selisih, cls: data.ringkasan.selisih < 0 ? "text-red-600" : "text-gray-900" },
            { label: "Transfer antar akun", value: data.ringkasan.transfer, cls: "text-blue-700" },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl shadow-sm px-4 py-3">
              <p className="text-xs text-gray-500">{s.label}</p>
              <p className={`text-lg font-bold tabular-nums ${s.cls}`}>{formatRupiah(s.value)}</p>
            </div>
          ))}
        </div>
      )}

      <Card bodyClassName="">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className={th}>Tanggal</th>
                <th className={th}>No. Bukti</th>
                <th className={th}>Jenis</th>
                <th className={th}>Keterangan</th>
                <th className={th}>Akun</th>
                <th className={`${th} text-right`}>Jumlah</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading && <tr><td colSpan={7}><Loading /></td></tr>}
              {!isLoading && data?.data.length === 0 && (
                <tr><td colSpan={7}><Empty text="Tidak ada transaksi yang cocok dengan filter" /></td></tr>
              )}
              {data?.data.map((t) => (
                <tr key={t.id} onClick={() => open(t.id)} className={`hover:bg-gray-50 cursor-pointer ${t.status === "batal" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-700">{formatHariTanggal(t.tanggal)}</td>
                  <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-gray-700">{t.nomor ?? <span className="text-gray-400 font-sans">belum ada</span>}</td>
                  <td className="px-4 py-3"><JenisBadge jenis={t.jenis} /></td>
                  <td className="px-4 py-3 min-w-[220px]">
                    <p className="text-gray-800 flex items-center gap-1.5">
                      {t.keterangan}
                      {t.jumlahLampiran > 0 && <Paperclip className="w-3.5 h-3.5 text-gray-400" aria-label={`${t.jumlahLampiran} lampiran`} />}
                    </p>
                    <p className="text-xs text-gray-500">
                      {[t.kategori, t.pihak, t.sumber === "berita_acara" ? "dari berita acara" : null].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                    {t.akunNama}{t.akunTujuanNama && <> → {t.akunTujuanNama}</>}
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${t.jenis === "pemasukan" ? "text-green-700" : t.jenis === "pengeluaran" ? "text-red-600" : "text-blue-700"}`}>
                    {JENIS_META[t.jenis].sign}{formatRupiah(t.total)}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data && data.pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-gray-100">
            <p className="text-sm text-gray-500">Halaman {data.pagination.page} dari {data.pagination.totalPages}</p>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border hover:bg-gray-50 disabled:opacity-40" aria-label="Sebelumnya">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button disabled={page === data.pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border hover:bg-gray-50 disabled:opacity-40" aria-label="Berikutnya">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </Card>
      <p className="text-xs text-gray-400 px-1">Total di atas hanya menghitung transaksi berstatus Posted. Gunakan filter Status untuk melihat draft / pengajuan.</p>
    </KeuShell>
  );
}
