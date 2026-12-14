import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import authRoutes from "./routes/auth.js";
import jemaatRoutes from "./routes/jemaat.js";
import wartaRoutes from "./routes/warta.js";
import eventsRoutes from "./routes/events.js";
import organizationRoutes from "./routes/organization.js";
import beritaAcaraRoutes from "./routes/beritaAcara.js";
import ibadahRoutes from "./routes/ibadah.js";
import keuanganRoutes from "./routes/keuangan.js";
import rbacRoutes from "./routes/rbac.js";

const app = new Hono();

app.use(
  "*",
  cors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:5173",
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

app.use("*", logger());

app.route("/api/auth", authRoutes);
app.route("/api/jemaat", jemaatRoutes);
app.route("/api/warta", wartaRoutes);
app.route("/api/events", eventsRoutes);
app.route("/api/organization", organizationRoutes);
app.route("/api/berita-acara", beritaAcaraRoutes);
app.route("/api/ibadah", ibadahRoutes);
app.route("/api/keuangan", keuanganRoutes);
app.route("/api/rbac", rbacRoutes);

app.get("/", (c) => c.json({ message: "Gereja Gloria API v1.0" }));

app.notFound((c) => c.json({ error: "Route tidak ditemukan" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});

// Vercel memakai default export ini sebagai handler; Bun otomatis serve di port PORT (default 3000)
if (!process.env.VERCEL) {
  console.log(`Server berjalan di http://localhost:${process.env.PORT ?? 3000}`);
}

export default app;
