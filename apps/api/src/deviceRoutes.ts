import { Router } from "express";
import { z } from "zod";
import { query } from "./db.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { logActivity } from "./services.js";
import { broadcast } from "./ws.js";

export const devicesRouter = Router();

devicesRouter.get("/", requireAuth, async (_req, res) => {
  const result = await query<{ id: string; name: string; type: "PS5" | "PS4" | "PC"; station_number: number; status: "available" | "in_use" | "reserved"; is_enabled: boolean; hourly_rate_override: string | null; current_session_id: string | null }>(`SELECT d.id, d.name, d.type, d.station_number, d.status, d.is_enabled, d.hourly_rate_override, s.id AS current_session_id FROM devices d LEFT JOIN sessions s ON s.device_id = d.id AND s.status IN ('active', 'paused') ORDER BY d.station_number ASC`);
  res.json(result.rows);
});

devicesRouter.post("/", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = z.object({ name: z.string().min(2), type: z.enum(["PS5", "PS4", "PC"]), stationNumber: z.number().int().positive(), hourlyRateOverride: z.number().positive().optional() }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const created = await query<{ id: string }>("INSERT INTO devices (name, type, station_number, hourly_rate_override, is_enabled) VALUES ($1, $2, $3, $4, true) RETURNING id", [parsed.data.name, parsed.data.type, parsed.data.stationNumber, parsed.data.hourlyRateOverride ?? null]);
  await logActivity(req.user!.id, "device.create", "device", created.rows[0].id, parsed.data);
  broadcast("state:update");
  res.status(201).json(created.rows[0]);
});
