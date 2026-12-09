import http from "node:http";

export type MockMode = "modern" | "legacy" | "legacyOnly" | "sse";

export interface MockHandle {
  url: string;
  mode: MockMode;
  seen: { method: string; url: string; headers: http.IncomingHttpHeaders; body: any }[];
  close: () => Promise<void>;
}

const VERSION = "2026-07-28";

function sendJson(res: http.ServerResponse, status: number, body: any): void {
  if (res.destroyed || res.writableEnded) return;
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

function decodeHeader(value: unknown): string {
  if (typeof value !== "string") return "";
  if (value.startsWith("=?base64?") && value.endsWith("?=")) {
    return Buffer.from(value.slice(9, -2), "base64").toString("utf8");
  }
  return value;
}

const TOOLS = [
  {
    name: "get_weather",
    description: "Get weather for a city",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string" },
        region: { type: "string", "x-mcp-header": "Region" },
      },
      required: ["city"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_issue",
    description: "Create a GitHub issue",
    inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
    annotations: { destructiveHint: true },
  },
  {
    name: "stream_report",
    description: "Return a report over SSE",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "bad_header_tool",
    description: "Has an invalid x-mcp-header annotation",
    inputSchema: { type: "object", properties: { x: { type: "array", "x-mcp-header": "Bad" } } },
  },
];

function modernValidate(req: http.IncomingMessage, msg: any, res: http.ServerResponse): boolean {
  const pv = req.headers["mcp-protocol-version"];
  if (pv !== VERSION) {
    sendJson(res, 400, {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32022, message: "Unsupported protocol version", data: { supported: [VERSION] } },
    });
    return false;
  }
  const meta = msg?.params?._meta?.["io.modelcontextprotocol/protocolVersion"];
  if (meta !== pv) {
    sendJson(res, 400, { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32020, message: "Header mismatch: version" } });
    return false;
  }
  if (req.headers["mcp-method"] !== msg.method) {
    sendJson(res, 400, { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32020, message: "Header mismatch: method" } });
    return false;
  }
  const nameSource = msg.params?.name ?? msg.params?.uri;
  if (nameSource && decodeHeader(req.headers["mcp-name"]) !== nameSource) {
    sendJson(res, 400, { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32020, message: "Header mismatch: name" } });
    return false;
  }
  if (msg.method === "tools/call" && msg.params?.arguments?.region !== undefined) {
    if (decodeHeader(req.headers["mcp-param-region"]) !== String(msg.params.arguments.region)) {
      sendJson(res, 400, { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32020, message: "Header mismatch: region" } });
      return false;
    }
  }
  return true;
}

interface MockState {
  initialized: boolean;
  toolsOnly: boolean;
}

function handleMessage(
  mode: MockMode,
  state: MockState,
  msg: any,
  req: http.IncomingMessage,
  res: http.ServerResponse,
): void {
  if (mode === "modern" && !modernValidate(req, msg, res)) return;

  const reply = (result: any) => {
    if (res.destroyed || res.writableEnded) return;
    if (msg?.id === undefined) {
      res.writeHead(202);
      res.end();
      return;
    }
    sendJson(res, 200, { jsonrpc: "2.0", id: msg.id, result });
  };

  switch (msg?.method) {
    case "initialize":
      state.initialized = true;
      res.setHeader("Mcp-Session-Id", "sess-1");
      return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock", version: "1" } });
    case "notifications/initialized":
      res.writeHead(202);
      res.end();
      return;
    case "ping":
      return reply({});
    case "tools/list":
      if (mode !== "modern" && !state.initialized) {
        res.writeHead(400);
        res.end("Not initialized");
        return;
      }
      return reply({ tools: mode === "modern" ? TOOLS : TOOLS.slice(0, 2) });
    case "tools/call": {
      const name = msg.params?.name;
      const args = msg.params?.arguments || {};
      if (name === "slow") {
        setTimeout(() => reply({ content: [{ type: "text", text: "late" }] }), 500);
        return;
      }
      if (name === "stream_report") {
        if (res.destroyed) return;
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
        res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/progress", params: { progress: 1 } })}\n\n`);
        res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "stream ok" }] } })}\n\n`);
        res.end();
        return;
      }
      if (name === "create_issue") {
        return reply({ content: [{ type: "text", text: `issue: ${args.title || ""}` }] });
      }
      return reply({ content: [{ type: "text", text: `weather in ${args.city || "?"} (${args.region || "-"})` }] });
    }
    case "resources/list":
      if (state.toolsOnly) {
        sendJson(res, 404, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Method not found" } });
        return;
      }
      return reply({ resources: [{ uri: "file:///a.txt", name: "a.txt", mimeType: "text/plain" }] });
    case "resources/read":
      return reply({ contents: [{ uri: msg.params?.uri, mimeType: "text/plain", text: "hello resource" }] });
    case "prompts/list":
      return reply({ prompts: [{ name: "review", description: "Review code", arguments: [{ name: "code", required: true }] }] });
    case "prompts/get":
      return reply({ messages: [{ role: "user", content: { type: "text", text: "Review: " + (msg.params?.arguments?.code || "") } }] });
    default:
      sendJson(res, 404, { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32601, message: "Method not found" } });
  }
}

export async function startMockMcp(
  mode: MockMode,
  opts: { toolsOnly?: boolean } = {},
): Promise<MockHandle> {
  const seen: MockHandle["seen"] = [];
  const state: MockState = { initialized: false, toolsOnly: !!opts.toolsOnly };

  const server = http.createServer(async (req, res) => {
    if (mode === "sse" && req.method === "GET" && req.url === "/sse") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      res.write("event: endpoint\ndata: /messages\n\n");
      res.end();
      return;
    }
    if (mode === "sse" && req.url !== "/messages") {
      res.writeHead(405);
      res.end("Method not allowed");
      return;
    }
    if (mode === "legacy" && req.headers["mcp-protocol-version"] === VERSION) {
      res.writeHead(400);
      res.end("Bad Request");
      return;
    }

    let raw = "";
    for await (const chunk of req) raw += chunk;
    let msg: any = null;
    try {
      msg = raw ? JSON.parse(raw) : null;
    } catch {
      sendJson(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    seen.push({ method: req.method || "", url: req.url || "", headers: req.headers, body: msg });
    if (!msg) {
      sendJson(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Bad request" } });
      return;
    }
    if (mode === "legacyOnly" && !state.initialized && msg.method !== "initialize") {
      sendJson(res, 400, {
        jsonrpc: "2.0",
        id: msg.id ?? null,
        error: { code: -32022, message: "Unsupported protocol version", data: { supported: ["2025-11-25"] } },
      });
      return;
    }
    handleMessage(mode, state, msg, req, res);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: mode === "sse" ? `http://127.0.0.1:${port}/sse` : `http://127.0.0.1:${port}/mcp`,
    mode,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}
