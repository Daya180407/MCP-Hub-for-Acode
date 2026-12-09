import { readCache, writeCache } from "./cache-store";
import { getSecret, setSecret } from "./secret-store";

export interface PersistedData {
  profiles: any[];
  history: any[];
  settings: Record<string, any>;
  permissions: Record<string, "allow" | "deny">;
}

const DEFAULT: PersistedData = { profiles: [], history: [], settings: {}, permissions: {} };

let data: PersistedData = { ...DEFAULT, profiles: [], history: [], settings: {}, permissions: {} };

export async function loadAll(): Promise<PersistedData> {
  const raw = await readCache<any>({});
  data = {
    profiles: Array.isArray(raw?.profiles) ? raw.profiles : [],
    history: Array.isArray(raw?.history) ? raw.history : [],
    settings: raw?.settings && typeof raw.settings === "object" ? raw.settings : {},
    permissions: raw?.permissions && typeof raw.permissions === "object" ? raw.permissions : {},
  };
  return data;
}

export function getData(): PersistedData {
  return data;
}

export async function saveProfiles(profiles: any[]): Promise<void> {
  data.profiles = profiles;
  await writeCache(data);
}

export async function saveHistory(history: any[]): Promise<void> {
  data.history = history.slice(-500);
  await writeCache(data);
}

export async function saveSettings(settings: Record<string, any>): Promise<void> {
  data.settings = { ...data.settings, ...settings };
  await writeCache(data);
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  return (data.settings?.[key] ?? fallback) as T;
}

export async function setPermission(key: string, val: "allow" | "deny"): Promise<void> {
  data.permissions[key] = val;
  await writeCache(data);
}

export async function clearPermission(key: string): Promise<void> {
  delete data.permissions[key];
  await writeCache(data);
}

export async function getPermission(key: string): Promise<"allow" | "deny" | null> {
  return data.permissions[key] ?? null;
}

export async function listPermissions(): Promise<Record<string, "allow" | "deny">> {
  return { ...data.permissions };
}

export function permKey(profileId: string, toolName: string): string {
  return `${profileId}::${toolName}`;
}

export async function getSecretKey(key: string): Promise<string> {
  return getSecret(key);
}

export async function saveSecretKey(key: string, value: string): Promise<void> {
  await setSecret(key, value);
}
