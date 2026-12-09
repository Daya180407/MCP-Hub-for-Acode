import { getData } from "../storage/profile-store";
import {
  allConnectedTools,
  connectedProfiles,
  clientFor,
  refreshTools,
} from "../core/server-manager";
import type { Candidate } from "../core/tool-router";
import { classifyRisk } from "../security/risk-classifier";
import { openToolRun, openResultPage } from "./run-view";
import { btn, card, el, heading, input, note, row, select, badge } from "./dom";
import { showToast } from "./dialogs";
import { renderToolForm } from "./tool-form";
import { openPage, closePage } from "./page-manager";
import { withTools, textTools } from "./touch";
import { t } from "../i18n/strings";
import type { ToolsSegment } from "./servers";

interface ToolsState {
  segment: ToolsSegment;
  serverId: string;
  search: string;
  limit: number;
}

const state: ToolsState = { segment: "tools", serverId: "", search: "", limit: 80 };
let loadToken = 0;

export function setToolsTarget(profileId: string, segment: ToolsSegment): void {
  state.serverId = profileId;
  state.segment = segment;
  state.search = "";
  state.limit = 80;
}

function riskColor(risk: string): string {
  if (risk === "high") return "#ef4444";
  if (risk === "medium") return "#f59e0b";
  return "#22c55e";
}

export async function renderTools(root: HTMLElement, openTab: (tab: string) => void): Promise<void> {
  root.append(heading(t("tools")));

  const segments = el("div", { style: { display: "flex", gap: "4px", marginBottom: "8px" } });
  const segButtons = new Map<ToolsSegment, HTMLButtonElement>();
  const segmentsList: ToolsSegment[] = ["tools", "resources", "prompts"];
  for (const seg of segmentsList) {
    const b = btn(t(seg), () => {
      state.segment = seg;
      state.limit = 80;
      paintSegments();
      void load();
    }, { small: true });
    b.style.flex = "1";
    segButtons.set(seg, b);
    segments.append(b);
  }
  root.append(segments);

  const serverSelect = select([], "");
  const searchInput = input("", t("searchTools"), "search");
  searchInput.setAttribute("enterkeyhint", "search");
  const toolbar = row();
  toolbar.append(serverSelect);
  toolbar.append(btn("↻", () => void load(true), { small: true }));
  root.append(toolbar);

  const searchWrap = el("div", { style: { margin: "6px 0" } });
  searchWrap.append(withTools(searchInput, textTools(searchInput, { quietBox: false })));
  root.append(searchWrap);

  const content = el("div");
  root.append(content);

  const profiles = (getData().profiles || []).filter((p: any) => p.enabled);
  if (!profiles.length) {
    root.append(note(t("noServers")));
    root.append(btn(t("servers"), () => openTab("servers"), { primary: true }));
    return;
  }

  const options = profiles.map((p: any) => ({ value: p.id, label: p.name }));
  if (state.segment === "tools") options.unshift({ value: "all", label: t("allServers") });
  if (!options.some((o) => o.value === state.serverId)) {
    state.serverId = options[0].value;
  }
  serverSelect.innerHTML = "";
  for (const o of options) serverSelect.append(el("option", { value: o.value, text: o.label }));
  serverSelect.value = state.serverId;

  const paintSegments = () => {
    for (const [seg, b] of segButtons) {
      const active = seg === state.segment;
      b.style.fontWeight = active ? "bold" : "normal";
      b.style.borderColor = active ? "var(--button-background-color, #3b82f6)" : "var(--border-color, #555)";
      b.style.background = active ? "rgba(59,130,246,0.15)" : "transparent";
    }
    searchWrap.style.display = state.segment === "tools" ? "block" : "none";
  };

  const load = async (force = false): Promise<void> => {
    const token = ++loadToken;
    content.innerHTML = "";
    content.append(note(t("running")));
    try {
      if (state.segment === "tools") await loadTools(content, force, token);
      else if (state.segment === "resources") await loadResources(content, token);
      else await loadPrompts(content, token);
    } catch (e: any) {
      if (token !== loadToken) return;
      content.innerHTML = "";
      content.append(note((t("error") + ": " + (e?.message || String(e))).trim()));
    }
  };

  serverSelect.addEventListener("change", () => {
    state.serverId = serverSelect.value;
    state.limit = 80;
    void load();
  });
  searchInput.addEventListener("input", () => {
    state.search = searchInput.value;
    state.limit = 80;
    if (state.segment === "tools") void load();
  });

  paintSegments();
  await load();
}

async function collectCandidates(force: boolean): Promise<Candidate[]> {
  if (state.serverId !== "all") {
    const profile = (getData().profiles || []).find((p: any) => p.id === state.serverId);
    if (!profile) return [];
    let tools = profile.cachedTools || [];
    if (!tools.length || force) tools = await refreshTools(profile);
    return tools.map((tool: any) => ({ profileId: profile.id, serverName: profile.name, tool }));
  }
  let candidates = await allConnectedTools();
  if (!candidates.length || force) {
    candidates = [];
    for (const profile of connectedProfiles()) {
      try {
        const tools = force ? await refreshTools(profile) : profile.cachedTools || [];
        for (const tool of tools) candidates.push({ profileId: profile.id, serverName: profile.name, tool });
      } catch {
        // keep other servers working
      }
    }
  }
  return candidates;
}

async function loadTools(container: HTMLElement, force: boolean, token: number): Promise<void> {
  const all = await collectCandidates(force);
  if (token !== loadToken) return;
  container.innerHTML = "";
  const query = state.search.trim().toLowerCase();
  const filtered = query
    ? all.filter(
        (c) =>
          (c.tool.name || "").toLowerCase().includes(query) ||
          (c.tool.description || "").toLowerCase().includes(query),
      )
    : all;

  if (!filtered.length) {
    container.append(note(t("noTools")));
    return;
  }

  const slice = filtered.slice(0, state.limit);
  for (const c of slice) {
    const risk = classifyRisk(c.tool);
    const box = card();
    const title = el("div", { style: { fontWeight: "bold" } });
    title.append(el("span", { text: c.tool.title || c.tool.name }));
    title.append(badge(t(risk), riskColor(risk)));
    box.append(title);
    if (state.serverId === "all") {
      box.append(note(c.serverName));
    }
    if (c.tool.description) {
      box.append(el("div", { text: c.tool.description, style: { fontSize: "11px", opacity: "0.8", margin: "2px 0", maxHeight: "3.6em", overflow: "hidden" } }));
    }
    box.append(
      btn(
        t("run"),
        () => {
          const profile = (getData().profiles || []).find((p: any) => p.id === c.profileId);
          if (profile) openToolRun(profile, c.tool);
        },
        { primary: true },
      ),
    );
    container.append(box);
  }

  if (filtered.length > slice.length) {
    container.append(
      btn(`+${filtered.length - slice.length}`, () => {
        state.limit += 80;
        void loadTools(container, false, token);
      }),
    );
  }
}

async function loadResources(container: HTMLElement, token: number): Promise<void> {
  const profile = (getData().profiles || []).find((p: any) => p.id === state.serverId);
  if (!profile) return;
  const client = await clientFor(profile);
  const items = await client.transport.listResources();
  if (token !== loadToken) return;
  container.innerHTML = "";
  if (!items.length) {
    container.append(note(t("noResources")));
    return;
  }
  for (const res of items.slice(0, 100)) {
    const box = card();
    box.append(el("div", { text: res.title || res.name || res.uri, style: { fontWeight: "bold", wordBreak: "break-all" } }));
    box.append(el("div", { text: res.uri, style: { fontSize: "11px", opacity: "0.7", wordBreak: "break-all" } }));
    if (res.mimeType) box.append(note(String(res.mimeType)));
    box.append(
      btn(t("read"), async () => {
        try {
          showToast(t("running"), 1200);
          const result = await client.transport.readResource(res.uri);
          openResultPage(res.title || res.name || String(res.uri), resourceView(result));
        } catch (e: any) {
          showToast(t("failed") + ": " + (e?.message || String(e)), 3000);
        }
      }, { primary: true }),
    );
    container.append(box);
  }
}

function resourceView(result: any): any {
  const contents = Array.isArray(result?.contents) ? result.contents : [];
  if (!contents.length) return result;
  return {
    content: contents.map((c: any) => ({
      type: "text",
      text:
        typeof c.text === "string"
          ? c.text
          : typeof c.blob === "string"
            ? `[binary ${c.mimeType || "application/octet-stream"}, ${c.blob.length} base64 chars]`
            : JSON.stringify(c),
    })),
  };
}

function promptAsTool(prompt: any): any {
  const args = Array.isArray(prompt.arguments) ? prompt.arguments : [];
  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const arg of args) {
    if (!arg?.name) continue;
    properties[arg.name] = { type: "string", description: arg.description || "" };
    if (arg.required) required.push(arg.name);
  }
  return {
    name: prompt.name,
    description: prompt.description || "",
    inputSchema: { type: "object", properties, required },
  };
}

async function fetchPrompt(client: any, prompt: any, args: Record<string, string>): Promise<void> {
  try {
    showToast(t("running"), 1200);
    const result = await client.transport.getPrompt(prompt.name, args);
    const text = (result?.messages || [])
      .map((m: any) =>
        typeof m?.content?.text === "string" ? `${m.role}: ${m.content.text}` : JSON.stringify(m),
      )
      .join("\n\n");
    openResultPage(prompt.title || prompt.name, {
      content: [{ type: "text", text: text || JSON.stringify(result, null, 2) }],
    });
  } catch (e: any) {
    showToast(t("failed") + ": " + (e?.message || String(e)), 3000);
  }
}

async function loadPrompts(container: HTMLElement, token: number): Promise<void> {
  const profile = (getData().profiles || []).find((p: any) => p.id === state.serverId);
  if (!profile) return;
  const client = await clientFor(profile);
  const items = await client.transport.listPrompts();
  if (token !== loadToken) return;
  container.innerHTML = "";
  if (!items.length) {
    container.append(note(t("noPrompts")));
    return;
  }
  for (const prompt of items.slice(0, 100)) {
    const box = card();
    box.append(el("div", { text: prompt.title || prompt.name, style: { fontWeight: "bold" } }));
    if (prompt.description) box.append(note(String(prompt.description)));
    box.append(
      btn(t("get"), () => {
        const args = Array.isArray(prompt.arguments) ? prompt.arguments : [];
        if (!args.length) {
          void fetchPrompt(client, prompt, {});
          return;
        }
        openPage("prompt", prompt.title || prompt.name, (body) => {
          body.append(note(t("tapToFill")));
          const form = renderToolForm(promptAsTool(prompt));
          body.append(form.element);
          body.append(
            row(
              btn(t("get"), () => void fetchPrompt(client, prompt, form.getArgs() as Record<string, string>), { primary: true }),
              btn(t("cancel"), () => closePage("prompt")),
            ),
          );
        });
      }, { primary: true }),
    );
    container.append(box);
  }
}
