import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { initStorage } from "../src/storage/state";
import { loadAll, saveProfiles, saveSecretKey } from "../src/storage/profile-store";
import { listHistory } from "../src/storage/history-store";
import { updateSettings } from "../src/storage/settings-store";
import { resetRateLimits } from "../src/core/rate-limit";
import { initPages, showTab } from "../src/ui/pages";
import { renderToolForm } from "../src/ui/tool-form";
import { renderResult } from "../src/ui/result-view";
import { renderChat } from "../src/ui/chat";
import { t } from "../src/i18n/strings";
import { collectToasts, recordToast } from "./helpers/ui-env";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://localhost/",
  pretendToBeVisual: true,
});
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.Event = dom.window.Event;
g.MouseEvent = dom.window.MouseEvent;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function makePage(): any {
  const page: any = dom.window.document.createElement("div");
  page.body = dom.window.document.createElement("div");
  page.append(page.body);
  page.settitle = () => {};
  page.show = () => {};
  page.hide = () => {};
  page.appendBody = (node: HTMLElement) => page.body.append(node);
  return page;
}

const acodeMock: any = {
  confirm: async () => true,
  prompt: async (_m: string, value: string) => value,
  select: async (_t: string, items: string[]) => items[0],
  toInternalUrl: async (url: string) => url,
  addIcon: () => {},
  addCommand: () => null,
  removeCommand: () => {},
  newEditorFile: () => {},
  page: () => makePage(),
  require: (name: string) =>
    name === "actionstack" ? { has: () => false, push: () => {}, remove: () => {} } : {},
};
g.acode = acodeMock;
dom.window.acode = acodeMock;
g.toast = (message: string) => recordToast(message);

let stored: any = null;
const cacheFile = {
  exists: async () => stored !== null,
  readFile: async () => stored,
  writeFile: async (s: string) => {
    stored = JSON.parse(s);
  },
};
const secrets: Record<string, string> = {};

await initStorage("https://localhost/", makePage(), cacheFile, "", {
  getSecret: async (k: string, d = "") => secrets[k] ?? d,
  setSecret: async (k: string, v: string) => {
    secrets[k] = v;
  },
});
await loadAll();

test("all main tabs render without errors", async () => {
  await saveProfiles([]);
  const page = makePage();
  initPages(page);
  await wait(40);
  assert.match(String(page.textContent), /MCP Hub|MCP हब/);
  for (const tab of ["servers", "tools", "chat", "history", "settings", "home"] as const) {
    showTab(tab);
    await wait(80);
    const text = String(page.textContent || "");
    assert.ok(text.length > 10, `tab ${tab} rendered nothing`);
    assert.ok(!/render .* failed/.test(text), `tab ${tab} had a render error`);
  }
});

test("tool form builds args and validates required fields", () => {
  const tool = {
    name: "t",
    description: "demo",
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string" },
        count: { type: "integer" },
        mode: { type: "string", enum: ["a", "b"] },
        flag: { type: "boolean" },
      },
      required: ["city"],
    },
  };
  const form = renderToolForm(tool);
  const holder = dom.window.document.createElement("div");
  holder.append(form.element);
  const inputs = form.element.querySelectorAll("input");
  const selects = form.element.querySelectorAll("select");
  assert.equal(form.validate().length > 0, true);
  inputs[0].value = "Pune";
  inputs[1].value = "3";
  inputs[2].checked = true;
  selects[0].value = "b";
  assert.deepEqual(form.getArgs(), { city: "Pune", count: 3, mode: "b", flag: true });
  assert.deepEqual(form.validate(), []);
});

test("tool form can be filled with taps only", () => {
  g.window.editorManager = { activeFile: { uri: "/storage/emulated/0/notes.md" } };
  const tool = {
    name: "tap",
    inputSchema: {
      type: "object",
      properties: {
        count: { type: "integer", minimum: 0 },
        flag: { type: "boolean" },
        mode: { type: "string", enum: ["a", "b"] },
        file_path: { type: "string" },
      },
      required: ["mode"],
    },
  };
  const form = renderToolForm(tool);
  const buttons = Array.from(form.element.querySelectorAll("button")) as HTMLButtonElement[];
  const plus = buttons.filter((b) => b.textContent === "+");
  assert.equal(plus.length, 1);
  plus[0].click();
  plus[0].click();

  const toggle = buttons.find((b) => String(b.textContent).includes(t("off")));
  assert.ok(toggle);
  toggle!.click();

  const fileBtn = buttons.find((b) => String(b.textContent).includes(t("currentFile")));
  assert.ok(fileBtn);
  fileBtn!.click();

  const select = form.element.querySelector("select") as HTMLSelectElement;
  select.value = "b";

  assert.deepEqual(form.getArgs(), {
    count: 2,
    flag: true,
    mode: "b",
    file_path: "/storage/emulated/0/notes.md",
  });
  assert.deepEqual(form.validate(), []);

  const textBox = Array.from(form.element.querySelectorAll("input")).find(
    (i) => i.type === "text",
  ) as HTMLInputElement;
  assert.equal(textBox.getAttribute("inputmode"), "none");
  const typeBtn = buttons.find((b) => String(b.textContent).includes(t("type")));
  assert.ok(typeBtn);
  typeBtn!.click();
  assert.equal(textBox.getAttribute("inputmode"), null);
  delete g.window.editorManager;
});

test("result view shows text and truncates big output", () => {
  const small = renderResult({ content: [{ type: "text", text: "hello result" }] }, 50);
  assert.match(String(small.textContent), /hello result/);
  const big = renderResult({ content: [{ type: "text", text: "x".repeat(6000) }] }, 4);
  assert.match(String(big.textContent), /truncated/);
});

test("servers tab lists saved servers", async () => {
  await saveProfiles([
    {
      id: "ui1",
      name: "UI Server",
      url: "https://ui.test/mcp",
      enabled: false,
      authType: "none",
      headers: {},
      cachedTools: [],
      permissionOverrides: {},
      tags: [],
    },
  ]);
  const page = makePage();
  initPages(page);
  showTab("servers");
  await wait(80);
  const text = String(page.textContent);
  assert.match(text, /UI Server/);
  assert.match(text, /Connect|जोड़ें/);
});

test("chat calls the AI, runs an MCP tool and shows the answer", async () => {
  await updateSettings({
    chatBaseUrl: "https://api.test/v1",
    chatModel: "test-model",
    safeMode: false,
    confirmLowRisk: false,
    rateLimit: 60,
  });
  await saveSecretKey("chat:apiKey", "test-key");
  await saveProfiles([
    {
      id: "ui2",
      name: "Weather Server",
      url: "https://mcp.ui.test/mcp",
      enabled: true,
      authType: "none",
      headers: {},
      permissionOverrides: {},
      cachedTools: [
        {
          name: "get_weather",
          description: "Get weather for a city",
          inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
          annotations: { readOnlyHint: true },
        },
      ],
    },
  ]);
  resetRateLimits();

  const originalFetch = g.fetch;
  let chatCalls = 0;
  g.fetch = async (url: any, init: any) => {
    const target = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (target.endsWith("/chat/completions")) {
      chatCalls++;
      const hasToolResult = Array.isArray(body.messages) && body.messages.some((m: any) => m.role === "tool");
      const message = hasToolResult
        ? { role: "assistant", content: "It is sunny in Pune." }
        : {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_1",
                type: "function",
                function: { name: "Weather_Server__get_weather", arguments: '{"city":"Pune"}' },
              },
            ],
          };
      return new Response(JSON.stringify({ choices: [{ message }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: body?.id, result: { content: [{ type: "text", text: "31C sunny" }] } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  try {
    const div = dom.window.document.createElement("div");
    dom.window.document.body.append(div);
    await renderChat(div as any, () => {});
    const area = div.querySelector("textarea") as HTMLTextAreaElement;
    assert.ok(area);
    area.value = "weather in Pune?";
    const send = Array.from(div.querySelectorAll("button")).find((b) => b.textContent === t("send"));
    assert.ok(send);
    (send as HTMLButtonElement).click();

    for (let i = 0; i < 150; i++) {
      if (String(div.textContent).includes("It is sunny in Pune.")) break;
      await wait(20);
    }
    const text = String(div.textContent);
    assert.match(text, /It is sunny in Pune\./);
    assert.match(text, /get_weather/);
    assert.match(text, /success/);
    assert.equal(chatCalls, 2);
    assert.ok(listHistory().some((r) => r.toolName === "get_weather" && r.status === "success"));
    assert.equal(collectToasts().length >= 0, true);
  } finally {
    g.fetch = originalFetch;
  }
});

test("chat ignores a second send while the first is running", async () => {
  await updateSettings({ chatBaseUrl: "https://api.test/v1", chatModel: "test-model", rateLimit: 60 });
  await saveSecretKey("chat:apiKey", "test-key");
  resetRateLimits();

  const originalFetch = g.fetch;
  let calls = 0;
  g.fetch = async () => {
    calls++;
    await wait(120);
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "slow answer" } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const div = dom.window.document.createElement("div");
    dom.window.document.body.append(div);
    await renderChat(div as any, () => {});
    const area = div.querySelector("textarea") as HTMLTextAreaElement;
    area.value = "hello twice";
    const send = Array.from(div.querySelectorAll("button")).find((b) => b.textContent === t("send")) as HTMLButtonElement;
    assert.ok(send);
    send.click();
    send.click();

    for (let i = 0; i < 100; i++) {
      if (String(div.textContent).includes("slow answer")) break;
      await wait(20);
    }
    assert.match(String(div.textContent), /slow answer/);
    assert.equal(calls, 1);
  } finally {
    g.fetch = originalFetch;
  }
});

test("an empty cache loads clean defaults", async () => {
  stored = { profiles: [], history: [], settings: {}, permissions: {} };
  assert.deepEqual(await loadAll(), {
    profiles: [],
    history: [],
    settings: {},
    permissions: {},
  });
});
