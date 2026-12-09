import { isAllowedUrl } from "../security/allowlist";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface OpenAiToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ChatConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ToolSpec {
  name: string;
  description?: string;
  inputSchema?: any;
}

export function toOpenAiTools(tools: ToolSpec[]): any[] {
  return tools.map((t) => ({
    type: "function",
    function: {
      name: t.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
      description: (t.description || t.name).slice(0, 1024),
      parameters:
        t.inputSchema && typeof t.inputSchema === "object"
          ? t.inputSchema
          : { type: "object", properties: {} },
    },
  }));
}

export function endpoint(baseUrl: string): string {
  const base = (baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return "";
  if (/\/chat\/completions$/.test(base)) return base;
  return base + "/chat/completions";
}

export async function chatCompletion(
  cfg: ChatConfig,
  messages: ChatMessage[],
  tools: any[],
  signal?: AbortSignal,
): Promise<ChatMessage> {
  const url = endpoint(cfg.baseUrl);
  const check = isAllowedUrl(url);
  if (!check.ok) throw new Error(check.reason || "Invalid API URL");
  if (!cfg.model) throw new Error("Model name is empty");
  if (!cfg.apiKey) throw new Error("API key is empty");

  const body: any = {
    model: cfg.model,
    messages,
    temperature: cfg.temperature ?? 0.2,
  };
  if (cfg.maxTokens) body.max_tokens = cfg.maxTokens;
  if (tools.length) {
    body.tools = tools;
    body.tool_choice = "auto";
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || text.slice(0, 200) || `HTTP ${res.status}`;
    throw new Error(`API ${res.status}: ${msg}`);
  }
  const msg = data?.choices?.[0]?.message;
  if (!msg) throw new Error("API returned no message");
  return {
    role: "assistant",
    content: typeof msg.content === "string" ? msg.content : null,
    tool_calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : undefined,
  };
}
