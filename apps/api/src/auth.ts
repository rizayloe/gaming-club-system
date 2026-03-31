import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { UserSession } from "@gaming-club/shared";
import { config } from "./config.js";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function signToken(user: UserSession) {
  return jwt.sign(user, config.jwtSecret, { expiresIn: "12h" });
}

export function verifyToken(token: string) {
  return jwt.verify(token, config.jwtSecret) as UserSession;
}
