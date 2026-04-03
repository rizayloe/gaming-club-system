import { Router } from "express";
import { z } from "zod";
import { signToken, verifyPassword } from "./auth.js";
import { query } from "./db.js";

export const authRouter = Router();

authRouter.post("/login", async (req, res) => {
  const parsed = z.object({
    username: z.string().min(1),
    password: z.string().min(1)
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json(parsed.error.flatten());
    return;
  }

  const result = await query<{
    id: string;
    username: string;
    full_name: string;
    password_hash: string;
    role: "admin" | "staff";
    is_active: boolean;
  }>("SELECT * FROM users WHERE username = $1", [parsed.data.username]);

  const user = result.rows[0];
  if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
    res.status(401).json({ message: "Invalid credentials" });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ message: "Account is disabled" });
    return;
  }

  const sessionUser = {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role
  };

  res.json({ token: signToken(sessionUser), user: sessionUser });
});
