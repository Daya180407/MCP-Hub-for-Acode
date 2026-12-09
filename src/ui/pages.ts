import { el } from "./dom";
import { renderHome } from "./home";
import { renderServers } from "./servers";
import { renderTools, setToolsTarget } from "./tools";
import { renderChat } from "./chat";
import { renderHistory } from "./history";
import { renderSettings } from "./settings";
import { logger } from "../utils/logger";
import { t, type StringKey } from "../i18n/strings";

export type Tab = "home" | "servers" | "tools" | "chat" | "history" | "settings";

const TABS: Tab[] = ["home", "servers", "tools", "chat", "history", "settings"];
const LABEL_KEY: Record<Tab, StringKey> = {
  home: "home",
  servers: "servers",
  tools: "tools",
  chat: "chat",
  history: "history",
  settings: "settings",
};

let mainPage: any = null;
let contentEl: HTMLElement | null = null;
let tabButtons: Map<Tab, HTMLButtonElement> = new Map();
let activeTab: Tab = "home";
let renderGen = 0;

export function initPages(page: any): void {
  mainPage = page;
  if (!page) return;
  const root = el("div", { style: { display: "flex", flexDirection: "column", height: "100%" } });

  const bar = el("div", {
    style: {
      display: "flex",
      gap: "4px",
      padding: "6px",
      overflowX: "auto",
      borderBottom: "1px solid var(--border-color, #444)",
      flexShrink: "0",
    },
  });
  for (const tab of TABS) {
    const b = el("button", { text: t(LABEL_KEY[tab]) });
    b.style.padding = "6px 10px";
    b.style.borderRadius = "14px";
    b.style.border = "1px solid var(--border-color, #555)";
    b.style.background = "transparent";
    b.style.color = "inherit";
    b.style.fontSize = "12px";
    b.style.whiteSpace = "nowrap";
    b.addEventListener("click", () => showTab(tab));
    tabButtons.set(tab, b);
    bar.append(b);
  }
  root.append(bar);

  contentEl = el("div", { style: { flex: "1", overflowY: "auto", padding: "10px", paddingBottom: "40px" } });
  root.append(contentEl);

  page.appendBody(root);
  showTab("home");
}

export function showTab(tab: Tab): void {
  activeTab = tab;
  const gen = ++renderGen;
  for (const [key, b] of tabButtons) {
    const active = key === tab;
    b.textContent = t(LABEL_KEY[key]);
    b.style.background = active ? "rgba(59,130,246,0.2)" : "transparent";
    b.style.borderColor = active ? "var(--button-background-color, #3b82f6)" : "var(--border-color, #555)";
    b.style.fontWeight = active ? "bold" : "normal";
  }
  if (!contentEl) return;
  contentEl.innerHTML = "";
  contentEl.scrollTop = 0;
  const holder = el("div");
  contentEl.append(holder);

  void (async () => {
    try {
      if (tab === "home") await renderHome(holder, (name) => showTab(name as Tab));
      else if (tab === "servers")
        await renderServers(
          holder,
          refresh,
          (profileId, segment) => {
            setToolsTarget(profileId, segment);
            showTab("tools");
          },
        );
      else if (tab === "tools") await renderTools(holder, (name) => showTab(name as Tab));
      else if (tab === "chat") await renderChat(holder, (name) => showTab(name as Tab));
      else if (tab === "history") renderHistory(holder, refresh);
      else if (tab === "settings") await renderSettings(holder, refresh);
    } catch (e: any) {
      logger.error("render " + tab + " failed: " + String(e?.message || e));
      holder.append(el("div", { text: t("error") + ": " + (e?.message || String(e)), style: { color: "var(--error-color, #f55)" } }));
    }
    if (gen !== renderGen) holder.remove();
  })();
}

export function refresh(): void {
  const tab = activeTab;
  if (tab === "settings") {
    if (contentEl) contentEl.innerHTML = "";
    showTab(tab);
    return;
  }
  showTab(tab);
}

export function openTab(tab: Tab): void {
  try {
    mainPage?.show?.();
  } catch {
    // ignore
  }
  if (!contentEl) {
    initPages(mainPage);
  }
  showTab(tab);
}
