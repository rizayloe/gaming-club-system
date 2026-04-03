import { calculateSessionCharge, resolveHourlyRate, type GlobalSettings, type PricingConfig } from "@gaming-club/shared";
import { query } from "./db.js";

export async function getDefaultPricing(): Promise<PricingConfig> {
  const result = await query<{
    base_hourly_rate: string;
    night_hourly_rate: string;
    weekend_hourly_rate: string;
    night_starts_at: string;
    night_ends_at: string;
  }>(
    `SELECT base_hourly_rate, night_hourly_rate, weekend_hourly_rate, night_starts_at, night_ends_at
     FROM pricing_profiles
     WHERE is_default = true
     LIMIT 1`
  );
  const row = result.rows[0];
  return {
    baseHourlyRate: Number(row.base_hourly_rate),
    nightHourlyRate: Number(row.night_hourly_rate),
    weekendHourlyRate: Number(row.weekend_hourly_rate),
    nightStartsAt: row.night_starts_at,
    nightEndsAt: row.night_ends_at
  };
}

export async function getSettings(): Promise<GlobalSettings> {
  const result = await query<{
    currency_code: "MAD" | "USD";
    default_hourly_rate: string;
    day_pricing_enabled: boolean;
    night_pricing_enabled: boolean;
  }>(
    `SELECT currency_code, default_hourly_rate, day_pricing_enabled, night_pricing_enabled
     FROM settings
     ORDER BY created_at ASC
     LIMIT 1`
  );
  const row = result.rows[0];
  return {
    currencyCode: row.currency_code,
    defaultHourlyRate: Number(row.default_hourly_rate),
    dayPricingEnabled: row.day_pricing_enabled,
    nightPricingEnabled: row.night_pricing_enabled
  };
}

export async function getCurrentHourlyRate(deviceId?: string) {
  const [pricing, settings] = await Promise.all([getDefaultPricing(), getSettings()]);
  const effectivePricing: PricingConfig = {
    ...pricing,
    baseHourlyRate: settings.defaultHourlyRate
  };
  let resolvedRate = resolveHourlyRate(new Date(), effectivePricing);

  if (!settings.nightPricingEnabled) {
    resolvedRate = settings.defaultHourlyRate;
  }

  if (deviceId) {
    const device = await query<{ hourly_rate_override: string | null }>(
      "SELECT hourly_rate_override FROM devices WHERE id = $1",
      [deviceId]
    );
    const override = device.rows[0]?.hourly_rate_override;
    if (override !== null && override !== undefined) {
      resolvedRate = Number(override);
    }
  }

  return resolvedRate;
}

export async function computeRunningCharge(sessionId: string) {
  const result = await query<{
    started_at: Date;
    total_paused_seconds: number;
    hourly_rate: string;
  }>(
    `SELECT started_at, total_paused_seconds, hourly_rate
     FROM sessions
     WHERE id = $1`,
    [sessionId]
  );
  const row = result.rows[0];
  return calculateSessionCharge(row.started_at, new Date(), row.total_paused_seconds, Number(row.hourly_rate));
}

export async function logActivity(userId: string, action: string, entityType: string, entityId: string | null, details: object) {
  await query(
    "INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5)",
    [userId, action, entityType, entityId, JSON.stringify(details)]
  );
}
