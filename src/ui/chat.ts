import { settings } from "../storage/settings-store";
import { getData, getSecretKey } from "../storage/profile-store";
import { allConnectedTools, connectedProfiles } from "../core/server-manager";
import { routeTools, type Candidate } from "../core/tool-router";
import { chatCompletion, toOpenAiTools, type ChatMessage, type ChatConfig } from "../core/chat-client";
import { runTool, resultText } from "../core/tool-runner";
import { choosePermission, showToast } from "./dialogs";
import { btn, card, el, heading, note, row, textarea } from "./dom";
import { chip, textTools } from "./touch";
import { t } from "../i18n/strings";

interface Entry {
  kind: "user" | "assistant" | "tool" | "error" | "note";
  text: string;
  status?: string;
}

let entries: Entry[] = [];
let apiMessages: ChatMessage[] = [];
let busy = false;
let abort: AbortController | null = null;

function buildTools(candidates: Candidate[]): { specs: any[]; map: Map<string, Candidate> } {
  const map = new Map<string, Candidate>();
  const specs: any[] = [];
  const used = new Set<string>();
  for (const c of candidates) {
    let base = `${c.serverName}__${c.tool.name}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!/^[a-zA-Z]/.test(base)) base = "t_" + base;
    base = base.slice(0, 60);
    let name = base;
    let i = 2;
    while (used.has(name)) {
      name = `${base.slice(0, 55)}_${i}`;
      i++;
    }
    used.add(name);
    map.set(name, c);
    specs.push({ name, description: c.tool.description || c.tool.name, inputSchema: c.tool.inputSchema });
  }
  return { specs, map };
}

function statusColor(status?: string): string {
  if (status === "success") return "#22c55e";
  if (status === "running") return "#f59e0b";
  return "#ef4444";
}

// A stopped turn can leave tool_calls without all tool results. OpenAI-compatible
// APIs reject that history, so keep only messages up to the last user message.
function repairToolTurn(): void {
  let lastUser = -1;
  for (let i = apiMessages.length - 1; i >= 0; i--) {
    if (apiMessages[i].role === "user") {
      lastUser = i;
      break;
    }
  }
  if (lastUser < 0) return;
  const tail = apiMessages.slice(lastUser + 1);
  const assistant = tail.find((m) => m.role === "assistant" && !!m.tool_calls?.length);
  if (!assistant) return;
  const needed = (assistant.tool_calls || []).map((c) => c.id);
  const answered = new Set(tail.filter((m) => m.role === "tool").map((m) => m.tool_call_id));
  if (needed.every((id) => answered.has(id))) return;
  apiMessages = apiMessages.slice(0, lastUser + 1);
}

export async function renderChat(root: HTMLElement, openTab: (tab: string) => void): Promise<void> {
  root.innerHTML = "";
  root.append(heading(t("chat")));
  root.append(note(t("chatHelp")));

  const actions = row();
  actions.append(
    btn(t("newChat"), () => {
      entries = [];
      apiMessages = [];
      paint();
    }, { small: true }),
    btn(t("chatConfig"), () => openTab("settings"), { small: true }),
  );
  root.append(actions);
  root.append(note(`${connectedProfiles().length} ${t("servers")} · ${settings().chatModel || "—"}`));

  const list = el("div", {
    style: {
      display: "flex",
      flexDirection: "column",
      gap: "6px",
      minHeight: "120px",
      maxHeight: "52vh",
      overflowY: "auto",
      padding: "4px 0",
      marginBottom: "6px",
    },
  });
  root.append(list);

  const status = el("div", { style: { fontSize: "12px", opacity: "0.8", minHeight: "16px" } });
  root.append(status);

  const inputBox = textarea("", 3, t("chatEmpty"));
  root.append(inputBox);

  const quick = el("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center" } });
  const quickTitle = el("span", { text: t("quickAsk") + ": ", style: { fontSize: "11px", opacity: "0.7" } });
  quick.append(quickTitle);
  for (const key of ["quickList", "quickExplain", "quickCheck"] as const) {
    quick.append(
      chip(t(key), () => {
        inputBox.value = t(key);
        inputBox.dispatchEvent(new Event("input", { bubbles: true }));
        inputBox.scrollIntoView?.({ block: "nearest" });
      }),
    );
  }
  root.append(quick);
  root.append(textTools(inputBox, { quietBox: false }));

  const sendBtn = btn(t("send"), () => void send(), { primary: true });
  const stopBtn = btn(t("stop"), () => abort?.abort(), { danger: true });
  const footer = row(sendBtn, stopBtn);
  root.append(footer);

  function paint(): void {
    list.innerHTML = "";
    if (!entries.length) {
      list.append(note(t("chatEmpty")));
    }
    for (const e of entries.slice(-200)) {
      if (e.kind === "user") {
        const bubble = el("div", {
          text: e.text,
          style: {
            alignSelf: "flex-end",
            maxWidth: "88%",
            background: "rgba(59,130,246,0.18)",
            border: "1px solid rgba(59,130,246,0.5)",
            borderRadius: "10px 10px 2px 10px",
            padding: "8px",
            fontSize: "13px",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          },
        });
        list.append(bubble);
      } else if (e.kind === "assistant") {
        list.append(
          el("div", {
            text: e.text,
            style: {
              alignSelf: "flex-start",
              maxWidth: "92%",
              border: "1px solid var(--border-color, #444)",
              borderRadius: "10px 10px 10px 2px",
              padding: "8px",
              fontSize: "13px",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            },
          }),
        );
      } else if (e.kind === "tool") {
        list.append(
          el("div", { style: { fontSize: "11px", opacity: "0.9", fontFamily: "monospace", color: statusColor(e.status) } },
            document.createTextNode(`▸ ${e.text}${e.status ? " · " + e.status : ""}`),
          ),
        );
      } else if (e.kind === "error") {
        list.append(el("div", { text: e.text, style: { fontSize: "12px", color: "var(--error-color, #f55)" } }));
      } else {
        list.append(el("div", { text: e.text, style: { fontSize: "12px", opacity: "0.7", fontStyle: "italic" } }));
      }
    }
    list.scrollTop = list.scrollHeight;
  }

  function syncButtons(): void {
    sendBtn.disabled = busy;
    stopBtn.disabled = !busy;
  }

  async function send(): Promise<void> {
    if (busy) return;
    const text = inputBox.value.trim();
    if (!text) return;

    // Lock the input before any await, so a second tap cannot start a second turn.
    busy = true;
    syncButtons();

    const cfg = settings();
    const key = await getSecretKey("chat:apiKey");
    if (!key) {
      busy = false;
      syncButtons();
      showToast(t("noApiKey"), 2500);
      openTab("settings");
      return;
    }
    if (!cfg.chatModel) {
      busy = false;
      syncButtons();
      showToast(t("modelEmpty"), 2500);
      openTab("settings");
      return;
    }

    entries.push({ kind: "user", text });
    apiMessages.push({ role: "user", content: text });
    inputBox.value = "";
    paint();

    const ctrl = new AbortController();
    abort = ctrl;
    const chatCfg: ChatConfig = { baseUrl: cfg.chatBaseUrl, model: cfg.chatModel, apiKey: key };

    try {
      const candidates = await allConnectedTools();
      for (let round = 0; round <= cfg.maxToolRounds; round++) {
        status.textContent = t("thinking");
        const routed = routeTools(candidates, text, 20);
        const built = buildTools(routed);
        const reply = await chatCompletion(
          chatCfg,
          [{ role: "system", content: cfg.chatSystemPrompt }, ...apiMessages],
          built.specs.length ? toOpenAiTools(built.specs) : [],
          ctrl.signal,
        );
        apiMessages.push(reply);
        if (reply.content) {
          entries.push({ kind: "assistant", text: reply.content });
          paint();
        }
        if (!reply.tool_calls?.length) {
          if (!reply.content) entries.push({ kind: "note", text: t("noResult") });
          break;
        }
        for (const call of reply.tool_calls) {
          const target = built.map.get(call.function.name);
          const label = target ? `${target.serverName} · ${target.tool.name}` : call.function.name;
          if (!target) {
            apiMessages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: "ERROR: unknown tool" });
            entries.push({ kind: "error", text: `${label}: unknown tool` });
            continue;
          }
          let args: any = {};
          if (call.function.arguments) {
            try {
              args = JSON.parse(call.function.arguments);
            } catch {
              apiMessages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: "ERROR: arguments are not valid JSON" });
              entries.push({ kind: "error", text: `${label}: invalid JSON arguments` });
              continue;
            }
          }
          entries.push({ kind: "tool", text: label, status: "running" });
          paint();
          status.textContent = `${t("toolCall")}: ${target.tool.name}`;
          const profile = (getData().profiles || []).find((p: any) => p.id === target.profileId);
          const outcome = profile
            ? await runTool(profile, target.tool, args, {
                signal: ctrl.signal,
                confirm: choosePermission,
                via: "chat",
              })
            : null;
          const content = outcome?.ok
            ? resultText(outcome.result).slice(0, 8000) || "(empty result)"
            : "ERROR: " + (outcome?.error || "server not found");
          apiMessages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content });
          entries[entries.length - 1] = {
            kind: "tool",
            text: label,
            status: outcome?.record.status || "error",
          };
          if (!outcome?.ok) {
            entries.push({ kind: "error", text: `${target.tool.name}: ${outcome?.error || "failed"}` });
          }
          paint();
          if (ctrl.signal.aborted) break;
        }
        if (round === cfg.maxToolRounds) {
          entries.push({ kind: "note", text: "Tool round limit reached." });
        }
      }
    } catch (e: any) {
      repairToolTurn();
      if (ctrl.signal.aborted) entries.push({ kind: "note", text: t("stopped") });
      else entries.push({ kind: "error", text: t("chatFailed") + ": " + (e?.message || String(e)) });
    } finally {
      busy = false;
      abort = null;
      status.textContent = "";
      paint();
      syncButtons();
    }
  }

  paint();
  syncButtons();
}
