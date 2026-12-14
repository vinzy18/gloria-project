import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { eq, ilike, or, and, sql, asc, desc, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  users,
  pelsus,
  pelsusPosition,
  masterKolom,
  masterLagu,
  beritaAcaraIbadah,
  beritaAcaraIbadahPetugas,
  beritaAcaraIbadahLagu,
  beritaAcaraIbadahPresensi,
} from "../db/schema.js";
import { authMiddleware, requirePermission } from "../middleware/auth.js";

const router = new Hono();

router.use("*", authMiddleware);

const canRead = requirePermission("ibadah.view");
const canManage = requirePermission("ibadah.manage");

// Peran petugas yang bisa diisi lebih dari satu nama
const PERAN = ["pembawa_kantong", "pemusik", "kantoria", "puji_pujian"] as const;
type Peran = (typeof PERAN)[number];
const PERAN_FIELD = {
  pembawa_kantong: "pembawaKantong",
  pemusik: "pemusik",
  kantoria: "kantoria",
  puji_pujian: "pujiPujian",
} as const satisfies Record<Peran, string>;

// Rapikan spasi supaya "Kidung  Jemaat 1" dan "Kidung Jemaat 1" dianggap sama
const clean = (s: string) => s.trim().replace(/\s+/g, " ");

const namaList = z.array(z.string().transform(clean).pipe(z.string().min(1).max(255))).max(50);
const optionalNama = z
  .string()
  .transform(clean)
  .pipe(z.string().max(100))
  .nullish()
  .transform((v) => v || null);
const jumlah = z.number().int().min(0).max(100_000);

const presensiSchema = z.object({
  pelsusId: z.number().int().nullable(),
  nama: z.string().trim().min(1).max(100),
  kategori: z.string().max(30).nullable(),
  jabatan: z.string().max(100).nullable(),
  pelayanan: z.string().max(30).nullable(),
  status: z.enum(["hadir", "terlambat", "tidak_hadir"]),
});

const ibadahSchema = z.object({
  jenisIbadah: z.string().trim().min(1).max(100),
  tanggalIbadah: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  khadim: z.string().trim().min(1).max(255),
  pji: optionalNama,
  pendampingKhadim: optionalNama,
  petugasPersembahan: optionalNama,
  kolomPetugasId: z.number().int().nullish(),
  pembawaKantong: namaList,
  pemusik: namaList,
  kantoria: namaList,
  pujiPujian: namaList,
  jumlahLaki: jumlah,
  jumlahPerempuan: jumlah,
  lagu: z.array(z.string().transform(clean).pipe(z.string().min(1).max(255))).max(100),
  presensi: z.array(presensiSchema).max(500),
});

type IbadahInput = z.infer<typeof ibadahSchema>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function headerValues(data: IbadahInput) {
  return {
    jenisIbadah: data.jenisIbadah,
    tanggalIbadah: data.tanggalIbadah,
    khadim: data.khadim,
    pji: data.pji,
    pendampingKhadim: data.pendampingKhadim,
    petugasPersembahan: data.petugasPersembahan,
    kolomPetugasId: data.kolomPetugasId ?? null,
    jumlahLaki: data.jumlahLaki,
    jumlahPerempuan: data.jumlahPerempuan,
    // Total selalu dihitung ulang di server
    jumlahTotal: data.jumlahLaki + data.jumlahPerempuan,
  };
}

// Judul lagu -> id master_lagu. Judul yang belum ada otomatis ditambahkan ke master.
async function resolveLagu(tx: Tx, judulList: string[], userId: number): Promise<number[]> {
  if (!judulList.length) return [];
  const byLower = new Map<string, string>();
  for (const j of judulList) if (!byLower.has(j.toLowerCase())) byLower.set(j.toLowerCase(), j);

  await tx
    .insert(masterLagu)
    .values([...byLower.values()].map((judul) => ({ judul, createdBy: userId })))
    .onConflictDoNothing();

  const rows = await tx
    .select({ id: masterLagu.id, judul: masterLagu.judul })
    .from(masterLagu)
    .where(inArray(sql`lower(${masterLagu.judul})`, [...byLower.keys()]));
  const idByLower = new Map(rows.map((r) => [r.judul.toLowerCase(), r.id]));
  return judulList.map((j) => idByLower.get(j.toLowerCase())!);
}

async function simpanDetail(tx: Tx, id: number, data: IbadahInput, userId: number) {
  await tx.delete(beritaAcaraIbadahPetugas).where(eq(beritaAcaraIbadahPetugas.ibadahId, id));
  await tx.delete(beritaAcaraIbadahLagu).where(eq(beritaAcaraIbadahLagu.ibadahId, id));
  await tx.delete(beritaAcaraIbadahPresensi).where(eq(beritaAcaraIbadahPresensi.ibadahId, id));

  const petugas = PERAN.flatMap((peran) =>
    data[PERAN_FIELD[peran]].map((nama, urutan) => ({ ibadahId: id, peran, nama, urutan }))
  );
  if (petugas.length) await tx.insert(beritaAcaraIbadahPetugas).values(petugas);

  const laguIds = await resolveLagu(tx, data.lagu, userId);
  if (laguIds.length) {
    await tx.insert(beritaAcaraIbadahLagu).values(laguIds.map((laguId, urutan) => ({ ibadahId: id, laguId, urutan })));
  }

  if (data.presensi.length) {
    await tx.insert(beritaAcaraIbadahPresensi).values(
      data.presensi.map((p, urutan) => ({
        ibadahId: id,
        pelsusId: p.pelsusId,
        nama: p.nama,
        kategori: p.kategori,
        jabatan: p.jabatan,
        pelayanan: p.pelayanan,
        status: p.status,
        urutan,
      }))
    );
  }
}

async function validasi(data: IbadahInput): Promise<string | null> {
  if (data.kolomPetugasId != null) {
    const [kolom] = await db.select({ id: masterKolom.id }).from(masterKolom).where(eq(masterKolom.id, data.kolomPetugasId)).limit(1);
    if (!kolom) return "Kolom petugas tidak ditemukan";
  }
  const ids = data.presensi.map((p) => p.pelsusId).filter((v): v is number => v != null);
  if (new Set(ids).size !== ids.length) return "Ada Pelsus yang tercatat lebih dari sekali di presensi";
  return null;
}

// ─── Master data ─────────────────────────────────────────────────────────────

// Semua Pelsus aktif (Pendeta, Pelsus Kolom, Pelsus BIPRA) untuk dropdown & presensi
router.get("/master/pelsus", canRead, async (c) => {
  const data = await db
    .select({
      id: pelsus.id,
      name: pelsus.name,
      kategori: pelsus.pelsus,
      jabatan: pelsusPosition.name,
      pelayanan: pelsus.pelayanan,
    })
    .from(pelsus)
    .leftJoin(pelsusPosition, eq(pelsus.positionId, pelsusPosition.id))
    .where(eq(pelsus.isActive, true))
    .orderBy(
      sql`case when ${pelsus.pelsus} is null then 0 when ${pelsus.pelsus} = 'kolom' then 1 else 2 end`,
      asc(pelsus.pelayanan),
      asc(pelsus.positionId),
      asc(pelsus.name)
    );
  return c.json(data);
});

router.get("/master/kolom", canRead, async (c) => {
  const data = await db
    .select({ id: masterKolom.id, name: masterKolom.name })
    .from(masterKolom)
    .where(eq(masterKolom.isActive, true))
    .orderBy(asc(masterKolom.displayOrder), asc(masterKolom.id));
  return c.json(data);
});

router.get("/master/lagu", canRead, async (c) => {
  const data = await db
    .select({ id: masterLagu.id, judul: masterLagu.judul })
    .from(masterLagu)
    .orderBy(asc(masterLagu.judul));
  return c.json(data);
});

// ─── Berita acara ibadah ─────────────────────────────────────────────────────

router.get("/", canRead, async (c) => {
  const { search, page = "1", limit = "20" } = c.req.query();
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const filter = search
    ? or(
        ilike(beritaAcaraIbadah.jenisIbadah, `%${search}%`),
        ilike(beritaAcaraIbadah.khadim, `%${search}%`),
        ilike(beritaAcaraIbadah.pji, `%${search}%`)
      )
    : undefined;

  const [data, [{ count }]] = await Promise.all([
    db
      .select({
        id: beritaAcaraIbadah.id,
        jenisIbadah: beritaAcaraIbadah.jenisIbadah,
        tanggalIbadah: beritaAcaraIbadah.tanggalIbadah,
        khadim: beritaAcaraIbadah.khadim,
        pji: beritaAcaraIbadah.pji,
        kolomPetugasName: masterKolom.name,
        jumlahLaki: beritaAcaraIbadah.jumlahLaki,
        jumlahPerempuan: beritaAcaraIbadah.jumlahPerempuan,
        jumlahTotal: beritaAcaraIbadah.jumlahTotal,
        pelsusHadir: sql<number>`(select count(*) from ${beritaAcaraIbadahPresensi} p where p.ibadah_id = ${beritaAcaraIbadah.id} and p.status <> 'tidak_hadir')`.mapWith(Number),
        pelsusTotal: sql<number>`(select count(*) from ${beritaAcaraIbadahPresensi} p where p.ibadah_id = ${beritaAcaraIbadah.id})`.mapWith(Number),
        updatedAt: beritaAcaraIbadah.updatedAt,
      })
      .from(beritaAcaraIbadah)
      .leftJoin(masterKolom, eq(beritaAcaraIbadah.kolomPetugasId, masterKolom.id))
      .where(filter)
      .orderBy(desc(beritaAcaraIbadah.tanggalIbadah), desc(beritaAcaraIbadah.id))
      .limit(limitNum)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(beritaAcaraIbadah).where(filter),
  ]);
  const total = Number(count);

  return c.json({
    data,
    pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
  });
});

router.get("/:id{[0-9]+}", canRead, async (c) => {
  const id = parseInt(c.req.param("id"));
  const [header] = await db
    .select({ ibadah: beritaAcaraIbadah, kolomPetugasName: masterKolom.name })
    .from(beritaAcaraIbadah)
    .leftJoin(masterKolom, eq(beritaAcaraIbadah.kolomPetugasId, masterKolom.id))
    .where(eq(beritaAcaraIbadah.id, id))
    .limit(1);
  if (!header) return c.json({ error: "Berita acara ibadah tidak ditemukan" }, 404);

  const [petugas, lagu, presensi] = await Promise.all([
    db
      .select({ peran: beritaAcaraIbadahPetugas.peran, nama: beritaAcaraIbadahPetugas.nama })
      .from(beritaAcaraIbadahPetugas)
      .where(eq(beritaAcaraIbadahPetugas.ibadahId, id))
      .orderBy(asc(beritaAcaraIbadahPetugas.urutan), asc(beritaAcaraIbadahPetugas.id)),
    db
      .select({ judul: masterLagu.judul })
      .from(beritaAcaraIbadahLagu)
      .innerJoin(masterLagu, eq(beritaAcaraIbadahLagu.laguId, masterLagu.id))
      .where(eq(beritaAcaraIbadahLagu.ibadahId, id))
      .orderBy(asc(beritaAcaraIbadahLagu.urutan)),
    db
      .select({
        pelsusId: beritaAcaraIbadahPresensi.pelsusId,
        nama: beritaAcaraIbadahPresensi.nama,
        kategori: beritaAcaraIbadahPresensi.kategori,
        jabatan: beritaAcaraIbadahPresensi.jabatan,
        pelayanan: beritaAcaraIbadahPresensi.pelayanan,
        status: beritaAcaraIbadahPresensi.status,
      })
      .from(beritaAcaraIbadahPresensi)
      .where(eq(beritaAcaraIbadahPresensi.ibadahId, id))
      .orderBy(asc(beritaAcaraIbadahPresensi.urutan)),
  ]);

  const { ibadah } = header;
  const userIds = [ibadah.createdBy, ibadah.updatedBy].filter((v): v is number => v != null);
  const userRows = userIds.length
    ? await db.select({ id: users.id, username: users.username }).from(users).where(inArray(users.id, userIds))
    : [];
  const username = (uid: number | null) => userRows.find((u) => u.id === uid)?.username ?? null;
  const namaPeran = (peran: Peran) => petugas.filter((p) => p.peran === peran).map((p) => p.nama);

  return c.json({
    ...ibadah,
    kolomPetugasName: header.kolomPetugasName,
    createdByName: username(ibadah.createdBy),
    updatedByName: username(ibadah.updatedBy),
    pembawaKantong: namaPeran("pembawa_kantong"),
    pemusik: namaPeran("pemusik"),
    kantoria: namaPeran("kantoria"),
    pujiPujian: namaPeran("puji_pujian"),
    lagu: lagu.map((l) => l.judul),
    presensi,
  });
});

router.post("/", canManage, zValidator("json", ibadahSchema), async (c) => {
  const data = c.req.valid("json");
  const user = c.get("user");

  const err = await validasi(data);
  if (err) return c.json({ error: err }, 400);

  const item = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(beritaAcaraIbadah)
      .values({ ...headerValues(data), createdBy: user.id, updatedBy: user.id })
      .returning();
    await simpanDetail(tx, row.id, data, user.id);
    return row;
  });

  return c.json(item, 201);
});

router.put("/:id{[0-9]+}", canManage, zValidator("json", ibadahSchema), async (c) => {
  const id = parseInt(c.req.param("id"));
  const data = c.req.valid("json");
  const user = c.get("user");

  const err = await validasi(data);
  if (err) return c.json({ error: err }, 400);

  const item = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(beritaAcaraIbadah)
      .set({ ...headerValues(data), updatedAt: new Date(), updatedBy: user.id })
      .where(eq(beritaAcaraIbadah.id, id))
      .returning();
    if (!row) return null;
    await simpanDetail(tx, id, data, user.id);
    return row;
  });

  if (!item) return c.json({ error: "Berita acara ibadah tidak ditemukan" }, 404);
  return c.json(item);
});

router.delete("/:id{[0-9]+}", canManage, async (c) => {
  const id = parseInt(c.req.param("id"));
  const [deleted] = await db.delete(beritaAcaraIbadah).where(eq(beritaAcaraIbadah.id, id)).returning({ id: beritaAcaraIbadah.id });
  if (!deleted) return c.json({ error: "Berita acara ibadah tidak ditemukan" }, 404);
  return c.json({ message: "Berita acara ibadah berhasil dihapus" });
});

export default router;
