import { DEFAULT_PRICING } from "@gaming-club/shared";
import { hashPassword } from "./auth.js";
import { query } from "./db.js";

export async function ensureBaseData() {
  const pricingCount = await query<{ count: string }>("SELECT COUNT(*)::text AS count FROM pricing_profiles");
  if (pricingCount.rows[0]?.count === "0") {
    await query(
      `INSERT INTO pricing_profiles
        (base_hourly_rate, night_hourly_rate, weekend_hourly_rate, night_starts_at, night_ends_at, is_default)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [
        DEFAULT_PRICING.baseHourlyRate,
        DEFAULT_PRICING.nightHourlyRate,
        DEFAULT_PRICING.weekendHourlyRate,
        DEFAULT_PRICING.nightStartsAt,
        DEFAULT_PRICING.nightEndsAt
      ]
    );
  }

  const users = [
    { username: "admin", fullName: "Club Owner", password: "admin123", role: "admin" },
    { username: "staff", fullName: "Floor Staff", password: "staff123", role: "staff" }
  ];

  for (const user of users) {
    const exists = await query("SELECT id FROM users WHERE username = $1", [user.username]);
    if (exists.rowCount === 0) {
      await query(
        "INSERT INTO users (username, full_name, password_hash, role) VALUES ($1, $2, $3, $4)",
        [user.username, user.fullName, await hashPassword(user.password), user.role]
      );
    }
  }

  const devices = [
    ["PS5 Alpha", "PS5", 1],
    ["PS5 Bravo", "PS5", 2],
    ["PS4 Legacy", "PS4", 3],
    ["PC Arena 01", "PC", 4],
    ["PC Arena 02", "PC", 5]
  ];

  for (const [name, type, station] of devices) {
    const exists = await query("SELECT id FROM devices WHERE station_number = $1", [station]);
    if (exists.rowCount === 0) {
      await query("INSERT INTO devices (name, type, station_number) VALUES ($1, $2, $3)", [name, type, station]);
    }
  }

  const products = [
    ["Water", "Drink", 2, 24],
    ["Energy Drink", "Drink", 4, 10],
    ["Chips", "Snack", 3, 12],
    ["Chocolate Bar", "Snack", 2.5, 8]
  ];

  for (const [name, category, unitPrice, stock] of products) {
    const exists = await query("SELECT id FROM products WHERE name = $1", [name]);
    if (exists.rowCount === 0) {
      await query(
        "INSERT INTO products (name, category, unit_price, stock_quantity) VALUES ($1, $2, $3, $4)",
        [name, category, unitPrice, stock]
      );
    }
  }
}
