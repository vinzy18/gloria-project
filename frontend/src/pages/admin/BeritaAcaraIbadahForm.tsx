import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { format } from "date-fns";
import { ArrowLeft, CheckCheck, RotateCcw, Save } from "lucide-react";
import AdminSidebar from "../../components/AdminSidebar";
import TagInput, { TagList } from "../../components/TagInput";
import LaguPicker from "../../components/LaguPicker";
import {
  ibadahApi,
  getApiError,
  type BeritaAcaraIbadah,
  type BeritaAcaraIbadahPayload,
  type MasterKolom,
  type MasterLagu,
  type MasterPelsusIbadah,
  type PresensiPelsus,
  type PresensiStatus,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import { formatDate, formatHariTanggal } from "../../lib/format";
import { JENIS_IBADAH_LAINNYA, JENIS_IBADAH_OPTIONS } from "../../lib/beritaAcara";
import { PRESENSI_META, PRESENSI_ORDER, groupByKategori, pelsusSubLabel } from "../../lib/ibadah";

const LIST_PATH = "/admin/berita-acara/ibadah";

// ─── Small UI pieces ─────────────────────────────────────────────────────────

const Card = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="bg-white rounded-xl shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-gray-100">
      <h2 className="font-semibold text-primary-800">{title}</h2>
      {action}
    </div>
    <div className="p-4 sm:p-6">{children}</div>
  </section>
);

const ViewField = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <p className="text-sm text-gray-500">{label}</p>
    <div className="text-sm font-medium text-gray-800">{children || "-"}</div>
  </div>
);

// Dropdown nama Pelsus dikelompokkan per kategori. Nilai yang tersimpan = nama.
function PelsusSelect({
  value,
  onChange,
  pelsus,
}: {
  value: string;
  onChange: (v: string) => void;
  pelsus: MasterPelsusIbadah[];
}) {
  const groups = groupByKategori(pelsus);
  // Nama lama yang sudah tidak ada di data Pelsus aktif tetap ditampilkan
  const missing = value && !pelsus.some((p) => p.name === value);
  return (
    <select className="input-field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">-- Pilih Pelsus --</option>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.items.map((p) => (
            <option key={p.id} value={p.name}>
              {p.name}{p.kategori && p.pelayanan ? ` (${p.pelayanan})` : ""}
            </option>
          ))}
        </optgroup>
      ))}
      {missing && <option value={value}>{value}</option>}
    </select>
  );
}

function CountInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      className="input-field text-right tabular-nums"
      placeholder="0"
      value={value ?? ""}
      onChange={(e) => {
        const n = parseInt(e.target.value, 10);
        onChange(Number.isNaN(n) ? null : Math.max(0, n));
      }}
    />
  );
}

// ─── Page (loader) ───────────────────────────────────────────────────────────

export default function AdminBeritaAcaraIbadahForm() {
  const { id } = useParams();
  const recordId = id && id !== "new" ? Number(id) : null;
  const canManage = hasPermission("ibadah.manage");

  const pelsus = useQuery({
    queryKey: ["ibadah-master-pelsus"],
    queryFn: () => ibadahApi.masterPelsus().then((r) => r.data),
  });
  const kolom = useQuery({
    queryKey: ["ibadah-master-kolom"],
    queryFn: () => ibadahApi.masterKolom().then((r) => r.data),
  });
  const lagu = useQuery({
    queryKey: ["ibadah-master-lagu"],
    queryFn: () => ibadahApi.masterLagu().then((r) => r.data),
  });
  const record = useQuery({
    queryKey: ["berita-acara-ibadah", "detail", recordId],
    queryFn: () => ibadahApi.get(recordId!).then((r) => r.data),
    enabled: recordId != null,
  });

  const loading = pelsus.isLoading || kolom.isLoading || lagu.isLoading || (recordId != null && record.isLoading);
  const failed = pelsus.isError || kolom.isError || lagu.isError || record.isError || (recordId == null && !canManage);

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-gray-100 overflow-hidden">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="text-center py-24 text-gray-400">
            <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-primary-200 border-t-primary-700 mb-2" />
            <p>Memuat data...</p>
          </div>
        ) : failed ? (
          <div className="text-center py-24 text-gray-500">
            <p>Gagal memuat berita acara ibadah.</p>
            <Link to={LIST_PATH} className="text-primary-700 font-medium hover:underline">Kembali ke daftar</Link>
          </div>
        ) : (
          // key: reset state form setiap kali data dari server berubah (setelah simpan)
          <FormBody
            key={record.data ? `${record.data.id}-${record.data.updatedAt}` : "new"}
            record={record.data ?? null}
            pelsus={pelsus.data!}
            kolom={kolom.data!}
            lagu={lagu.data!}
            readOnly={!canManage}
          />
        )}
      </main>
    </div>
  );
}

// ─── Form body ───────────────────────────────────────────────────────────────

// Presensi awal: data tersimpan + Pelsus aktif yang belum tercatat (default Tidak Hadir)
function initialPresensi(record: BeritaAcaraIbadah | null, pelsus: MasterPelsusIbadah[]): PresensiPelsus[] {
  const saved = record?.presensi ?? [];
  const savedIds = new Set(saved.map((p) => p.pelsusId));
  const baru = pelsus
    .filter((p) => !savedIds.has(p.id))
    .map((p): PresensiPelsus => ({
      pelsusId: p.id,
      nama: p.name,
      kategori: p.kategori,
      jabatan: p.jabatan,
      pelayanan: p.pelayanan,
      status: "tidak_hadir",
    }));
  return [...saved, ...baru];
}

function FormBody({
  record,
  pelsus,
  kolom,
  lagu: masterLagu,
  readOnly,
}: {
  record: BeritaAcaraIbadah | null;
  pelsus: MasterPelsusIbadah[];
  kolom: MasterKolom[];
  lagu: MasterLagu[];
  readOnly: boolean;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Data ibadah
  const initialJenis = record?.jenisIbadah ?? JENIS_IBADAH_OPTIONS[0];
  const isPreset = (JENIS_IBADAH_OPTIONS as readonly string[]).includes(initialJenis);
  const [jenisSelect, setJenisSelect] = useState(isPreset ? initialJenis : JENIS_IBADAH_LAINNYA);
  const [jenisLainnya, setJenisLainnya] = useState(isPreset ? "" : initialJenis);
  const [tanggalIbadah, setTanggalIbadah] = useState(record?.tanggalIbadah ?? format(new Date(), "yyyy-MM-dd"));
  const [khadim, setKhadim] = useState(record?.khadim ?? "");
  const jenisIbadah = jenisSelect === JENIS_IBADAH_LAINNYA ? jenisLainnya.trim() : jenisSelect;

  // Petugas
  const [pji, setPji] = useState(record?.pji ?? "");
  const [pendampingKhadim, setPendampingKhadim] = useState(record?.pendampingKhadim ?? "");
  const [petugasPersembahan, setPetugasPersembahan] = useState(record?.petugasPersembahan ?? "");
  const [kolomPetugasId, setKolomPetugasId] = useState<number | null>(record?.kolomPetugasId ?? null);
  const [pembawaKantong, setPembawaKantong] = useState<string[]>(record?.pembawaKantong ?? []);
  const [pemusik, setPemusik] = useState<string[]>(record?.pemusik ?? []);
  const [kantoria, setKantoria] = useState<string[]>(record?.kantoria ?? []);
  const [pujiPujian, setPujiPujian] = useState<string[]>(record?.pujiPujian ?? []);

  // Lagu & kehadiran
  const [lagu, setLagu] = useState<string[]>(record?.lagu ?? []);
  const [jumlahLaki, setJumlahLaki] = useState<number | null>(record ? record.jumlahLaki : null);
  const [jumlahPerempuan, setJumlahPerempuan] = useState<number | null>(record ? record.jumlahPerempuan : null);
  const jumlahTotal = (jumlahLaki ?? 0) + (jumlahPerempuan ?? 0);

  // Presensi Pelsus (index = posisi di array, dipakai sebagai id baris)
  const [presensi, setPresensi] = useState<PresensiPelsus[]>(() =>
    readOnly ? record?.presensi ?? [] : initialPresensi(record, pelsus)
  );
  const presensiGroups = useMemo(
    () => groupByKategori(presensi.map((p, idx) => ({ ...p, idx }))),
    [presensi]
  );
  const presensiCount = useMemo(() => {
    const c: Record<PresensiStatus, number> = { hadir: 0, terlambat: 0, tidak_hadir: 0 };
    presensi.forEach((p) => c[p.status]++);
    return c;
  }, [presensi]);

  const setStatus = (idx: number, status: PresensiStatus) =>
    setPresensi((prev) => prev.map((p, i) => (i === idx ? { ...p, status } : p)));
  const setAllStatus = (status: PresensiStatus) => setPresensi((prev) => prev.map((p) => ({ ...p, status })));

  const laguOptions = useMemo(() => masterLagu.map((l) => l.judul), [masterLagu]);

  // ─── Save ──────────────────────────────────────────────────────────────────

  const validate = () => {
    if (!jenisIbadah) return "Jenis ibadah wajib diisi";
    if (!tanggalIbadah) return "Hari/Tanggal ibadah wajib diisi";
    if (!khadim.trim()) return "Khadim wajib diisi";
    return null;
  };

  const buildPayload = (): BeritaAcaraIbadahPayload => ({
    jenisIbadah,
    tanggalIbadah,
    khadim: khadim.trim(),
    pji: pji || null,
    pendampingKhadim: pendampingKhadim || null,
    petugasPersembahan: petugasPersembahan || null,
    kolomPetugasId,
    pembawaKantong,
    pemusik,
    kantoria,
    pujiPujian,
    jumlahLaki: jumlahLaki ?? 0,
    jumlahPerempuan: jumlahPerempuan ?? 0,
    lagu,
    presensi,
  });

  const saveMutation = useMutation({
    mutationFn: () => (record ? ibadahApi.update(record.id, buildPayload()) : ibadahApi.create(buildPayload())),
    onSuccess: ({ data }) => {
      qc.invalidateQueries({ queryKey: ["berita-acara-ibadah"] });
      // Lagu baru sudah masuk master
      qc.invalidateQueries({ queryKey: ["ibadah-master-lagu"] });
      toast.success("Berita acara ibadah berhasil disimpan");
      if (!record) navigate(`${LIST_PATH}/${data.id}`, { replace: true });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  const save = () => {
    const err = validate();
    if (err) return toast.error(err);
    saveMutation.mutate();
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
      {/* Title */}
      <div className="flex items-start gap-3">
        <Link to={LIST_PATH} className="p-2 -ml-2 rounded-lg text-gray-500 hover:bg-gray-200" title="Kembali">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            {record ? "Berita Acara Ibadah" : "Buat Berita Acara Ibadah"}
          </h1>
          <p className="text-gray-500 text-sm">Petugas, lagu & kehadiran ibadah</p>
        </div>
      </div>

      {/* Data ibadah */}
      <Card title="Data Ibadah">
        {readOnly ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ViewField label="Ibadah">{record?.jenisIbadah}</ViewField>
            <ViewField label="Hari/Tanggal">{formatHariTanggal(record?.tanggalIbadah)}</ViewField>
            <ViewField label="Khadim">{record?.khadim}</ViewField>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="label-field">Ibadah <span className="text-red-500">*</span></label>
              <select className="input-field" value={jenisSelect} onChange={(e) => setJenisSelect(e.target.value)}>
                {JENIS_IBADAH_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                <option value={JENIS_IBADAH_LAINNYA}>{JENIS_IBADAH_LAINNYA}</option>
              </select>
              {jenisSelect === JENIS_IBADAH_LAINNYA && (
                <input
                  className="input-field mt-2"
                  placeholder="Nama ibadah"
                  maxLength={100}
                  value={jenisLainnya}
                  onChange={(e) => setJenisLainnya(e.target.value)}
                />
              )}
            </div>
            <div>
              <label className="label-field">Hari/Tanggal Ibadah <span className="text-red-500">*</span></label>
              <input type="date" className="input-field" value={tanggalIbadah} onChange={(e) => setTanggalIbadah(e.target.value)} />
              {tanggalIbadah && <p className="text-xs text-gray-500 mt-1">{formatHariTanggal(tanggalIbadah)}</p>}
            </div>
            <div>
              <label className="label-field">Khadim <span className="text-red-500">*</span></label>
              <input className="input-field" maxLength={255} value={khadim} onChange={(e) => setKhadim(e.target.value)} />
            </div>
          </div>
        )}
      </Card>

      {/* Petugas */}
      <Card title="Petugas Ibadah">
        {readOnly ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ViewField label="PJI / Koordinator Ibadah">{record?.pji}</ViewField>
            <ViewField label="Pendamping Khadim">{record?.pendampingKhadim}</ViewField>
            <ViewField label="Petugas Persembahan">{record?.petugasPersembahan}</ViewField>
            <ViewField label="Kolom Petugas">{record?.kolomPetugasName}</ViewField>
            <ViewField label="Pembawa Kantong Persembahan"><TagList value={pembawaKantong} /></ViewField>
            <ViewField label="Pemusik"><TagList value={pemusik} /></ViewField>
            <ViewField label="Kantoria"><TagList value={kantoria} /></ViewField>
            <ViewField label="Puji-pujian"><TagList value={pujiPujian} /></ViewField>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label-field">PJI / Koordinator Ibadah</label>
              <PelsusSelect value={pji} onChange={setPji} pelsus={pelsus} />
            </div>
            <div>
              <label className="label-field">Pendamping Khadim</label>
              <PelsusSelect value={pendampingKhadim} onChange={setPendampingKhadim} pelsus={pelsus} />
            </div>
            <div>
              <label className="label-field">Petugas Persembahan</label>
              <PelsusSelect value={petugasPersembahan} onChange={setPetugasPersembahan} pelsus={pelsus} />
            </div>
            <div>
              <label className="label-field">Kolom Petugas</label>
              <select
                className="input-field"
                value={kolomPetugasId ?? ""}
                onChange={(e) => setKolomPetugasId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">-- Pilih Kolom --</option>
                {kolom.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                {/* Kolom yang sudah dinonaktifkan tetap tampil untuk data lama */}
                {kolomPetugasId != null && !kolom.some((k) => k.id === kolomPetugasId) && (
                  <option value={kolomPetugasId}>{record?.kolomPetugasName ?? "(tidak aktif)"}</option>
                )}
              </select>
            </div>
            <div>
              <label className="label-field">Pembawa Kantong Persembahan</label>
              <TagInput value={pembawaKantong} onChange={setPembawaKantong} placeholder="Ketik nama, lalu Enter" />
            </div>
            <div>
              <label className="label-field">Pemusik</label>
              <TagInput value={pemusik} onChange={setPemusik} placeholder="Ketik nama, lalu Enter" />
            </div>
            <div>
              <label className="label-field">Kantoria</label>
              <TagInput value={kantoria} onChange={setKantoria} placeholder="Ketik nama, lalu Enter" />
            </div>
            <div>
              <label className="label-field">Puji-pujian</label>
              <TagInput value={pujiPujian} onChange={setPujiPujian} placeholder="Ketik puji-pujian, lalu Enter" />
            </div>
          </div>
        )}
      </Card>

      {/* Lagu */}
      <Card title="Lagu-lagu">
        {readOnly ? (
          lagu.length ? (
            <ol className="list-decimal list-inside space-y-1 text-sm text-gray-800">
              {lagu.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
            </ol>
          ) : (
            <p className="text-sm text-gray-400">Belum ada lagu</p>
          )
        ) : (
          <LaguPicker value={lagu} onChange={setLagu} options={laguOptions} />
        )}
      </Card>

      {/* Jumlah kehadiran */}
      <Card title="Jumlah Kehadiran Jemaat">
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label-field">Laki-laki</label>
            {readOnly ? <p className="text-sm font-medium tabular-nums">{record?.jumlahLaki ?? 0}</p> : <CountInput value={jumlahLaki} onChange={setJumlahLaki} />}
          </div>
          <div>
            <label className="label-field">Perempuan</label>
            {readOnly ? <p className="text-sm font-medium tabular-nums">{record?.jumlahPerempuan ?? 0}</p> : <CountInput value={jumlahPerempuan} onChange={setJumlahPerempuan} />}
          </div>
          <div>
            <label className="label-field">Total</label>
            {readOnly ? (
              <p className="text-sm font-bold tabular-nums">{record?.jumlahTotal ?? 0}</p>
            ) : (
              <div className="input-field bg-gray-50 text-right font-bold tabular-nums">{jumlahTotal}</div>
            )}
          </div>
        </div>
      </Card>

      {/* Presensi Pelsus */}
      <Card
        title="Presensi Kehadiran Pelsus"
        action={!readOnly && presensi.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAllStatus("hadir")}
              className="flex items-center gap-1.5 text-sm font-medium text-green-700 hover:bg-green-50 px-3 py-1.5 rounded-lg"
            >
              <CheckCheck className="w-4 h-4" /> Semua Hadir
            </button>
            <button
              type="button"
              onClick={() => setAllStatus("tidak_hadir")}
              className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:bg-gray-100 px-3 py-1.5 rounded-lg"
            >
              <RotateCcw className="w-4 h-4" /> Reset
            </button>
          </div>
        )}
      >
        {presensi.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-2">Belum ada data Pelsus aktif</p>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2 text-xs">
              {PRESENSI_ORDER.map((s) => (
                <span key={s} className={`font-semibold px-2.5 py-1 rounded-full ${PRESENSI_META[s].badge}`}>
                  {PRESENSI_META[s].label}: {presensiCount[s]}
                </span>
              ))}
            </div>

            {presensiGroups.map((g) => (
              <div key={g.label}>
                <h3 className="text-sm font-semibold text-gray-700 mb-2">
                  {g.label}{" "}
                  <span className="font-normal text-gray-400">
                    ({g.items.filter((p) => p.status !== "tidak_hadir").length}/{g.items.length} hadir)
                  </span>
                </h3>
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                  {g.items.map((p) => (
                    <li key={p.idx} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800">{p.nama}</p>
                        {pelsusSubLabel(p) && <p className="text-xs text-gray-500">{pelsusSubLabel(p)}</p>}
                      </div>
                      {readOnly ? (
                        <span className={`self-start sm:self-auto text-xs font-semibold px-2 py-0.5 rounded-full ${PRESENSI_META[p.status].badge}`}>
                          {PRESENSI_META[p.status].label}
                        </span>
                      ) : (
                        <div className="grid grid-cols-3 sm:flex rounded-lg overflow-hidden border border-gray-200" role="radiogroup" aria-label={`Presensi ${p.nama}`}>
                          {PRESENSI_ORDER.map((s) => (
                            <button
                              key={s}
                              type="button"
                              role="radio"
                              aria-checked={p.status === s}
                              onClick={() => setStatus(p.idx, s)}
                              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors border-l first:border-l-0 ${
                                p.status === s ? PRESENSI_META[s].active : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                              }`}
                            >
                              {PRESENSI_META[s].label}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Riwayat */}
      {record && (
        <div className="text-xs text-gray-500 space-y-0.5 px-1">
          <p>Dibuat oleh {record.createdByName ?? "-"} · {formatDate(record.createdAt, true)}</p>
          <p>Terakhir diubah oleh {record.updatedByName ?? "-"} · {formatDate(record.updatedAt, true)}</p>
        </div>
      )}

      {/* Action bar */}
      {!readOnly && (
        <div className="sticky bottom-4 z-30 bg-white rounded-xl border border-gray-200 shadow-lg">
          <div className="flex justify-end gap-3 p-3">
            <Link to={LIST_PATH} className="btn-outline">Batal</Link>
            <button onClick={save} disabled={saveMutation.isPending} className="btn-primary flex items-center gap-2">
              <Save className="w-4 h-4" /> {saveMutation.isPending ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
