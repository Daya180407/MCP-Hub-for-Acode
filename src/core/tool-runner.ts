import { classifyRisk } from "../security/risk-classifier";
import { redactArgs } from "../security/redaction";
import { checkRateLimit } from "./rate-limit";
import { settings } from "../storage/settings-store";
import { permKey, getPermission, setPermission } from "../storage/profile-store";
import { appendHistory } from "../storage/history-store";
import { clientFor } from "./server-manager";
import { uuid } from "../utils/uuid";
import type { McpClient } from "./mcp-client";
import type { ToolCallRecord } from "../models/tool-call-record";
import type { ToolDef } from "../models/tool-def";

export type PermissionDecision = "once" | "always" | "deny";

export interface ConfirmInfo {
  toolName: string;
  serverName: string;
  risk: "low" | "medium" | "high";
  argsPreview: string;
}

export interface RunOptions {
  signal?: AbortSignal;
  client?: McpClient;
  confirm?: (info: ConfirmInfo) => Promise<PermissionDecision>;
  via?: "ui" | "chat";
  interactive?: boolean;
  now?: number;
}

export interface RunOutcome {
  ok: boolean;
  status: ToolCallRecord["status"];
  result?: any;
  error?: string;
  record: ToolCallRecord;
}

function emptyRecord(profile: any, tool: ToolDef, args: any, risk: "low" | "medium" | "high", startedAt: number, via: "ui" | "chat"): ToolCallRecord {
  return {
    id: uuid(),
    profileId: profile.id,
    serverName: profile.name || "server",
    toolName: tool.name,
    argsRedacted: redactArgs(args || {}),
    startedAt,
    endedAt: null,
    durationMs: 0,
    status: "running",
    resultSummary: "",
    resultSize: 0,
    isError: false,
    errorMessage: null,
    riskLevel: risk,
    permission: "n/a",
    via,
  };
}

function finish(rec: ToolCallRecord, status: ToolCallRecord["status"], now: number): void {
  rec.status = status;
  rec.endedAt = now;
  rec.durationMs = Math.max(0, now - rec.startedAt);
}

export async function runTool(
  profile: any,
  tool: ToolDef,
  args: any,
  opts: RunOptions = {},
): Promise<RunOutcome> {
  const cfg = settings();
  const now = opts.now ?? Date.now();
  const via = opts.via || "ui";
  const risk = classifyRisk(tool);
  const rec = emptyRecord(profile, tool, args, risk, now, via);
  const pk = permKey(profile.id, tool.name);

  const override = profile.permissionOverrides?.[tool.name];
  let saved: "allow" | "deny" | null = override === "allow" ? "allow" : override === "deny" ? "deny" : null;
  if (!saved) saved = await getPermission(pk);

  if (saved === "deny") {
    finish(rec, "denied", now);
    rec.permission = "deny";
    rec.isError = true;
    rec.errorMessage = "Denied by saved permission";
    await appendHistory(rec);
    return { ok: false, status: "denied", error: rec.errorMessage, record: rec };
  }

  const needsConfirm =
    saved !== "allow" &&
    (risk === "high" || (risk === "medium" && cfg.safeMode) || (risk === "low" && cfg.confirmLowRisk));

  if (needsConfirm) {
    if (!opts.confirm) {
      finish(rec, "denied", now);
      rec.permission = "deny";
      rec.isError = true;
      rec.errorMessage = "Permission confirmation is unavailable";
      await appendHistory(rec);
      return { ok: false, status: "denied", error: rec.errorMessage, record: rec };
    }
    let choice: PermissionDecision = "deny";
    try {
      choice = await opts.confirm({
        toolName: tool.name,
        serverName: profile.name || "server",
        risk,
        argsPreview: JSON.stringify(rec.argsRedacted).slice(0, 300),
      });
    } catch {
      choice = "deny";
    }
    rec.permission = choice === "always" ? "always" : choice === "deny" ? "deny" : "allow-once";
    if (choice === "deny") {
      finish(rec, "denied", opts.now ?? Date.now());
      rec.isError = true;
      rec.errorMessage = "Denied by user";
      await appendHistory(rec);
      return { ok: false, status: "denied", error: rec.errorMessage, record: rec };
    }
    if (choice === "always") await setPermission(pk, "allow");
  } else {
    rec.permission = saved === "allow" ? "always" : "auto";
  }

  const rate = checkRateLimit("profile:" + profile.id, cfg.rateLimit);
  if (!rate.allowed) {
    finish(rec, "error", opts.now ?? Date.now());
    rec.isError = true;
    rec.errorMessage = "Rate limit reached";
    await appendHistory(rec);
    return { ok: false, status: "error", error: rec.errorMessage, record: rec };
  }

  try {
    const client = opts.client || (await clientFor(profile));
    const raw = await client.transport.callTool(tool.name, args || {}, opts.signal, tool);
    const text = resultText(raw);
    const capBytes = cfg.maxResultKB * 1024;
    const result =
      text.length > capBytes
        ? { content: [{ type: "text", text: text.slice(0, capBytes) + "\n… (truncated)" }] }
        : raw;
    rec.resultSize = text.length;
    rec.resultSummary = text.slice(0, 160);
    rec.isError = !!raw?.isError;
    finish(rec, rec.isError ? "error" : "success", opts.now ?? Date.now());
    if (rec.isError) rec.errorMessage = text.slice(0, 300) || "Tool returned an error";
    await appendHistory(rec);
    return { ok: !rec.isError, status: rec.status, result, error: rec.errorMessage || undefined, record: rec };
  } catch (e: any) {
    finish(rec, opts.signal?.aborted ? "cancelled" : "error", opts.now ?? Date.now());
    rec.isError = !opts.signal?.aborted;
    rec.errorMessage = opts.signal?.aborted ? "Cancelled" : e?.message || String(e);
    await appendHistory(rec);
    return { ok: false, status: rec.status, error: rec.errorMessage ?? undefined, record: rec };
  }
}

export function resultText(result: any): string {
  if (result == null) return "";
  if (typeof result === "string") return result;
  if (Array.isArray(result.content)) {
    return result.content
      .map((c: any) => (c?.type === "text" ? c.text : JSON.stringify(c)))
      .join("\n");
  }
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}
