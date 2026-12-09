import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedUrl } from "../src/security/allowlist";
import { redactArgs, maskToken } from "../src/security/redaction";
import { classifyRisk } from "../src/security/risk-classifier";
import { validate } from "../src/utils/schema-validator";
import { checkRateLimit } from "../src/core/rate-limit";
import { McpTransport } from "../src/core/transport-streamable-http";
import { routeTools, scoreTool } from "../src/core/tool-router";
import { encodeHeaderValue, extractMcpHeaders, findHeaderBindings, toolHeaderProblems, sanitizeTools } from "../src/core/mcp-headers";
import { pickVersion, PREFERRED_VERSION } from "../src/core/version-negotiation";
import { parseSse } from "../src/core/sse-parser";
import { buildAuthUrl, checkState, createPkce, exchangeCode, parseRedirect } from "../src/core/oauth";
import { endpoint, toOpenAiTools } from "../src/core/chat-client";
import { initStorage } from "../src/storage/state";
import { loadAll, getData, saveProfiles, permKey, setPermission } from "../src/storage/profile-store";
import { appendHistory } from "../src/storage/history-store";
import { updateSettings, settings } from "../src/storage/settings-store";
import { deleteSecret } from "../src/storage/secret-store";
import { exportProfiles, importProfiles } from "../src/integrations/config-io";
import { runTool } from "../src/core/tool-runner";

test("URL allowlist blocks unsafe schemes and plain http", () => {
  assert.equal(isAllowedUrl("https://example.com/mcp").ok, true);
  assert.equal(isAllowedUrl("http://localhost:3000/mcp").ok, true);
  assert.equal(isAllowedUrl("http://127.0.0.1/mcp").ok, true);
  assert.equal(isAllowedUrl("http://[::1]:3000/mcp").ok, true);
  assert.equal(isAllowedUrl("http://example.com/mcp").ok, false);
  assert.equal(isAllowedUrl("file:///etc/passwd").ok, false);
  assert.equal(isAllowedUrl("javascript:alert(1)").ok, false);
  assert.equal(isAllowedUrl("not a url").ok, false);
});

test("redaction masks secrets but keeps last 4 chars", () => {
  const out: any = redactArgs({ token: "abcdef123456", nested: { apiKey: "xyz9876" }, other: "ok" });
  assert.equal(out.token, "***3456");
  assert.equal(out.nested.apiKey, "***9876");
  assert.equal(out.other, "ok");
  assert.equal(maskToken("abcdef"), "****cdef");
});

test("risk classifier follows annotations and tool names", () => {
  assert.equal(classifyRisk({ name: "get_weather", annotations: { readOnlyHint: true } }), "low");
  assert.equal(classifyRisk({ name: "delete_repo", annotations: { readOnlyHint: true } }), "high");
  assert.equal(classifyRisk({ name: "create_issue", annotations: { destructiveHint: true } }), "high");
  assert.equal(classifyRisk({ name: "search" }), "medium");
});

test("schema validator reports required, type and range errors", () => {
  const schema = {
    type: "object",
    properties: {
      city: { type: "string", minLength: 2 },
      count: { type: "integer", minimum: 1 },
      mode: { type: "string", enum: ["a", "b"] },
      tags: { type: "array", items: { type: "string" } },
    },
    required: ["city"],
  };
  assert.deepEqual(validate(schema, { city: "Pune", count: 2, mode: "a", tags: ["x"] }), []);
  const errors = validate(schema, { city: "P", count: 0, mode: "z", tags: [1] });
  assert.ok(errors.some((e) => e.includes("min length")));
  assert.ok(errors.some((e) => e.includes("min 1")));
  assert.ok(errors.some((e) => e.includes("must be one of")));
  assert.ok(errors.some((e) => e.includes("expected string")));
  assert.ok(validate(schema, {}).some((e) => e.includes("required")));
});

test("rate limit allows N calls per window", () => {
  const key = "test-" + Math.random();
  const now = 1_000_000;
  assert.equal(checkRateLimit(key, 3, now).allowed, true);
  assert.equal(checkRateLimit(key, 3, now + 1).allowed, true);
  assert.equal(checkRateLimit(key, 3, now + 2).allowed, true);
  const blocked = checkRateLimit(key, 3, now + 3);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  assert.equal(checkRateLimit(key, 3, now + 60_001).allowed, true);
});

test("tool router ranks relevant tools first", () => {
  const weather = { name: "get_weather", description: "weather forecast", annotations: { readOnlyHint: true } };
  const issue = { name: "create_issue", description: "open a GitHub issue" };
  const docs = { name: "read_docs", description: "search docs" };
  assert.ok(scoreTool(weather, "what is the weather in Pune") > scoreTool(docs, "what is the weather in Pune"));
  const routed = routeTools(
    [
      { profileId: "p", serverName: "s", tool: issue },
      { profileId: "p", serverName: "s", tool: weather },
      { profileId: "p", serverName: "s", tool: docs },
    ],
    "weather please",
    2,
  );
  assert.equal(routed[0].tool.name, "get_weather");
  assert.equal(routed.length, 1);
  assert.equal(routeTools([{ profileId: "p", serverName: "s", tool: issue }], "", 5).length, 1);
  assert.equal(routeTools([{ profileId: "p", serverName: "s", tool: issue }], "zzz", 1).length, 1);
});

test("custom headers cannot override protocol headers", () => {
  const transport = new McpTransport({
    url: "https://example.test/mcp",
    headers: {
      "Mcp-Method": "evil",
      Accept: "text/html",
      "Content-Type": "text/plain",
      Authorization: "Bearer user-token",
      "X-Trace": "1",
    },
  });
  assert.deepEqual(transport.headers, { Authorization: "Bearer user-token", "X-Trace": "1" });
});

test("header values use the base64 sentinel when needed", () => {
  assert.equal(encodeHeaderValue("us-west1"), "us-west1");
  assert.equal(encodeHeaderValue(" padded "), "=?base64?IHBhZGRlZCA=?=");
  assert.equal(encodeHeaderValue("Hello, 世界"), "=?base64?SGVsbG8sIOS4lueVjA==?=");
  assert.equal(encodeHeaderValue("=?base64?literal?="), "=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?=");
});

test("x-mcp-header mirroring reads nested primitive values", () => {
  const schema = {
    type: "object",
    properties: {
      region: { type: "string", "x-mcp-header": "Region" },
      opts: { type: "object", properties: { tenant: { type: "integer", "x-mcp-header": "Tenant" } } },
      flag: { type: "boolean", "x-mcp-header": "Flag" },
    },
  };
  const headers = extractMcpHeaders(schema, { region: "west", opts: { tenant: 4 }, flag: false });
  assert.deepEqual(headers, { "Mcp-Param-Region": "west", "Mcp-Param-Tenant": "4", "Mcp-Param-Flag": "false" });
  assert.deepEqual(extractMcpHeaders(schema, {}), {});
});

test("invalid header annotations reject the tool", () => {
  const bad = {
    name: "bad",
    inputSchema: { type: "object", properties: { x: { type: "array", "x-mcp-header": "Bad" } } },
  };
  assert.ok(toolHeaderProblems(bad).length > 0);
  const badName = findHeaderBindings({ type: "object", properties: { a: { type: "string", "x-mcp-header": "not valid!" } } });
  assert.equal(badName.bindings.length, 0);
  assert.ok(badName.problems.length > 0);
  const duplicate = findHeaderBindings({
    type: "object",
    properties: {
      a: { type: "string", "x-mcp-header": "Region" },
      b: { type: "string", "x-mcp-header": "region" },
    },
  });
  assert.ok(duplicate.problems.some((p) => p.includes("duplicate")));
  const kept = sanitizeTools([bad, { name: "ok", inputSchema: { type: "object", properties: {} } }], () => {});
  assert.deepEqual(kept.map((t: any) => t.name), ["ok"]);
});

test("version negotiation prefers the modern revision", () => {
  assert.equal(pickVersion(undefined), PREFERRED_VERSION);
  assert.equal(pickVersion(["2025-06-18"]), "2025-06-18");
  assert.equal(pickVersion(["1999-01-01", "2025-11-25"]), "2025-11-25");
});

test("SSE parser handles comments, multi-line data and CRLF", async () => {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(enc.encode("event: message\r\ndata: a\r\n\r\n: ping\r\n"));
      controller.enqueue(enc.encode("data: b\ndata: c\n\n"));
      controller.close();
    },
  });
  const events: any[] = [];
  for await (const ev of parseSse(stream)) events.push(ev);
  assert.equal(events.length, 2);
  assert.equal(events[0].data, "a");
  assert.equal(events[1].data, "b\nc");
});

test("OAuth helpers build and parse a PKCE flow", async () => {
  const pkce = await createPkce();
  assert.ok(pkce.verifier.length >= 40);
  assert.ok(pkce.challenge.length >= 40);
  const url = buildAuthUrl(
    {
      authorizationEndpoint: "https://auth.example.com/authorize",
      tokenEndpoint: "https://auth.example.com/token",
      clientId: "client-1",
      scopes: ["repo", "read:org"],
      redirectUri: "http://localhost/oauth/callback",
    },
    "state-1",
    pkce,
  );
  const parsedUrl = new URL(url);
  assert.equal(parsedUrl.searchParams.get("client_id"), "client-1");
  assert.equal(parsedUrl.searchParams.get("code_challenge"), pkce.challenge);
  assert.equal(parsedUrl.searchParams.get("state"), "state-1");
  assert.equal(parsedUrl.searchParams.get("scope"), "repo read:org");
  assert.deepEqual(parseRedirect("http://localhost/cb?code=abc&state=state-1"), { code: "abc", state: "state-1" });
  assert.ok(parseRedirect("http://localhost/cb?error=denied").error);
  assert.ok(parseRedirect("http://localhost/cb").error);
  assert.equal(checkState({ code: "a", state: "s" }, "s"), true);
  assert.equal(checkState({ code: "a", state: "x" }, "s"), false);
  assert.equal(checkState({ code: "a" }, "s"), false);
  await assert.rejects(
    exchangeCode(
      {
        authorizationEndpoint: "https://auth.example.com/authorize",
        tokenEndpoint: "http://evil.example.com/token",
        clientId: "c",
        scopes: [],
        redirectUri: "http://localhost/cb",
      },
      "code",
      pkce.verifier,
    ),
    /blocked/i,
  );

  const originalFetch = globalThis.fetch;
  let seen: any = null;
  globalThis.fetch = (async (url: any, init: any) => {
    seen = { url: String(url), headers: init?.headers, body: String(init?.body || "") };
    return new Response(JSON.stringify({ access_token: "new-token", token_type: "bearer" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const tokens = await exchangeCode(
      {
        authorizationEndpoint: "https://auth.example.com/authorize",
        tokenEndpoint: "https://auth.example.com/token",
        clientId: "id-1",
        clientSecret: "sëcret",
        scopes: [],
        redirectUri: "http://localhost/cb",
      },
      "code-1",
      pkce.verifier,
    );
    assert.equal(tokens.access_token, "new-token");
    assert.equal(seen.url, "https://auth.example.com/token");
    assert.match(seen.headers.Authorization, /^Basic /);
    assert.match(seen.body, /grant_type=authorization_code/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat client builds endpoint and tool schemas", () => {
  assert.equal(endpoint("https://api.openai.com/v1"), "https://api.openai.com/v1/chat/completions");
  assert.equal(endpoint("https://api.openai.com/v1/"), "https://api.openai.com/v1/chat/completions");
  assert.equal(endpoint("https://x.test/v1/chat/completions"), "https://x.test/v1/chat/completions");
  assert.equal(endpoint(""), "");
  const tools = toOpenAiTools([{ name: "a b", description: "d", inputSchema: { type: "object" } }]);
  assert.equal(tools[0].function.name, "a_b");
  assert.equal(tools[0].type, "function");
});

test("storage, history, permissions and config import/export work together", async () => {
  let stored: any = null;
  const cacheFile = {
    exists: async () => stored !== null,
    readFile: async () => stored,
    writeFile: async (s: string) => {
      stored = JSON.parse(s);
    },
  };
  const secrets: Record<string, string> = {};
  initStorage("https://localhost/", null, cacheFile, "", {
    getSecret: async (k: string, d = "") => secrets[k] ?? d,
    setSecret: async (k: string, v: string) => {
      secrets[k] = v;
    },
  });
  await loadAll();
  await saveProfiles([
    { id: "p1", name: "One", url: "https://one.example/mcp", authType: "bearer", headers: { "X-A": "1", Authorization: "Bearer top-secret" }, enabled: true },
  ]);
  await setPermission(permKey("p1", "get_weather"), "allow");
  await updateSettings({ rateLimit: 5, historyLimit: 10 });
  assert.equal(settings().rateLimit, 5);

  for (let i = 0; i < 15; i++) {
    await appendHistory({ id: "h" + i, toolName: "t", status: "success", startedAt: i, argsRedacted: {} });
  }
  assert.equal(getData().history.length, 10);

  const exported = exportProfiles();
  const bundle = JSON.parse(exported);
  assert.equal(bundle.format, "mcp-hub-profiles");
  assert.equal(bundle.profiles.length, 1);
  assert.equal(bundle.profiles[0].name, "One");
  assert.equal(bundle.profiles[0].headers["X-A"], "1");
  assert.ok(!exported.includes("top-secret"));
  assert.equal(bundle.profiles[0].headers.Authorization, undefined);

  const imported = await importProfiles(
    JSON.stringify({
      profiles: [
        { name: "Two", url: "https://two.example/mcp", authType: "none" },
        { name: "Dup", url: "https://one.example/mcp" },
        { name: "Bad", url: "file:///etc/passwd" },
        { name: "NoUrl" },
        {
          name: "OAuth",
          url: "https://oauth.example/mcp",
          authType: "oauth",
          oauth: { authorizationEndpoint: "https://auth.example/a", tokenEndpoint: "http://evil.example/t", clientId: "c" },
        },
      ],
    }),
  );
  assert.equal(imported.added, 2);
  assert.equal(imported.skipped, 3);
  const oauthProfile = getData().profiles.find((p: any) => p.name === "OAuth");
  assert.equal(oauthProfile.oauth, null);
  assert.equal(getData().profiles.length, 3);
  assert.equal(getData().permissions["p1::get_weather"], "allow");
});

test("tool runner enforces permissions, rate limits and records history", async () => {
  let stored: any = null;
  const cacheFile = {
    exists: async () => stored !== null,
    readFile: async () => stored,
    writeFile: async (s: string) => {
      stored = JSON.parse(s);
    },
  };
  const secrets: Record<string, string> = {};
  initStorage("https://localhost/", null, cacheFile, "", {
    getSecret: async (k: string, d = "") => secrets[k] ?? d,
    setSecret: async (k: string, v: string) => {
      secrets[k] = v;
    },
  });
  await loadAll();
  await updateSettings({ rateLimit: 30, safeMode: true, confirmLowRisk: false });
  const profile = { id: "pr", name: "Mock", url: "https://mock.test/mcp", authType: "none", permissionOverrides: {} };
  const readTool = { name: "get_weather", annotations: { readOnlyHint: true } };
  const writeTool = { name: "create_issue", annotations: { destructiveHint: true } };

  const okClient: any = {
    profileId: "pr",
    transport: { callTool: async () => ({ content: [{ type: "text", text: "sunny" }] }) },
  };
  const outcome = await runTool(profile, readTool, { city: "Pune" }, { client: okClient });
  assert.equal(outcome.ok, true);

  const bigClient: any = {
    profileId: "pr",
    transport: { callTool: async () => ({ content: [{ type: "text", text: "y".repeat(40_000) }] }) },
  };
  await updateSettings({ maxResultKB: 16 });
  const capped = await runTool(profile, readTool, {}, { client: bigClient });
  assert.equal(capped.ok, true);
  assert.match(String(capped.result.content[0].text), /truncated/);
  assert.ok(String(capped.result.content[0].text).length < 40_000);
  await updateSettings({ maxResultKB: 1024 });
  assert.equal(outcome.record.permission, "auto");
  assert.equal(outcome.record.status, "success");
  assert.match(outcome.record.resultSummary, /sunny/);

  const denied = await runTool(profile, writeTool, { title: "x" }, {
    client: okClient,
    confirm: async () => "deny",
  });
  assert.equal(denied.status, "denied");
  assert.equal(denied.ok, false);

  const closedDialog = await runTool(profile, writeTool, { title: "y" }, {
    client: okClient,
    confirm: async () => {
      throw new Error("dialog closed");
    },
  });
  assert.equal(closedDialog.status, "denied");
  assert.equal(closedDialog.record.permission, "deny");

  const always = await runTool(profile, writeTool, { title: "z" }, {
    client: okClient,
    confirm: async () => "always",
  });
  assert.equal(always.ok, true);
  assert.equal(always.record.permission, "always");
  assert.equal(getData().permissions["pr::create_issue"], "allow");

  let asked = 0;
  const second = await runTool(profile, writeTool, { title: "z2" }, {
    client: okClient,
    confirm: async () => {
      asked++;
      return "once";
    },
  });
  assert.equal(second.ok, true);
  assert.equal(asked, 0);

  const failClient: any = {
    profileId: "pr",
    transport: {
      callTool: async () => {
        throw new Error("boom");
      },
    },
  };
  const failed = await runTool(profile, readTool, {}, { client: failClient, via: "chat" });
  assert.equal(failed.status, "error");
  assert.match(String(failed.error), /boom/);
  assert.equal(failed.record.via, "chat");

  await updateSettings({ rateLimit: 1 });
  const limitedProfile = { ...profile, id: "pr-limit" };
  const first = await runTool(limitedProfile, readTool, {}, { client: okClient, now: 9_000_000 });
  assert.equal(first.ok, true);
  const limited = await runTool(limitedProfile, readTool, {}, { client: okClient, now: 9_000_001 });
  assert.equal(limited.status, "error");
  assert.match(String(limited.error), /Rate limit/);
  assert.ok(getData().history.length > 0);
});

test("deleting a secret is safe when secret storage is missing", async () => {
  initStorage("https://localhost/", null, null, "", null);
  await deleteSecret("any-key");
});
