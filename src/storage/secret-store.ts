import { state } from "./state";

const PREFIX = "profile:";

export async function getSecret(key: string): Promise<string> {
  const ctx = state.ctx;
  if (!ctx) return "";
  try {
    return (await ctx.getSecret(key, "")) || "";
  } catch {
    return "";
  }
}

export async function setSecret(key: string, value: string): Promise<void> {
  const ctx = state.ctx;
  if (!ctx) throw new Error("Secret storage unavailable (ctx is null)");
  await ctx.setSecret(key, value);
}

export async function deleteSecret(key: string): Promise<void> {
  try {
    await setSecret(key, "");
  } catch {
    // No secret storage is available. Nothing to delete.
  }
}

export function profileSecretKey(profileId: string, field = "token"): string {
  return `${PREFIX}${profileId}:${field}`;
}
