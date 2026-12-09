import { getData, listPermissions } from "../storage/profile-store";
import { listHistory } from "../storage/history-store";
import { APP_VERSION } from "../version";
import { btn, card, el, heading, note, row, badge, copyText } from "./dom";
import { showToast } from "./dialogs";
import { t } from "../i18n/strings";

function stat(value: string | number, label: string): HTMLElement {
  return el("div", { style: { flex: "1 1 30%", minWidth: "90px", textAlign: "center", padding: "6px" } },
    el("div", { text: String(value), style: { fontSize: "20px", fontWeight: "bold" } }),
    el("div", { text: label, style: { fontSize: "11px", opacity: "0.75" } }),
  );
}

export async function renderHome(
  root: HTMLElement,
  openTab: (tab: string) => void,
): Promise<void> {
  root.append(heading(t("appName")));
  root.append(note(`v${APP_VERSION} · ${t("developer")}: Dayasagar Kumar`));

  const profiles = getData().profiles || [];
  const connected = profiles.filter((p: any) => p.enabled);
  const tools = connected.reduce((sum: number, p: any) => sum + (p.cachedTools?.length || 0), 0);
  const history = listHistory();
  const perms = Object.keys(await listPermissions()).length;

  const stats = el("div", { style: { display: "flex", flexWrap: "wrap", margin: "8px 0" } });
  stats.append(
    stat(`${connected.length}/${profiles.length}`, t("servers")),
    stat(tools, t("toolsCount")),
    stat(history.length, t("calls")),
    stat(perms, t("permissions")),
  );
  root.append(card(stats));

  root.append(
    row(
      btn(t("addServer"), () => openTab("servers"), { primary: true }),
      btn(t("chat"), () => openTab("chat")),
      btn(t("settings"), () => openTab("settings")),
    ),
  );

  root.append(heading(t("recent"), 3));
  const recent = history.slice(-5).reverse();
  if (!recent.length) {
    root.append(note(t("noHistory")));
  } else {
    for (const rec of recent) {
      const line = el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0", fontSize: "12px" } });
      line.append(
        el("span", { text: rec.toolName || "tool", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "55%" } }),
        badge(rec.status, rec.status === "success" ? "#22c55e" : rec.status === "denied" ? "#f59e0b" : "#ef4444"),
      );
      root.append(line);
    }
  }

  root.append(heading(t("about"), 3));
  root.append(note(t("securityNote")));
  const support = el("div", { style: { fontSize: "12px", marginTop: "4px", wordBreak: "break-all" } });
  support.append(el("span", { text: t("tapSupport") + " " }));
  support.append(
    btn(t("copy"), async () => {
      const ok = await copyText("https://t.me/dayasagar_support");
      showToast(ok ? t("copied") : t("failed"));
    }, { small: true }),
  );
  root.append(support);
}
