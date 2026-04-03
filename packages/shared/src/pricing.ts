import type { CurrencyCode, PricingConfig } from "./types";

export const DEFAULT_PRICING: PricingConfig = {
  baseHourlyRate: 18,
  nightHourlyRate: 24,
  weekendHourlyRate: 22,
  nightStartsAt: "20:00",
  nightEndsAt: "06:00"
};

export function resolveHourlyRate(now: Date, config: PricingConfig): number {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [startHour, startMinute] = config.nightStartsAt.split(":").map(Number);
  const [endHour, endMinute] = config.nightEndsAt.split(":").map(Number);
  const nightStart = startHour * 60 + startMinute;
  const nightEnd = endHour * 60 + endMinute;
  const isWeekend = now.getDay() === 5 || now.getDay() === 6 || now.getDay() === 0;
  const isNight = minutes >= nightStart || minutes < nightEnd;

  if (isNight) {
    return config.nightHourlyRate;
  }

  if (isWeekend) {
    return config.weekendHourlyRate;
  }

  return config.baseHourlyRate;
}

export function calculateSessionCharge(
  startedAt: Date,
  now: Date,
  pausedSeconds: number,
  hourlyRate: number
): number {
  const activeSeconds = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 1000) - pausedSeconds);
  return Number(((activeSeconds / 3600) * hourlyRate).toFixed(2));
}

export function formatCurrency(value: number, currencyCode: CurrencyCode) {
  const rounded = Number(value.toFixed(2));
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(2)} ${currencyCode}`;
}
