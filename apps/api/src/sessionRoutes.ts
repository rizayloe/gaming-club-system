import { Router } from "express";
import { z } from "zod";
import { query } from "./db.js";
import { requireAuth } from "./middleware/auth.js";
import { computeRunningCharge, getCurrentHourlyRate, logActivity } from "./services.js";
import { broadcast } from "./ws.js";

export const sessionsRouter = Router();

sessionsRouter.get("/active", requireAuth, async (_req, res) => {
  const result = await query<{ id: string; device_id: string; player_name: string; status: "active" | "paused"; started_at: string; total_charge: string }>("SELECT id, device_id, player_name, status, started_at, total_charge FROM sessions WHERE status IN ('active', 'paused') ORDER BY started_at ASC");
  const enriched = await Promise.all(result.rows.map(async (session) => ({ ...session, total_charge: await computeRunningCharge(session.id) })));
  res.json(enriched);
});

sessionsRouter.get("/recent-completed", requireAuth, async (_req, res) => {
  const result = await query<{ id: string; player_name: string; total_charge: string; ended_at: string }>(`SELECT id, player_name, total_charge, ended_at FROM sessions WHERE status = 'completed' AND is_paid = false ORDER BY ended_at DESC NULLS LAST LIMIT 20`);
  res.json(result.rows);
});

sessionsRouter.post("/start", requireAuth, async (req, res) => {
  const parsed = z.object({ deviceId: z.string().uuid(), playerName: z.string().min(2) }).safeParse(req.body);
  if (!parsed.success) return void res.status(400).json(parsed.error.flatten());
  const deviceId = parsed.data.deviceId;
  const deviceResult = await query<{ is_enabled: boolean }>("SELECT is_enabled FROM devices WHERE id = $1", [deviceId]);
  const device = deviceResult.rows[0];
  if (!device) return void res.status(404).json({ message: "Station not found" });
  if (!device.is_enabled) return void res.status(409).json({ message: "Station is disabled" });
  const collision = await query<{ id: string }>("SELECT id FROM sessions WHERE device_id = $1 AND status IN ('active', 'paused')", [deviceId]);
  if ((collision.rowCount ?? 0) > 0) return void res.status(409).json({ message: "Device already has an active session" });
  const hourlyRate = await getCurrentHourlyRate(deviceId);
  const created = await query<{ id: string }>(`INSERT INTO sessions (device_id, player_name, status, hourly_rate, started_by) VALUES ($1, $2, 'active', $3, $4) RETURNING id`, [deviceId, parsed.data.playerName, hourlyRate, req.user!.id]);
  await query("UPDATE devices SET status = 'in_use' WHERE id = $1", [deviceId]);
  await logActivity(req.user!.id, "session.start", "session", created.rows[0].id, parsed.data);
  broadcast("state:update");
  res.status(201).json(created.rows[0]);
});

sessionsRouter.post("/:id/pause", requireAuth, async (req, res) => {
  const sessionId = String(req.params.id);
  await query("UPDATE sessions SET status = 'paused', paused_at = NOW() WHERE id = $1", [sessionId]);
  await logActivity(req.user!.id, "session.pause", "session", sessionId, {});
  broadcast("state:update");
  res.json({ ok: true });
});

sessionsRouter.post("/:id/resume", requireAuth, async (req, res) => {
  const sessionId = String(req.params.id);
  const result = await query<{ paused_at: Date | null }>("SELECT paused_at FROM sessions WHERE id = $1", [sessionId]);
  const session = result.rows[0];
  if (!session?.paused_at) return void res.status(404).json({ message: "Paused session not found" });
  const additionalPause = Math.floor((Date.now() - new Date(session.paused_at).getTime()) / 1000);
  await query(`UPDATE sessions SET status = 'active', paused_at = NULL, total_paused_seconds = total_paused_seconds + $2 WHERE id = $1`, [sessionId, additionalPause]);
  await logActivity(req.user!.id, "session.resume", "session", sessionId, {});
  broadcast("state:update");
  res.json({ ok: true });
});

sessionsRouter.post("/:id/stop", requireAuth, async (req, res) => {
  const sessionId = String(req.params.id);
  const result = await query<{ device_id: string }>("SELECT device_id FROM sessions WHERE id = $1", [sessionId]);
  const session = result.rows[0];
  if (!session) return void res.status(404).json({ message: "Session not found" });
  const charge = await computeRunningCharge(sessionId);
  await query(`UPDATE sessions SET status = 'completed', ended_at = NOW(), ended_by = $2, total_charge = $3 WHERE id = $1`, [sessionId, req.user!.id, charge]);
  await query("UPDATE devices SET status = 'available' WHERE id = $1", [session.device_id]);
  await logActivity(req.user!.id, "session.stop", "session", sessionId, { charge });
  broadcast("state:update");
  res.json({ ok: true });
});
