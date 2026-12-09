import { isAllowedUrl } from "../security/allowlist";

export interface OAuthConfig {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  scopes: string[];
  redirectUri: string;
  clientSecret?: string;
}

export interface TokenSet {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  obtainedAt?: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function randomString(len = 48): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToBase64Url(bytes);
}

export interface Pkce {
  verifier: string;
  challenge: string;
  method: "S256" | "plain";
}

export async function createPkce(): Promise<Pkce> {
  const verifier = randomString(48);
  const subtle = typeof crypto !== "undefined" ? crypto.subtle : undefined;
  if (subtle && typeof TextEncoder !== "undefined") {
    try {
      const data = new TextEncoder().encode(verifier);
      const digest = await subtle.digest("SHA-256", data);
      return { verifier, challenge: bytesToBase64Url(new Uint8Array(digest)), method: "S256" };
    } catch {
      // fall through to plain
    }
  }
  return { verifier, challenge: verifier, method: "plain" };
}

export function buildAuthUrl(cfg: OAuthConfig, state: string, pkce: Pkce): string {
  const u = new URL(cfg.authorizationEndpoint);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", cfg.redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", pkce.challenge);
  u.searchParams.set("code_challenge_method", pkce.method);
  if (cfg.scopes.length) u.searchParams.set("scope", cfg.scopes.join(" "));
  return u.toString();
}

export interface RedirectResult {
  code?: string;
  state?: string;
  error?: string;
}

export function parseRedirect(url: string): RedirectResult {
  const value = (url || "").trim();
  if (!value) return { error: "Empty redirect URL" };
  const query = value.includes("?") ? value.slice(value.indexOf("?") + 1) : value;
  const params = new URLSearchParams(query.split("#")[0]);
  const err = params.get("error");
  if (err) return { error: params.get("error_description") || err };
  const code = params.get("code") || "";
  const state = params.get("state") || "";
  if (!code) return { error: "No code in redirect URL" };
  return { code, state };
}

async function tokenRequest(cfg: OAuthConfig, body: Record<string, string>): Promise<TokenSet> {
  const allowed = isAllowedUrl(cfg.tokenEndpoint);
  if (!allowed.ok) throw new Error("Token endpoint blocked: " + (allowed.reason || "bad URL"));
  const payload = new URLSearchParams(body);
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (cfg.clientSecret) {
    headers["Authorization"] = "Basic " + base64Utf8(`${cfg.clientId}:${cfg.clientSecret}`);
  }
  const res = await fetch(cfg.tokenEndpoint, { method: "POST", headers, body: payload.toString() });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok || !data?.access_token) {
    const msg = data?.error_description || data?.error || `HTTP ${res.status}`;
    throw new Error("Token request failed: " + msg);
  }
  return { ...data, obtainedAt: Date.now() };
}

export async function exchangeCode(cfg: OAuthConfig, code: string, verifier: string): Promise<TokenSet> {
  return tokenRequest(cfg, {
    grant_type: "authorization_code",
    code,
    redirect_uri: cfg.redirectUri,
    client_id: cfg.clientId,
    code_verifier: verifier,
  });
}

export async function refreshToken(cfg: OAuthConfig, token: string): Promise<TokenSet> {
  return tokenRequest(cfg, {
    grant_type: "refresh_token",
    refresh_token: token,
    client_id: cfg.clientId,
  });
}

export function checkState(parsed: RedirectResult, expected: string): boolean {
  return !!parsed.state && parsed.state === expected;
}

export function isExpired(tokens: TokenSet, skewMs = 60000): boolean {
  if (!tokens.expires_in || !tokens.obtainedAt) return false;
  return Date.now() > tokens.obtainedAt + tokens.expires_in * 1000 - skewMs;
}
