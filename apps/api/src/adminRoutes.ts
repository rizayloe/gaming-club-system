import { Router } from "express";
import { z } from "zod";
import { hashPassword } from "./auth.js";
import { query } from "./db.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { getSettings, logActivity } from "./services.js";
import { broadcast } from "./ws.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/staff", async (_req, res) => {
  const result = await query<{ id: string; username: string; full_name: string; role: "admin" | "staff"; is_active: boolean; created_at: string }>(`SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY created_at DESC`);
  res.json(result.rows);
});

adminRouter.post("/staff", async (req, res) => {
  const parsed = z.object({ fullName: z.string().min(2), username: z.string().min(3), password: z.string().min(6), role: z.enum(["admin", "staff"]) }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const created = await query<{ id: string; username: string; full_name: string; role: "admin" | "staff"; is_active: boolean; created_at: string }>(`INSERT INTO users (username, full_name, password_hash, role, is_active) VALUES ($1, $2, $3, $4, true) RETURNING id, username, full_name, role, is_active, created_at`, [parsed.data.username, parsed.data.fullName, await hashPassword(parsed.data.password), parsed.data.role]);
  await logActivity(req.user!.id, "admin.staff.create", "user", created.rows[0].id, { username: parsed.data.username });
  res.status(201).json(created.rows[0]);
});

adminRouter.put("/staff/:id", async (req, res) => {
  const staffId = String(req.params.id);
  const parsed = z.object({ fullName: z.string().min(2), username: z.string().min(3), role: z.enum(["admin", "staff"]), isActive: z.boolean(), password: z.string().min(6).optional().or(z.literal("")) }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const target = await query<{ role: "admin" | "staff" }>("SELECT role FROM users WHERE id = $1", [staffId]);
  if ((target.rowCount ?? 0) === 0) return void res.status(404).json({ message: "Staff member not found" });
  if (parsed.data.password) {
    await query(`UPDATE users SET full_name = $2, username = $3, role = $4, is_active = $5, password_hash = $6 WHERE id = $1`, [staffId, parsed.data.fullName, parsed.data.username, parsed.data.role, parsed.data.isActive, await hashPassword(parsed.data.password)]);
  } else {
    await query(`UPDATE users SET full_name = $2, username = $3, role = $4, is_active = $5 WHERE id = $1`, [staffId, parsed.data.fullName, parsed.data.username, parsed.data.role, parsed.data.isActive]);
  }
  await logActivity(req.user!.id, "admin.staff.update", "user", staffId, { username: parsed.data.username });
  res.json({ ok: true });
});

adminRouter.delete("/staff/:id", async (req, res) => {
  const staffId = String(req.params.id);
  const target = await query<{ role: "admin" | "staff" }>("SELECT role FROM users WHERE id = $1", [staffId]);
  if ((target.rowCount ?? 0) === 0) return void res.status(404).json({ message: "Staff member not found" });
  if (target.rows[0].role === "admin") return void res.status(403).json({ message: "Admin accounts cannot be deleted" });
  const refs = await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM activity_logs WHERE user_id = $1", [staffId]);
  if (Number(refs.rows[0]?.count ?? 0) > 0) return void res.status(409).json({ message: "Cannot delete staff with activity history; disable the account instead" });
  await query("DELETE FROM users WHERE id = $1", [staffId]);
  await logActivity(req.user!.id, "admin.staff.delete", "user", staffId, {});
  res.json({ ok: true });
});

adminRouter.get("/stations", async (_req, res) => {
  const result = await query<{ id: string; name: string; type: "PS5" | "PS4" | "PC"; station_number: number; status: "available" | "in_use" | "reserved"; is_enabled: boolean; hourly_rate_override: string | null; has_active_session: boolean }>(`SELECT d.id, d.name, d.type, d.station_number, d.status, d.is_enabled, d.hourly_rate_override, EXISTS(SELECT 1 FROM sessions s WHERE s.device_id = d.id AND s.status IN ('active','paused')) AS has_active_session FROM devices d ORDER BY d.station_number ASC`);
  res.json(result.rows);
});

adminRouter.post("/stations", async (req, res) => {
  const parsed = z.object({ name: z.string().min(2), type: z.enum(["PS5", "PS4", "PC"]), stationNumber: z.number().int().positive(), hourlyRateOverride: z.number().positive().optional() }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const created = await query<{ id: string }>(`INSERT INTO devices (name, type, station_number, hourly_rate_override, is_enabled) VALUES ($1, $2, $3, $4, true) RETURNING id`, [parsed.data.name, parsed.data.type, parsed.data.stationNumber, parsed.data.hourlyRateOverride ?? null]);
  await logActivity(req.user!.id, "admin.station.create", "device", created.rows[0].id, parsed.data);
  broadcast("state:update");
  res.status(201).json(created.rows[0]);
});

adminRouter.put("/stations/:id", async (req, res) => {
  const stationId = String(req.params.id);
  const parsed = z.object({ name: z.string().min(2), type: z.enum(["PS5", "PS4", "PC"]), stationNumber: z.number().int().positive(), hourlyRateOverride: z.number().positive().nullable(), isEnabled: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  await query(`UPDATE devices SET name = $2, type = $3, station_number = $4, hourly_rate_override = $5, is_enabled = $6 WHERE id = $1`, [stationId, parsed.data.name, parsed.data.type, parsed.data.stationNumber, parsed.data.hourlyRateOverride, parsed.data.isEnabled]);
  await logActivity(req.user!.id, "admin.station.update", "device", stationId, parsed.data);
  broadcast("state:update");
  res.json({ ok: true });
});

adminRouter.delete("/stations/:id", async (req, res) => {
  const stationId = String(req.params.id);
  const active = await query<{ id: string }>("SELECT id FROM sessions WHERE device_id = $1 AND status IN ('active', 'paused')", [stationId]);
  if ((active.rowCount ?? 0) > 0) return void res.status(409).json({ message: "Cannot delete a station with an active session" });
  const history = await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM sessions WHERE device_id = $1", [stationId]);
  if (Number(history.rows[0]?.count ?? 0) > 0) return void res.status(409).json({ message: "Cannot delete a station with session history; disable it instead" });
  await query("DELETE FROM devices WHERE id = $1", [stationId]);
  await logActivity(req.user!.id, "admin.station.delete", "device", stationId, {});
  broadcast("state:update");
  res.json({ ok: true });
});

adminRouter.get("/products", async (_req, res) => {
  const result = await query<{ id: string; name: string; category: string; unit_price: string; stock_quantity: number; is_active: boolean }>("SELECT * FROM products ORDER BY created_at DESC");
  res.json(result.rows);
});

adminRouter.post("/products", async (req, res) => {
  const parsed = z.object({ name: z.string().min(2), category: z.string().min(2), unitPrice: z.number().positive(), stockQuantity: z.number().int().nonnegative() }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const created = await query<{ id: string }>(`INSERT INTO products (name, category, unit_price, stock_quantity, is_active) VALUES ($1, $2, $3, $4, true) RETURNING id`, [parsed.data.name, parsed.data.category, parsed.data.unitPrice, parsed.data.stockQuantity]);
  await logActivity(req.user!.id, "admin.product.create", "product", created.rows[0].id, parsed.data);
  broadcast("state:update");
  res.status(201).json(created.rows[0]);
});

adminRouter.put("/products/:id", async (req, res) => {
  const productId = String(req.params.id);
  const parsed = z.object({ name: z.string().min(2), category: z.string().min(2), unitPrice: z.number().positive(), stockQuantity: z.number().int().nonnegative(), isActive: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  await query(`UPDATE products SET name = $2, category = $3, unit_price = $4, stock_quantity = $5, is_active = $6 WHERE id = $1`, [productId, parsed.data.name, parsed.data.category, parsed.data.unitPrice, parsed.data.stockQuantity, parsed.data.isActive]);
  await logActivity(req.user!.id, "admin.product.update", "product", productId, parsed.data);
  broadcast("state:update");
  res.json({ ok: true });
});

adminRouter.delete("/products/:id", async (req, res) => {
  const productId = String(req.params.id);
  const sold = await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM sale_items WHERE item_type = 'product' AND reference_id = $1", [productId]);
  if (Number(sold.rows[0]?.count ?? 0) > 0) return void res.status(409).json({ message: "Cannot delete a product with sales history; disable it instead" });
  await query("DELETE FROM products WHERE id = $1", [productId]);
  await logActivity(req.user!.id, "admin.product.delete", "product", productId, {});
  broadcast("state:update");
  res.json({ ok: true });
});

adminRouter.get("/settings", async (_req, res) => {
  const [settings, pricing] = await Promise.all([getSettings(), query(`SELECT base_hourly_rate, night_hourly_rate, weekend_hourly_rate, night_starts_at, night_ends_at FROM pricing_profiles WHERE is_default = true LIMIT 1`)]);
  res.json({ ...settings, pricingProfile: pricing.rows[0] });
});

adminRouter.put("/settings", async (req, res) => {
  const parsed = z.object({ currencyCode: z.enum(["MAD", "USD"]), defaultHourlyRate: z.number().positive(), dayPricingEnabled: z.boolean(), nightPricingEnabled: z.boolean(), nightHourlyRate: z.number().positive(), weekendHourlyRate: z.number().positive(), nightStartsAt: z.string().min(4), nightEndsAt: z.string().min(4) }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  await query(`UPDATE settings SET currency_code = $1, default_hourly_rate = $2, day_pricing_enabled = $3, night_pricing_enabled = $4, updated_at = NOW()`, [parsed.data.currencyCode, parsed.data.defaultHourlyRate, parsed.data.dayPricingEnabled, parsed.data.nightPricingEnabled]);
  await query(`UPDATE pricing_profiles SET base_hourly_rate = $1, night_hourly_rate = $2, weekend_hourly_rate = $3, night_starts_at = $4, night_ends_at = $5 WHERE is_default = true`, [parsed.data.defaultHourlyRate, parsed.data.nightHourlyRate, parsed.data.weekendHourlyRate, parsed.data.nightStartsAt, parsed.data.nightEndsAt]);
  await logActivity(req.user!.id, "admin.settings.update", "settings", null, parsed.data);
  broadcast("state:update");
  res.json({ ok: true });
});
