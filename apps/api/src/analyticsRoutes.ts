import { Router } from "express";
import { query } from "./db.js";
import { requireAuth, requireRole } from "./middleware/auth.js";

export const analyticsRouter = Router();

analyticsRouter.get("/summary", requireAuth, async (_req, res) => {
  const [revenue, activeSessions, availableDevices, lowStock, peak] = await Promise.all([
    query<{ revenue: string }>("SELECT COALESCE(SUM(subtotal), 0)::text AS revenue FROM sales WHERE DATE(created_at) = CURRENT_DATE"),
    query<{ count: string }>("SELECT COUNT(*)::text AS count FROM sessions WHERE status IN ('active', 'paused')"),
    query<{ count: string }>("SELECT COUNT(*)::text AS count FROM devices WHERE status = 'available'"),
    query<{ count: string }>("SELECT COUNT(*)::text AS count FROM products WHERE stock_quantity <= 5"),
    query<{ hour_label: string }>(
      `SELECT TO_CHAR(started_at, 'HH24:00') AS hour_label
       FROM sessions
       GROUP BY hour_label
       ORDER BY COUNT(*) DESC
       LIMIT 1`
    )
  ]);

  res.json({
    revenueToday: Number(revenue.rows[0]?.revenue ?? 0),
    activeSessions: Number(activeSessions.rows[0]?.count ?? 0),
    availableDevices: Number(availableDevices.rows[0]?.count ?? 0),
    lowStockCount: Number(lowStock.rows[0]?.count ?? 0),
    peakHourLabel: peak.rows[0]?.hour_label ?? "No data"
  });
});

analyticsRouter.get("/logs", requireAuth, requireRole("admin"), async (_req, res) => {
  const result = await query(
    `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.created_at, u.full_name
     FROM activity_logs l
     LEFT JOIN users u ON u.id = l.user_id
     ORDER BY l.created_at DESC
     LIMIT 50`
  );
  res.json(result.rows);
});
