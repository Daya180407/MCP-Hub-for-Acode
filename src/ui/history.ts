import { listHistory, clearHistory } from "../storage/history-store";
import { bridge } from "../integrations/acode-bridge";
import { btn, card, el, heading, note, row, select, badge, copyText } from "./dom";
import { confirmDialog, showToast } from "./dialogs";
import { t } from "../i18n/strings";

function statusColor(status: string): string {
  if (status === "success") return "#22c55e";
  if (status === "denied" || status === "cancelled") return "#f59e0b";
  return "#ef4444";
}

export function renderHistory(root: HTMLElement, refresh: () => void): void {
  root.append(heading(t("history")));

  const filter = select(
    [
      { value: "all", label: t("all") },
      { value: "errors", label: t("errorsOnly") },
    ],
    "all",
  );
  filter.style.maxWidth = "160px";
  root.append(row(filter));

  root.append(
    row(
      btn(t("saveFile"), async () => {
        const all = listHistory();
        await bridge.saveResult(JSON.stringify(all, null, 2), "mcp-history.json");
      }, { small: true }),
      btn(t("clear"), async () => {
        if (!(await confirmDialog(t("clearHistory"), t("clearHistory") + "?"))) return;
        await clearHistory();
        refresh();
      }, { small: true, danger: true }),
    ),
  );

  const list = el("div", { style: { marginTop: "8px" } });
  root.append(list);

  let onlyErrors = false;
  const paint = () => {
    list.innerHTML = "";
    const records = listHistory()
      .filter((r) => !onlyErrors || (r.status !== "success" && r.status !== "running"))
      .slice()
      .reverse()
      .slice(0, 100);
    if (!records.length) {
      list.append(note(t("noHistory")));
      return;
    }
    for (const rec of records) {
      const box = card();
      const top = el("div", { style: { display: "flex", justifyContent: "space-between", gap: "6px", alignItems: "center" } });
      top.append(
        el("span", {
          text: `${rec.toolName} · ${rec.serverName || ""}`,
          style: { fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
        }),
        badge(rec.status, statusColor(rec.status)),
      );
      box.append(top);
      box.append(note(`${new Date(rec.startedAt).toLocaleString()} · ${rec.durationMs || 0} ms · ${rec.permission || ""}${rec.via === "chat" ? " · chat" : ""}`));

      const detail = el("div", { style: { display: "none", fontSize: "11px", marginTop: "4px" } });
      detail.append(
        el("pre", {
          text: JSON.stringify(rec.argsRedacted ?? {}, null, 2),
          style: { whiteSpace: "pre-wrap", wordBreak: "break-all", maxHeight: "140px", overflow: "auto" },
        }),
      );
      if (rec.errorMessage) detail.append(el("div", { text: rec.errorMessage, style: { color: "var(--error-color, #f55)" } }));
      if (rec.resultSummary) detail.append(note(rec.resultSummary));

      box.append(
        row(
          btn(t("details"), () => {
            detail.style.display = detail.style.display === "none" ? "block" : "none";
          }, { small: true }),
          btn(t("copy"), async () => {
            const ok = await copyText(JSON.stringify(rec, null, 2));
            showToast(ok ? t("copied") : t("failed"));
          }, { small: true }),
        ),
      );
      box.append(detail);
      list.append(box);
    }
  };

  filter.addEventListener("change", () => {
    onlyErrors = filter.value === "errors";
    paint();
  });
  paint();
}
