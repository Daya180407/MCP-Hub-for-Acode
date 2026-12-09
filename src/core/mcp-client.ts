import { McpTransport } from "./transport-streamable-http";
import { settings } from "../storage/settings-store";

export interface McpClient {
  transport: McpTransport;
  profileId: string;
}

export function createClient(profile: any, token: string): McpClient {
  const t = new McpTransport({
    url: profile.url,
    token,
    authType: profile.authType || "bearer",
    headers: profile.headers || {},
    timeoutSec: profile.timeoutSec || settings().timeoutSec,
  });
  return { transport: t, profileId: profile.id };
}

export async function testConnection(
  client: McpClient,
  signal?: AbortSignal,
): Promise<{ ok: boolean; tools: number; version: string; error?: string }> {
  try {
    const tools = await client.transport.listTools(signal);
    return { ok: true, tools: tools.length, version: client.transport.protocolVersion };
  } catch (e: any) {
    return { ok: false, tools: 0, version: "", error: e?.message || String(e) };
  }
}
