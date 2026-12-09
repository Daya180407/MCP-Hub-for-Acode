import test from "node:test";
import assert from "node:assert/strict";
import { startMockMcp } from "./helpers/mock-server";
import { McpTransport } from "../src/core/transport-streamable-http";

test("modern transport: metadata, headers, tools, resources and prompts", async (t) => {
  const server = await startMockMcp("modern");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });

  const tools = await transport.listTools();
  assert.equal(transport.mode, "modern");
  assert.equal(transport.protocolVersion, "2026-07-28");
  assert.deepEqual(
    tools.map((x) => x.name).sort(),
    ["create_issue", "get_weather", "stream_report"],
  );

  const result = await transport.callTool("get_weather", { city: "Pune", region: "west" });
  assert.match(result.content[0].text, /Pune/);
  const call = server.seen.find((s) => s.body?.method === "tools/call" && s.body?.params?.name === "get_weather");
  assert.ok(call);
  assert.equal(call!.headers["mcp-param-region"], "west");
  assert.equal(call!.headers["mcp-name"], "get_weather");
  assert.equal(call!.headers["mcp-method"], "tools/call");
  assert.equal(call!.body.params._meta["io.modelcontextprotocol/protocolVersion"], "2026-07-28");
  assert.equal(call!.body.params._meta["io.modelcontextprotocol/clientInfo"].name, "MCP Hub for Acode");

  const streamed = await transport.callTool("stream_report", {});
  assert.match(streamed.content[0].text, /stream ok/);

  const resources = await transport.listResources();
  assert.equal(resources[0].uri, "file:///a.txt");
  const read = await transport.readResource("file:///a.txt");
  assert.match(read.contents[0].text, /hello resource/);

  const prompts = await transport.listPrompts();
  assert.equal(prompts[0].name, "review");
  const prompt = await transport.getPrompt("review", { code: "x=1" });
  assert.match(prompt.messages[0].content.text, /x=1/);
  assert.equal(await transport.ping(), true);
});

test("modern transport: unsupported methods stay modern and return empty lists", async (t) => {
  const server = await startMockMcp("modern", { toolsOnly: true });
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });
  const tools = await transport.listTools();
  assert.equal(tools.length, 3);
  assert.deepEqual(await transport.listResources(), []);
});

test("legacy fallback: initialize handshake and session header", async (t) => {
  const server = await startMockMcp("legacy");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });

  const tools = await transport.listTools();
  assert.equal(transport.mode, "legacy");
  assert.equal(transport.protocolVersion, "2025-06-18");
  assert.equal(transport.sessionId, "sess-1");
  assert.equal(tools.length, 2);

  const result = await transport.callTool("get_weather", { city: "Delhi" });
  assert.match(result.content[0].text, /Delhi/);
  const inits = server.seen.filter((s) => s.body?.method === "initialize");
  assert.equal(inits.length, 1);
  const list = server.seen.find((s) => s.body?.method === "tools/list");
  assert.equal(list!.headers["mcp-session-id"], "sess-1");
  assert.equal(list!.body.params._meta, undefined);
});

test("server that lists only legacy versions falls back to initialize", async (t) => {
  const server = await startMockMcp("legacyOnly");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });

  const tools = await transport.listTools();
  assert.equal(transport.mode, "legacy");
  assert.equal(transport.protocolVersion, "2025-06-18");
  assert.equal(tools.length, 2);
  assert.equal(server.seen[0].headers["mcp-protocol-version"], "2026-07-28");
});

test("old HTTP+SSE transport: endpoint event and POST messages", async (t) => {
  const server = await startMockMcp("sse");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });

  const tools = await transport.listTools();
  assert.equal(transport.mode, "sse");
  assert.equal(tools.length, 2);
  assert.match(server.url, /\/sse$/);
  const posts = server.seen.filter((s) => s.url === "/messages");
  assert.ok(posts.length >= 2);
});

test("request cancellation aborts a running tool call", async (t) => {
  const server = await startMockMcp("modern");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });
  await transport.listTools();

  const ctrl = new AbortController();
  const pending = transport.callTool("slow", {}, ctrl.signal);
  setTimeout(() => ctrl.abort(), 50);
  await assert.rejects(pending, /cancel/i);
});

test("callTool mirrors x-mcp-header values without a prior list", async (t) => {
  const server = await startMockMcp("modern");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });
  const tool = {
    name: "get_weather",
    inputSchema: {
      type: "object",
      properties: { region: { type: "string", "x-mcp-header": "Region" } },
    },
  };
  const result = await transport.callTool("get_weather", { city: "Goa", region: "south" }, undefined, tool);
  assert.match(result.content[0].text, /Goa/);
  const call = server.seen.find((s) => s.body?.method === "tools/call");
  assert.equal(call!.headers["mcp-param-region"], "south");
});

test("unknown method surfaces a readable error", async (t) => {
  const server = await startMockMcp("modern");
  t.after(() => server.close());
  const transport = new McpTransport({ url: server.url, timeoutSec: 10 });
  await transport.listTools();
  await assert.rejects(transport.rpc("unknown/method", {}), /Method not found/);
});
