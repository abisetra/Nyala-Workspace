import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Shared configuration constants. Centralized here so the Express layer and
// the data layer don't each keep their own private copy (resolves the
// audit's risk-flag #1: duplicated LEVEL_RANK / SESSION_TTL values).

export const PORT = process.env.PORT || 5170;
export const DB_PATH = process.env.DB_PATH || join(__dirname, "db", "nyalaos.sqlite");

export const SESSION_COOKIE = "nyalaos_session";
export const SESSION_TTL = 30 * 86400000; // 30 days, in ms

export const LEVEL_RANK = { Staff: 0, Manager: 1, "Vice President": 2, Direksi: 3 };

// The OKR space is a well-known id (seeded), used by route guards to detect
// KR-lists whose tasks need elevated permissions.
export const OKR_SPACE_ID = "sp_okr";

// Default UI color for newly-created spaces (terracotta flame).

// Feature flag: WhatsApp hanya aktif di dev atau bila ENABLE_WHATSAPP_FEATURE=1
export const isWhatsAppFeatureEnabled = () =>
  process.env.ENABLE_WHATSAPP_FEATURE === "1" ||
  (process.env.ENABLE_WHATSAPP_FEATURE !== "0" && process.env.NODE_ENV !== "production");

// Urgent toggle: matikan rate limit login di produksi bila DISABLE_LOGIN_RATE_LIMIT=1
export const isLoginRateLimitDisabled = () => process.env.DISABLE_LOGIN_RATE_LIMIT === "1";

