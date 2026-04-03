import { Router } from "express";
import { query } from "./db.js";
import { adminRouter } from "./adminRoutes.js";
import { analyticsRouter } from "./analyticsRoutes.js";
import { authRouter } from "./authRoutes.js";
import { devicesRouter } from "./deviceRoutes.js";
import { posRouter } from "./posRoutes.js";
import { sessionsRouter } from "./sessionRoutes.js";

export const router = Router();

router.get("/health", async (_req, res) => {
  await query("SELECT 1");
  res.json({ ok: true });
});

router.use("/auth", authRouter);
router.use("/devices", devicesRouter);
router.use("/sessions", sessionsRouter);
router.use("/pos", posRouter);
router.use("/analytics", analyticsRouter);
router.use("/admin", adminRouter);
