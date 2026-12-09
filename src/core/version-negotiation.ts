export const PREFERRED_VERSION = "2026-07-28";
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export const MODERN_ERRORS = new Set([-32020, -32021, -32022, -32601, -32602]);

export function pickVersion(serverSupported: string[] | undefined): string {
  if (!serverSupported || serverSupported.length === 0) return PREFERRED_VERSION;
  if (serverSupported.includes(PREFERRED_VERSION)) return PREFERRED_VERSION;
  for (const v of LEGACY_VERSIONS) {
    if (serverSupported.includes(v)) return v;
  }
  return serverSupported[0];
}

export function isModernVersion(v: string): boolean {
  return typeof v === "string" && v >= PREFERRED_VERSION;
}
