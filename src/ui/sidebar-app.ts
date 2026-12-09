import { getData } from "../storage/profile-store";
import { logger } from "../utils/logger";
import { el } from "./dom";
import { APP_VERSION } from "../version";
import { t, type StringKey } from "../i18n/strings";

export function renderSidebar(
  container: HTMLElement,
  handlers: { openTab: (tab: "home" | "servers" | "tools" | "chat" | "history" | "settings") => void },
): void {
  container.innerHTML = "";
  const wrap = el("div", { style: { padding: "8px" } });

  wrap.append(el("h3", { text: "MCP Hub", style: { margin: "4px 0 6px" } }));
  wrap.append(el("div", { text: `v${APP_VERSION}`, style: { fontSize: "10px", opacity: "0.6", marginBottom: "6px" } }));

  const profiles = getData().profiles || [];
  const connected = profiles.filter((p: any) => p.enabled);
  const tools = connected.reduce((sum: number, p: any) => sum + (p.cachedTools?.length || 0), 0);
  wrap.append(
    el("div", {
      text: `${connected.length}/${profiles.length} ${t("servers")} · ${tools} ${t("tools")}`,
      style: { fontSize: "11px", opacity: "0.8", marginBottom: "8px" },
    }),
  );

  const items: { key: StringKey; tab: "home" | "servers" | "tools" | "chat" | "history" | "settings" }[] = [
    { key: "home", tab: "home" },
    { key: "servers", tab: "servers" },
    { key: "tools", tab: "tools" },
    { key: "chat", tab: "chat" },
    { key: "history", tab: "history" },
    { key: "settings", tab: "settings" },
  ];
  for (const item of items) {
    const b = el("button", { text: t(item.key) });
    b.style.display = "block";
    b.style.width = "100%";
    b.style.marginBottom = "5px";
    b.style.padding = "8px";
    b.style.borderRadius = "6px";
    b.style.border = "1px solid var(--border-color, #555)";
    b.style.background = "transparent";
    b.style.color = "inherit";
    b.addEventListener("click", () => {
      try {
        handlers.openTab(item.tab);
      } catch (e) {
        logger.error("sidebar open failed: " + String(e));
      }
    });
    wrap.append(b);
  }

  wrap.append(
    el("p", {
      text: t("securityNote"),
      style: { fontSize: "10px", opacity: "0.6", marginTop: "8px" },
    }),
  );
  container.append(wrap);
}
