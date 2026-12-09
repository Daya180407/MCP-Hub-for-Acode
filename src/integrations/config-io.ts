import { getData, saveProfiles } from "../storage/profile-store";
import { isAllowedUrl } from "../security/allowlist";
import { uuid } from "../utils/uuid";

export interface ExportBundle {
  format: "mcp-hub-profiles";
  version: 1;
  exportedAt: string;
  profiles: any[];
}

const SENSITIVE_HEADER = /authorization|token|secret|api[-_]?key|cookie/i;

function safeHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (!SENSITIVE_HEADER.test(key)) out[key] = String(value);
  }
  return out;
}

export function exportProfiles(): string {
  const bundle: ExportBundle = {
    format: "mcp-hub-profiles",
    version: 1,
    exportedAt: new Date().toISOString(),
    profiles: (getData().profiles || []).map((p: any) => ({
      name: p.name,
      url: p.url,
      authType: p.authType,
      headers: safeHeaders(p.headers),
      timeoutSec: p.timeoutSec || 30,
      tags: p.tags || [],
      transportHint: p.transportHint || "auto",
    })),
  };
  return JSON.stringify(bundle, null, 2);
}

function safeOAuth(value: any): any {
  if (!value || typeof value !== "object") return null;
  const auth = isAllowedUrl(String(value.authorizationEndpoint || ""));
  const token = isAllowedUrl(String(value.tokenEndpoint || ""));
  if (!auth.ok || !token.ok) return null;
  if (!value.clientId) return null;
  return {
    authorizationEndpoint: String(value.authorizationEndpoint),
    tokenEndpoint: String(value.tokenEndpoint),
    clientId: String(value.clientId),
    scopes: Array.isArray(value.scopes) ? value.scopes.map(String) : [],
    redirectUri: String(value.redirectUri || "http://localhost/oauth/callback"),
  };
}

export interface ImportResult {
  added: number;
  skipped: number;
  errors: string[];
}

export async function importProfiles(text: string): Promise<ImportResult> {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { added: 0, skipped: 0, errors: ["Invalid JSON"] };
  }
  const list: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.profiles) ? parsed.profiles : [];
  if (!list.length) return { added: 0, skipped: 0, errors: ["No profiles found"] };

  const profiles = getData().profiles || [];
  let added = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || !item.url || !item.name) {
      skipped++;
      errors.push("Entry without name or URL");
      continue;
    }
    const check = isAllowedUrl(String(item.url));
    if (!check.ok) {
      skipped++;
      errors.push(`${item.name}: ${check.reason || "bad URL"}`);
      continue;
    }
    if (profiles.some((p: any) => p.url === item.url)) {
      skipped++;
      continue;
    }
    profiles.push({
      id: uuid(),
      name: String(item.name).slice(0, 60),
      url: String(item.url),
      transportHint: item.transportHint || "auto",
      authType: item.authType === "none" || item.authType === "oauth" ? item.authType : "bearer",
      secretKeys: [],
      headers: item.headers && typeof item.headers === "object" ? item.headers : {},
      timeoutSec: Number(item.timeoutSec) || 30,
      enabled: false,
      createdAt: Date.now(),
      lastConnectedAt: null,
      lastError: null,
      cachedTools: [],
      cachedProtocolVersion: null,
      tags: Array.isArray(item.tags) ? item.tags : [],
      permissionOverrides: {},
      oauth: safeOAuth(item.oauth),
    });
    added++;
  }
  if (added) await saveProfiles(profiles);
  return { added, skipped, errors };
}
