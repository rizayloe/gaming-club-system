export type Role = "admin" | "staff";

export type DeviceType = "PS5" | "PS4" | "PC";
export type DeviceStatus = "available" | "in_use" | "reserved";
export type SessionStatus = "active" | "paused" | "completed";
export type PaymentMethod = "cash" | "card" | "wallet";
export type CurrencyCode = "MAD" | "USD";

export interface UserSession {
  id: string;
  username: string;
  role: Role;
  fullName: string;
}

export interface PricingConfig {
  baseHourlyRate: number;
  nightHourlyRate: number;
  weekendHourlyRate: number;
  nightStartsAt: string;
  nightEndsAt: string;
}

export interface GlobalSettings {
  currencyCode: CurrencyCode;
  defaultHourlyRate: number;
  dayPricingEnabled: boolean;
  nightPricingEnabled: boolean;
}

export interface AnalyticsSummary {
  revenueToday: number;
  activeSessions: number;
  availableDevices: number;
  lowStockCount: number;
  peakHourLabel: string;
}
