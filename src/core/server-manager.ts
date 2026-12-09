import { createClient, type McpClient } from "./mcp-client";
import { isExpired, refreshToken, type TokenSet } from "./oauth";
import { getData, saveProfiles, getSecretKey, saveSecretKey } from "../storage/profile-store";
import type { Candidate } from "./tool-router";
import type { ToolDef } from "../models/tool-def";

function tokenKey(profileId: string): string {
  return profileId;
}

export async function tokenFor(profile: any): Promise<string> {
  if (profile.authType === "oauth") {
    const raw = await readSecretOAuth(profile.id);
    if (!raw) return "";
    if (isExpired(raw) && raw.refresh_token && profile.oauth?.tokenEndpoint) {
      try {
        const clientSecret = (await getSecretKey("oauth-client:" + profile.id)) || profile.oauth.clientSecret || "";
        const next = await refreshToken(
          {
            authorizationEndpoint: profile.oauth.authorizationEndpoint,
            tokenEndpoint: profile.oauth.tokenEndpoint,
            clientId: profile.oauth.clientId,
            scopes: profile.oauth.scopes || [],
            redirectUri: profile.oauth.redirectUri,
            clientSecret,
          },
          raw.refresh_token,
        );
        const merged: TokenSet = { ...raw, ...next, refresh_token: next.refresh_token || raw.refresh_token };
        await saveOAuthTokens(profile.id, merged);
        return merged.access_token;
      } catch {
        return raw.access_token || "";
      }
    }
    return raw.access_token || "";
  }
  return (await getSecretKey(tokenKey(profile.id))) || "";
}

async function readSecretOAuth(profileId: string): Promise<TokenSet | null> {
  const key = "oauth:" + profileId;
  const raw = await getSecretKey(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && parsed.access_token ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveOAuthTokens(profileId: string, tokens: TokenSet): Promise<void> {
  await saveSecretKey("oauth:" + profileId, JSON.stringify(tokens));
}

export async function hasOAuthToken(profileId: string): Promise<boolean> {
  return !!(await readSecretOAuth(profileId));
}

export function findProfile(id: string): any | null {
  return (getData().profiles || []).find((p: any) => p.id === id) || null;
}

export async function clientFor(profile: any): Promise<McpClient> {
  const token = await tokenFor(profile);
  return createClient(profile, token);
}

export interface ConnectResult {
  ok: boolean;
  tools: ToolDef[];
  version: string;
  error?: string;
}

export async function connectProfile(profile: any, signal?: AbortSignal): Promise<ConnectResult> {
  const client = await clientFor(profile);
  try {
    const tools = await client.transport.listTools(signal);
    profile.enabled = true;
    profile.cachedTools = tools;
    profile.cachedProtocolVersion = client.transport.protocolVersion;
    profile.lastConnectedAt = Date.now();
    profile.lastError = null;
    await saveProfiles(getData().profiles);
    return { ok: true, tools, version: profile.cachedProtocolVersion, error: undefined };
  } catch (e: any) {
    profile.enabled = false;
    profile.lastError = e?.message || String(e);
    await saveProfiles(getData().profiles);
    return { ok: false, tools: [], version: "", error: profile.lastError };
  }
}

export async function disconnectProfile(profile: any): Promise<void> {
  profile.enabled = false;
  profile.lastError = null;
  await saveProfiles(getData().profiles);
}

export async function refreshTools(profile: any, signal?: AbortSignal): Promise<ToolDef[]> {
  const client = await clientFor(profile);
  const tools = await client.transport.listTools(signal);
  profile.cachedTools = tools;
  profile.lastConnectedAt = Date.now();
  await saveProfiles(getData().profiles);
  return tools;
}

export function connectedProfiles(): any[] {
  return (getData().profiles || []).filter((p: any) => p.enabled);
}

export async function allConnectedTools(): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const p of connectedProfiles()) {
    let tools: ToolDef[] = p.cachedTools || [];
    if (!tools.length) {
      try {
        tools = await refreshTools(p);
      } catch {
        tools = [];
      }
    }
    for (const tool of tools) out.push({ profileId: p.id, serverName: p.name, tool });
  }
  return out;
}
