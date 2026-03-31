import { Router } from "express";
import { z } from "zod";
import { query } from "./db.js";
import { requireAuth } from "./middleware/auth.js";
import { computeRunningCharge, getCurrentHourlyRate, logActivity } from "./services.js";
import { broadcast } from "./ws.js";

export const sessionsRouter = Router();

sessionsRouter.get("/active", requireAuth, async (_req, res) => {
  const result = await query<{
    id: string;
    device_id: string;
    player_name: string;
    status: "active" | "paused";
    started_at: string;
    total_charge: string;
  }>("SELECT id, device_id, player_name, status, started_at, total_charge FROM sessions WHERE status IN ('active', 'paused') ORDER BY started_at ASC");

  const enriched = await Promise.all(
    result.rows.map(async (session) => ({
      ...session,
      total_charge: await computeRunningCharge(session.id)
    }))
  );
  res.json(enriched);
});

sessionsRouter.get("/recent-completed", requireAuth, async (_req, res) => {
  const result = await query(
    `SELECT id, player_name, total_charge, ended_at
     FROM sessions
     WHERE status = 'completed' AND is_paid = false
     ORDER BY ended_at DESC NULLS LAST
     LIMIT 20`
  );
  res.json(result.rows);
});

sessionsRouter.post("/start", requireAuth, async (req, res) => {
  const parsed = z.object({
    deviceId: z.string().uuid(),
    playerName: z.string().min(2)
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json(parsed.error.flatten());
    return;
  }

  const collision = await query(
    "SELECT id FROM sessions WHERE device_id = $1 AND status IN ('active', 'paused')",
    [parsed.data.deviceId]
  );
  if (collision.rowCount > 0) {
    res.status(409).json({ message: "Device already has an active session" });
    return;
  }

  const hourlyRate = await getCurrentHourlyRate();
  const created = await query(
    `INSERT INTO sessions (device_id, player_name, status, hourly_rate, started_by)
     VALUES ($1, $2, 'active', $3, $4)
     RETURNING *`,
    [parsed.data.deviceId, parsed.data.playerName, hourlyRate, req.user!.id]
  );
  await query("UPDATE devices SET status = 'in_use' WHERE id = $1", [parsed.data.deviceId]);
  await logActivity(req.user!.id, "session.start", "session", created.rows[0].id, parsed.data);
  broadcast("state:update");
  res.status(201).json(created.rows[0]);
});

sessionsRouter.post("/:id/pause", requireAuth, async (req, res) => {
  await query("UPDATE sessions SET status = 'paused', paused_at = NOW() WHERE id = $1", [req.params.id]);
  await logActivity(req.user!.id, "session.pause", "session", req.params.id, {});
  broadcast("state:update");
  res.json({ ok: true });
});

sessionsRouter.post("/:id/resume", requireAuth, async (req, res) => {
  const result = await query<{ paused_at: Date | null }>(
    "SELECT paused_at FROM sessions WHERE id = $1",
    [req.params.id]
  );
  const session = result.rows[0];
  if (!session?.paused_at) {
    res.status(404).json({ message: "Paused session not found" });
    return;
  }

  const additionalPause = Math.floor((Date.now() - new Date(session.paused_at).getTime()) / 1000);
  await query(
    `UPDATE sessions
     SET status = 'active',
         paused_at = NULL,
         total_paused_seconds = total_paused_seconds + $2
     WHERE id = $1`,
    [req.params.id, additionalPause]
  );
  await logActivity(req.user!.id, "session.resume", "session", req.params.id, {});
  broadcast("state:update");
  res.json({ ok: true });
});

sessionsRouter.post("/:id/stop", requireAuth, async (req, res) => {
  const result = await query<{ device_id: string }>(
    "SELECT device_id FROM sessions WHERE id = $1",
    [req.params.id]
  );
  const session = result.rows[0];
  if (!session) {
    res.status(404).json({ message: "Session not found" });
    return;
  }

  const charge = await computeRunningCharge(req.params.id);
  const updated = await query(
    `UPDATE sessions
     SET status = 'completed', ended_at = NOW(), ended_by = $2, total_charge = $3
     WHERE id = $1
     RETURNING *`,
    [req.params.id, req.user!.id, charge]
  );
  await query("UPDATE devices SET status = 'available' WHERE id = $1", [session.device_id]);
  await logActivity(req.user!.id, "session.stop", "session", req.params.id, { charge });
  broadcast("state:update");
  res.json(updated.rows[0]);
});
