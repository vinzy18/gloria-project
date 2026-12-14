import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertTriangle, ArrowDownCircle, ArrowRightLeft, ArrowUpCircle, BookCheck, ClipboardList, Landmark, Plus, Wallet,
} from "lucide-react";
import { keuanganApi, getApiError } from "../../../lib/api";
import { hasPermission } from "../../../lib/auth";
import { formatHariTanggal, formatRupiah } from "../../../lib/format";
import { BULAN_SINGKAT, JENIS_META, NAMA_BULAN, TIPE_AKUN_LABEL } from "../../../lib/keuangan";
import { Card, Empty, KeuShell, Loading, Money, PageHeader, StatTile } from "../../../components/keuangan/ui";
import { HBarList, Meter, MonthlyFlowChart, SaldoLineChart, SERIES } from "../../../components/keuangan/charts";

export default function KeuanganDashboard() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const tahunIni = new Date().getFullYear();
  const [tahun, setTahun] = useState(tahunIni);
  const canManage = hasPermission("keuangan.manage");
  const canApprove = hasPermission("keuangan.approve");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["keuangan", "ringkasan", tahun],
    queryFn: () => keuanganApi.ringkasan(tahun).then((r) => r.data),
  });
  const ba = useQuery({
    queryKey: ["keuangan", "ba-belum"],
    queryFn: () => keuanganApi.beritaAcaraBelumDibukukan().then((r) => r.data),
  });

  const bukukan = useMutation({
    mutationFn: (id: number) => keuanganApi.bukukanBeritaAcara(id),
    onSuccess: ({ data }) => {
      qc.invalidateQueries({ queryKey: ["keuangan"] });
      toast.success(data.message);
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  // Tahun berjalan: grafik saldo hanya sampai bulan ini
  const sampaiBulan = tahun === tahunIni ? new Date().getMonth() + 1 : 12;
  const bulanIniNama = NAMA_BULAN[new Date().getMonth()];

  return (
    <KeuShell>
      <PageHeader
        title="Keuangan"
        subtitle="Ringkasan kas, arus kas & anggaran gereja"
        actions={
          <>
            <select className="input-field w-auto" value={tahun} onChange={(e) => setTahun(Number(e.target.value))} aria-label="Tahun">
              {Array.from({ length: 6 }, (_, i) => tahunIni - 4 + i).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {canManage && (
              <>
                <button onClick={() => navigate("/admin/keuangan/transaksi/new?jenis=pemasukan")} className="btn-primary flex items-center gap-2 py-2 px-4">
                  <Plus className="w-4 h-4" /> Pemasukan
                </button>
                <button onClick={() => navigate("/admin/keuangan/transaksi/new?jenis=pengeluaran")} className="btn-outline flex items-center gap-2 py-1.5 px-4">
                  <Plus className="w-4 h-4" /> Pengeluaran
                </button>
              </>
            )}
          </>
        }
      />

      {isLoading ? (
        <Loading />
      ) : isError || !data ? (
        <Card><Empty text="Gagal memuat ringkasan keuangan" /></Card>
      ) : (
        <>
          {/* Peringatan yang perlu ditindaklanjuti */}
          {(data.perluTindakan.diajukan > 0 || data.perluTindakan.ditolak > 0 || data.beritaAcaraBelumDibukukan > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {data.perluTindakan.diajukan > 0 && (
                <Link to="/admin/keuangan/transaksi?status=diajukan" className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm hover:bg-amber-100">
                  <ClipboardList className="w-5 h-5 text-amber-600 flex-shrink-0" />
                  <span><b>{data.perluTindakan.diajukan}</b> transaksi menunggu approval{canApprove ? " Anda" : ""}</span>
                </Link>
              )}
              {data.perluTindakan.ditolak > 0 && (
                <Link to="/admin/keuangan/transaksi?status=ditolak" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm hover:bg-red-100">
                  <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0" />
                  <span><b>{data.perluTindakan.ditolak}</b> transaksi dikembalikan & perlu revisi</span>
                </Link>
              )}
              {data.beritaAcaraBelumDibukukan > 0 && (
                <a href="#ba-belum" className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm hover:bg-blue-100">
                  <BookCheck className="w-5 h-5 text-blue-600 flex-shrink-0" />
                  <span><b>{data.beritaAcaraBelumDibukukan}</b> berita acara keuangan belum dibukukan</span>
                </a>
              )}
            </div>
          )}

          {/* Angka utama */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="sm:col-span-2 xl:col-span-1 bg-primary-800 text-white rounded-xl shadow-sm p-5">
              <p className="text-sm text-primary-100 flex items-center gap-2"><Wallet className="w-4 h-4" /> Total saldo kas & bank</p>
              <p className={`text-3xl sm:text-4xl font-bold mt-2 break-words ${data.totalSaldo < 0 ? "text-red-300" : ""}`}>{formatRupiah(data.totalSaldo)}</p>
              <p className="text-xs text-primary-200 mt-1">{data.akun.length} akun aktif · posisi terkini</p>
            </div>
            <StatTile
              label={`Pemasukan ${bulanIniNama}`}
              value={formatRupiah(data.bulanIni.masuk)}
              icon={<ArrowDownCircle className="w-4 h-4" />}
              tone="good"
              sub={`${data.bulanIni.transaksi} transaksi posted bulan ini`}
            />
            <StatTile
              label={`Pengeluaran ${bulanIniNama}`}
              value={formatRupiah(data.bulanIni.keluar)}
              icon={<ArrowUpCircle className="w-4 h-4" />}
              tone="bad"
              sub={<>Selisih <Money value={data.bulanIni.masuk - data.bulanIni.keluar} colored /></>}
            />
            <StatTile
              label={`Surplus / defisit ${tahun}`}
              value={<Money value={data.tahunIni.masuk - data.tahunIni.keluar} />}
              icon={<ArrowRightLeft className="w-4 h-4" />}
              sub={<>Masuk {formatRupiah(data.tahunIni.masuk)} · Keluar {formatRupiah(data.tahunIni.keluar)}</>}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card title={`Arus kas bulanan ${tahun}`} className="xl:col-span-2">
              <MonthlyFlowChart data={data.bulanan.map((b) => ({ label: BULAN_SINGKAT[b.bulan - 1], masuk: b.masuk, keluar: b.keluar }))} />
            </Card>
            <Card title="Saldo per akun" action={<Link to="/admin/keuangan/master" className="text-sm text-primary-700 hover:underline">Kelola</Link>}>
              {data.akun.length === 0 ? (
                <Empty text="Belum ada akun kas" />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {data.akun.map((a) => (
                    <li key={a.id}>
                      <Link to={`/admin/keuangan/buku-kas?akunId=${a.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-gray-50 -mx-2 px-2 rounded-lg">
                        <span className="flex items-center gap-3 min-w-0">
                          <span className="p-2 rounded-lg bg-primary-50 text-primary-700">
                            {a.tipe === "bank" ? <Landmark className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-gray-800 truncate">{a.nama}</span>
                            <span className="block text-xs text-gray-500">{a.kode} · {TIPE_AKUN_LABEL[a.tipe]}{a.isActive ? "" : " · nonaktif"}</span>
                          </span>
                        </span>
                        <Money value={a.saldo} className="text-sm font-semibold" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <Card title={`Saldo akhir bulan ${tahun}`} className="xl:col-span-2">
              <p className="text-xs text-gray-500 -mt-2 mb-2">Total semua akun kas & bank di akhir tiap bulan</p>
              <SaldoLineChart data={data.bulanan.slice(0, sampaiBulan).map((b) => ({ label: BULAN_SINGKAT[b.bulan - 1], value: b.saldo }))} />
            </Card>
            <Card title={`Anggaran ${tahun}`} action={<Link to="/admin/keuangan/laporan?tab=anggaran" className="text-sm text-primary-700 hover:underline">Detail</Link>}>
              <div className="space-y-5">
                {(["pemasukan", "pengeluaran"] as const).map((j) => {
                  const a = data.anggaran[j];
                  const persen = a.anggaran ? Math.round((a.realisasi / a.anggaran) * 1000) / 10 : null;
                  return (
                    <div key={j}>
                      <div className="flex items-baseline justify-between text-sm mb-1.5">
                        <span className="font-medium text-gray-700 capitalize">{j}</span>
                        <span className="text-gray-500">{persen != null ? `${persen.toLocaleString("id-ID")}%` : "Belum ada anggaran"}</span>
                      </div>
                      <Meter persen={persen} lebihBuruk={j === "pengeluaran"} />
                      <p className="text-xs text-gray-500 mt-1.5 tabular-nums">
                        {formatRupiah(a.realisasi)} dari {formatRupiah(a.anggaran)}
                      </p>
                      {j === "pengeluaran" && persen != null && persen > 100 && (
                        <p className="text-xs text-red-700 mt-1 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Melebihi anggaran</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title={`Pengeluaran terbesar ${tahun}`}>
              {data.topPengeluaran.length ? (
                <HBarList color={SERIES.keluar} items={data.topPengeluaran.map((k) => ({ label: `${k.kode} ${k.nama}`, value: k.total }))} />
              ) : (
                <Empty text="Belum ada pengeluaran" />
              )}
            </Card>
            <Card title={`Komposisi pemasukan ${tahun}`}>
              {data.komposisiPemasukan.length ? (
                <HBarList items={data.komposisiPemasukan.map((k) => ({ label: `${k.kode} ${k.nama}`, value: k.total }))} />
              ) : (
                <Empty text="Belum ada pemasukan" />
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title="Transaksi terakhir" action={<Link to="/admin/keuangan/transaksi" className="text-sm text-primary-700 hover:underline">Semua transaksi</Link>}>
              {data.transaksiTerakhir.length === 0 ? (
                <Empty text="Belum ada transaksi posted" />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {data.transaksiTerakhir.map((t) => (
                    <li key={t.id}>
                      <Link to={`/admin/keuangan/transaksi/${t.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-gray-50 -mx-2 px-2 rounded-lg">
                        <span className="min-w-0">
                          <span className="block text-sm text-gray-800 truncate">{t.keterangan}</span>
                          <span className="block text-xs text-gray-500">{t.nomor} · {formatHariTanggal(t.tanggal)} · {t.akunNama}</span>
                        </span>
                        <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${t.jenis === "pemasukan" ? "text-green-700" : t.jenis === "pengeluaran" ? "text-red-600" : "text-blue-700"}`}>
                          {JENIS_META[t.jenis].sign}{formatRupiah(t.total)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title={<span id="ba-belum">Berita acara belum dibukukan</span>}>
              {ba.isLoading ? (
                <Loading />
              ) : !ba.data?.length ? (
                <Empty text="Semua berita acara keuangan sudah dibukukan" />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {ba.data.map((b) => (
                    <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <Link to={`/admin/berita-acara/keuangan/${b.id}`} className="block text-sm font-medium text-gray-800 hover:underline">
                          {b.jenisIbadah} — {formatHariTanggal(b.tanggalIbadah)}
                        </Link>
                        <p className="text-xs text-gray-500 tabular-nums">
                          Masuk {formatRupiah(b.jumlahPemasukan)} · Keluar {formatRupiah(b.jumlahPengeluaran)}
                        </p>
                      </div>
                      {canApprove && (
                        <button
                          onClick={() => bukukan.mutate(b.id)}
                          disabled={bukukan.isPending}
                          className="flex items-center gap-1.5 text-sm font-semibold text-primary-700 border border-primary-200 hover:bg-primary-50 px-3 py-1.5 rounded-lg disabled:opacity-50"
                        >
                          <BookCheck className="w-4 h-4" /> Bukukan
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </KeuShell>
  );
}
