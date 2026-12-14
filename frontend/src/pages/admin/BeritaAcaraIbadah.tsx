import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Plus, Search, Eye, Edit2, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import AdminSidebar from "../../components/AdminSidebar";
import ConfirmDialog from "../../components/ConfirmDialog";
import { ibadahApi, getApiError, type BeritaAcaraIbadahSummary } from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import { formatHariTanggal } from "../../lib/format";

export default function AdminBeritaAcaraIbadah() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canManage = hasPermission("ibadah.manage");

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<BeritaAcaraIbadahSummary | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["berita-acara-ibadah", search, page],
    queryFn: () => ibadahApi.list({ search: search || undefined, page, limit: 10 }).then((r) => r.data),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => ibadahApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["berita-acara-ibadah"] });
      toast.success("Berita acara ibadah berhasil dihapus");
    },
    onError: (err) => toast.error(getApiError(err, "Gagal menghapus berita acara ibadah")),
  });

  const open = (id: number) => navigate(`/admin/berita-acara/ibadah/${id}`);
  const th = "text-left px-4 py-3 font-semibold text-gray-600 whitespace-nowrap";

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-gray-100 overflow-hidden">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Berita Acara Ibadah</h1>
            <p className="text-gray-500 text-sm">
              {data ? `${data.pagination.total} total berita acara` : "Memuat..."}
            </p>
          </div>
          {canManage && (
            <button onClick={() => navigate("/admin/berita-acara/ibadah/new")} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> Buat Berita Acara
            </button>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4 mb-4">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              className="input-field pl-9"
              placeholder="Cari ibadah, khadim, atau PJI..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className={th}>Hari/Tanggal</th>
                  <th className={th}>Ibadah</th>
                  <th className={th}>Khadim</th>
                  <th className={th}>PJI</th>
                  <th className={th}>Kolom Petugas</th>
                  <th className={`${th} text-right`}>Kehadiran (L/P/Total)</th>
                  <th className={`${th} text-right`}>Pelsus Hadir</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {isLoading && (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-gray-400">
                      <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-primary-200 border-t-primary-700 mb-2" />
                      <p>Memuat data...</p>
                    </td>
                  </tr>
                )}
                {!isLoading && data?.data.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-gray-400">Tidak ada data yang ditemukan</td>
                  </tr>
                )}
                {data?.data.map((m) => (
                  <tr key={m.id} onClick={() => open(m.id)} className="hover:bg-gray-50 transition-colors cursor-pointer">
                    <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">{formatHariTanggal(m.tanggalIbadah)}</td>
                    <td className="px-4 py-3 text-gray-600">{m.jenisIbadah}</td>
                    <td className="px-4 py-3 text-gray-600">{m.khadim}</td>
                    <td className="px-4 py-3 text-gray-600">{m.pji || "-"}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{m.kolomPetugasName || "-"}</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <span className="text-gray-500">{m.jumlahLaki} / {m.jumlahPerempuan} / </span>
                      <span className="font-semibold text-gray-800">{m.jumlahTotal}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-gray-600">
                      {m.pelsusTotal ? `${m.pelsusHadir}/${m.pelsusTotal}` : "-"}
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => open(m.id)}
                          className={`p-1.5 rounded-lg transition-colors ${canManage ? "text-primary-600 hover:bg-primary-50" : "text-gray-500 hover:bg-gray-100"}`}
                          title={canManage ? "Edit" : "Detail"}
                        >
                          {canManage ? <Edit2 className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        {canManage && (
                          <button
                            onClick={() => setToDelete(m)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition-colors"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data && data.pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-gray-100">
              <p className="text-sm text-gray-500">
                Halaman {data.pagination.page} dari {data.pagination.totalPages} ({data.pagination.total} data)
              </p>
              <div className="flex gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="p-2 rounded-lg border hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  disabled={page === data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-2 rounded-lg border hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={!!toDelete}
        title="Hapus Berita Acara Ibadah?"
        message={toDelete ? `Berita acara ${toDelete.jenisIbadah} (${formatHariTanggal(toDelete.tanggalIbadah)}) akan dihapus permanen.` : ""}
        onConfirm={() => { deleteMutation.mutate(toDelete!.id); setToDelete(null); }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
