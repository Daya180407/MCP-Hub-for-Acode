import { nextId, makeRequest, makeNotification, isError } from "./jsonrpc";
import { PREFERRED_VERSION, LEGACY_VERSIONS, pickVersion, isModernVersion, MODERN_ERRORS } from "./version-negotiation";
import { parseSse } from "./sse-parser";
import { encodeHeaderValue, extractMcpHeaders, sanitizeTools } from "./mcp-headers";
import { McpError } from "../utils/errors";
import { logger } from "../utils/logger";
import { APP_VERSION } from "../version";
import type { ToolDef } from "../models/tool-def";

export type TransportMode = "modern" | "legacy" | "sse";

export interface TransportConfig {
  url: string;
  token?: string;
  authType?: "none" | "bearer" | "custom";
  headers?: Record<string, string>;
  timeoutSec?: number;
  clientName?: string;
  clientVersion?: string;
}

const CLIENT_NAME = "MCP Hub for Acode";
const CLIENT_VERSION = APP_VERSION;

export class McpTransport {
  url: string;
  token: string;
  authType: string;
  headers: Record<string, string>;
  timeoutSec: number;
  clientName: string;
  clientVersion: string;

  mode: TransportMode | null = null;
  sessionId: string | null = null;
  protocolVersion: string = PREFERRED_VERSION;
  initialized = false;
  private ssePostUrl: string | null = null;
  private toolSchemas = new Map<string, any>();

  constructor(cfg: TransportConfig) {
    this.url = cfg.url;
    this.token = cfg.token || "";
    this.authType = cfg.authType || "bearer";
    const blocked = /^(content-type|accept|host|content-length|mcp-.*)$/i;
    this.headers = Object.fromEntries(
      Object.entries(cfg.headers || {}).filter(([key]) => !blocked.test(key)),
    );
    this.timeoutSec = Math.max(5, Math.min(120, cfg.timeoutSec || 30));
    this.clientName = cfg.clientName || CLIENT_NAME;
    this.clientVersion = cfg.clientVersion || CLIENT_VERSION;
  }

  private authHeaders(): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.token && this.authType === "bearer") h["Authorization"] = `Bearer ${this.token}`;
    else if (this.token && this.authType === "custom") h["Authorization"] = this.token;
    return h;
  }

  private meta(): Record<string, unknown> {
    return {
      "io.modelcontextprotocol/protocolVersion": this.protocolVersion,
      "io.modelcontextprotocol/clientInfo": { name: this.clientName, version: this.clientVersion },
      "io.modelcontextprotocol/clientCapabilities": {},
    };
  }

  private modernHeaders(method: string, params: any): Record<string, string> {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": this.protocolVersion,
      "Mcp-Method": method,
      ...this.authHeaders(),
      ...this.headers,
    };
    const name = params?.name ?? params?.uri;
    if (typeof name === "string" && name) h["Mcp-Name"] = encodeHeaderValue(name);
    if (method === "tools/call" && typeof params?.name === "string") {
      const schema = this.toolSchemas.get(params.name);
      if (schema) Object.assign(h, extractMcpHeaders(schema, params.arguments));
    }
    return h;
  }

  private legacyHeaders(): Record<string, string> {
    const h: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": this.protocolVersion,
      ...this.authHeaders(),
      ...this.headers,
    };
    if (this.sessionId) h["Mcp-Session-Id"] = this.sessionId;
    return h;
  }

  private postUrl(): string {
    return this.ssePostUrl || this.url;
  }

  private async post(
    url: string,
    body: any,
    headers: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<{ res: Response; done: () => void }> {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(() => ctrl.abort(), this.timeoutSec * 1000);
    const done = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    };
    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      return { res, done };
    } catch (e) {
      done();
      if (ctrl.signal.aborted) {
        throw new McpError(signal?.aborted ? "Request cancelled" : "Request timed out");
      }
      throw new McpError(`Network error: ${(e as Error)?.message || String(e)}`);
    }
  }

  async readResponse(res: Response, id: number): Promise<any> {
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("text/event-stream") && res.body) {
      let last: any = null;
      for await (const ev of parseSse(res.body)) {
        if (!ev.data) continue;
        let obj: any;
        try {
          obj = JSON.parse(ev.data);
        } catch {
          continue;
        }
        if (obj && obj.id === id && (obj.result !== undefined || obj.error !== undefined)) return obj;
        if (obj && (obj.result !== undefined || obj.error !== undefined)) last = obj;
      }
      return last;
    }
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { _raw: text.slice(0, 500) };
    }
  }

  private throwRpc(data: any, status: number, modern: boolean): never {
    if (isError(data)) {
      throw new McpError(
        data.error?.message || `RPC error ${data.error?.code}`,
        typeof data.error?.code === "number" ? data.error.code : status,
        data.error?.data,
        modern,
      );
    }
    throw new McpError(`HTTP ${status}`, status, data, modern);
  }

  async modernRpc(method: string, params: any, signal?: AbortSignal): Promise<any> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const id = nextId();
      const p = { ...(params || {}) };
      p._meta = { ...(p._meta || {}), ...this.meta() };
      const body = makeRequest(method, p, id);
      const { res, done } = await this.post(this.url, body, this.modernHeaders(method, p), signal);
      let data: any;
      try {
        data = await this.readResponse(res, id);
      } finally {
        done();
      }

      if (res.status === 400 && data?.error?.code === -32022) {
        const supported = data.error.data?.supported;
        const v = pickVersion(Array.isArray(supported) ? supported : undefined);
        if (v && v !== this.protocolVersion && isModernVersion(v)) {
          this.protocolVersion = v;
          continue;
        }
        // The server names only legacy revisions. Let the caller use initialize.
        throw new McpError(data.error?.message || "Unsupported protocol version", -32022, data, false);
      }

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new McpError(
            res.status === 401
              ? "Unauthorized (401). Check the token or log in again."
              : "Forbidden (403). The token has no access.",
            res.status,
            data,
            true,
          );
        }
        const code = data?.error?.code;
        const modernError = typeof code === "number" && MODERN_ERRORS.has(code);
        this.throwRpc(data, res.status, modernError);
      }

      if (isError(data)) this.throwRpc(data, res.status, true);
      if (!data) throw new McpError("Empty response from server");
      if (data.result?.resultType === "input_required") {
        throw new McpError(
          "Server needs more client input (multi round-trip). This client does not support that yet.",
          -32021,
          data.result,
          true,
        );
      }
      return data.result;
    }
    throw new McpError("Protocol version negotiation failed", -32022, undefined, true);
  }

  async legacyInitialize(signal?: AbortSignal): Promise<void> {
    if (this.initialized) return;
    let lastErr: any = null;
    for (const v of LEGACY_VERSIONS) {
      try {
        const id = nextId();
        const body = makeRequest(
          "initialize",
          {
            protocolVersion: v,
            clientInfo: { name: this.clientName, version: this.clientVersion },
            capabilities: {},
          },
          id,
        );
        this.protocolVersion = v;
        const { res, done } = await this.post(this.postUrl(), body, this.legacyHeaders(), signal);
        let data: any;
        try {
          const sid = res.headers.get("mcp-session-id");
          data = await this.readResponse(res, id);
          if (!res.ok || isError(data)) {
            lastErr = new McpError(
              data?.error?.message || `HTTP ${res.status}`,
              res.status,
              data,
            );
            continue;
          }
          this.sessionId = sid;
          this.protocolVersion = data?.result?.protocolVersion || v;
          this.initialized = true;
          try {
            const note = makeNotification("notifications/initialized");
            const p = await this.post(this.postUrl(), note, this.legacyHeaders());
            p.done();
            await p.res.text().catch(() => "");
          } catch {
            // optional notification
          }
          return;
        } finally {
          done();
        }
      } catch (e) {
        if (signal?.aborted) throw e;
        lastErr = e;
      }
    }
    throw lastErr || new McpError("Initialize failed");
  }

  async legacyRpc(method: string, params: any, signal?: AbortSignal): Promise<any> {
    if (!this.initialized) await this.legacyInitialize(signal);
    const id = nextId();
    const body = makeRequest(method, params, id);
    const { res, done } = await this.post(this.postUrl(), body, this.legacyHeaders(), signal);
    let data: any;
    try {
      data = await this.readResponse(res, id);
    } finally {
      done();
    }
    if (!res.ok) this.throwRpc(data, res.status, false);
    if (isError(data)) this.throwRpc(data, res.status, false);
    if (!data) throw new McpError("Empty response from server");
    return data.result;
  }

  private async sseProbe(signal?: AbortSignal): Promise<boolean> {
    if (this.ssePostUrl) return true;
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) return false;
      signal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(() => ctrl.abort(), Math.min(this.timeoutSec, 10) * 1000);
    try {
      const res = await fetch(this.url, {
        method: "GET",
        headers: { Accept: "text/event-stream", ...this.authHeaders(), ...this.headers },
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) return false;
      for await (const ev of parseSse(res.body)) {
        if (ev.event === "endpoint" && ev.data) {
          this.ssePostUrl = new URL(ev.data, this.url).toString();
          logger.info("legacy SSE endpoint: " + this.ssePostUrl);
          return true;
        }
      }
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
    return false;
  }

  async rpc(method: string, params?: any, signal?: AbortSignal): Promise<any> {
    if (this.mode === "modern") return this.modernRpc(method, params, signal);
    if (this.mode === "legacy" || this.mode === "sse") return this.legacyRpc(method, params, signal);

    try {
      const r = await this.modernRpc(method, params, signal);
      this.mode = "modern";
      return r;
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e instanceof McpError && e.modern) throw e;
      if (e instanceof McpError && /^(Network error|Request timed out|Request cancelled)/.test(e.message)) throw e;
      logger.warn("modern request failed, trying legacy: " + String(e));
      try {
        const r = await this.legacyRpc(method, params, signal);
        this.mode = "legacy";
        return r;
      } catch (e2) {
        if (signal?.aborted) throw e2;
        const ok = await this.sseProbe(signal);
        if (!ok) throw e2;
        this.initialized = false;
        const r = await this.legacyRpc(method, params, signal);
        this.mode = "sse";
        return r;
      }
    }
  }

  async listTools(signal?: AbortSignal): Promise<ToolDef[]> {
    const tools: ToolDef[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const res = await this.rpc("tools/list", cursor ? { cursor } : {}, signal);
      const list: any[] = Array.isArray(res?.tools) ? res.tools : [];
      tools.push(...list);
      cursor = typeof res?.nextCursor === "string" ? res.nextCursor : undefined;
      if (!cursor) break;
    }
    const clean = sanitizeTools(tools, (m) => logger.warn(m));
    for (const t of clean) {
      if (t?.name) this.toolSchemas.set(t.name, t.inputSchema);
    }
    return clean;
  }

  async callTool(name: string, args: any, signal?: AbortSignal, tool?: ToolDef): Promise<any> {
    if (tool?.inputSchema) this.toolSchemas.set(name, tool.inputSchema);
    return this.rpc("tools/call", { name, arguments: args || {} }, signal);
  }

  async listResources(signal?: AbortSignal): Promise<any[]> {
    try {
      const res = await this.rpc("resources/list", {}, signal);
      return Array.isArray(res?.resources) ? res.resources : [];
    } catch (e) {
      if (e instanceof McpError && e.code === -32601) return [];
      throw e;
    }
  }

  async readResource(uri: string, signal?: AbortSignal): Promise<any> {
    return this.rpc("resources/read", { uri }, signal);
  }

  async listPrompts(signal?: AbortSignal): Promise<any[]> {
    try {
      const res = await this.rpc("prompts/list", {}, signal);
      return Array.isArray(res?.prompts) ? res.prompts : [];
    } catch (e) {
      if (e instanceof McpError && e.code === -32601) return [];
      throw e;
    }
  }

  async getPrompt(name: string, args: Record<string, string>, signal?: AbortSignal): Promise<any> {
    return this.rpc("prompts/get", { name, arguments: args }, signal);
  }

  async ping(signal?: AbortSignal): Promise<boolean> {
    try {
      await this.rpc("ping", {}, signal);
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    this.mode = null;
    this.initialized = false;
    this.sessionId = null;
    this.ssePostUrl = null;
    this.protocolVersion = PREFERRED_VERSION;
  }
}
