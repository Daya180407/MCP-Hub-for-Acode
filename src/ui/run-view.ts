import { runTool, resultText } from "../core/tool-runner";
import { settings } from "../storage/settings-store";
import { classifyRisk } from "../security/risk-classifier";
import { bridge } from "../integrations/acode-bridge";
import { renderToolForm } from "./tool-form";
import { renderResult, resultToText } from "./result-view";
import { openPage } from "./page-manager";
import { btn, copyText, el, heading, note, row, badge } from "./dom";
import { choosePermission, promptDialog, showToast } from "./dialogs";
import { t } from "../i18n/strings";

function riskColor(risk: string): string {
  if (risk === "high") return "#ef4444";
  if (risk === "medium") return "#f59e0b";
  return "#22c55e";
}

export function openToolRun(profile: any, tool: any): void {
  let ctrl: AbortController | null = null;
  openPage(
    "run",
    t("run") + ": " + (tool.title || tool.name),
    (body) => {
      const risk = classifyRisk(tool);
      body.append(
        el("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" } },
          el("strong", { text: profile.name }),
          badge(t(risk), riskColor(risk)),
        ),
      );
      const form = renderToolForm(tool);
      body.append(form.element);

      const actions = row();
      const runBtn = btn(t("run"), async () => {
        const errors = form.validate();
        if (errors.length) {
          resultBox.textContent = errors.join("; ");
          return;
        }
        ctrl = new AbortController();
        runBtn.disabled = true;
        cancelBtn.disabled = false;
        resultBox.innerHTML = "";
        resultBox.append(note(t("running")));
        const outcome = await runTool(profile, tool, form.getArgs(), {
          signal: ctrl.signal,
          confirm: choosePermission,
        });
        runBtn.disabled = false;
        cancelBtn.disabled = true;
        resultBox.innerHTML = "";
        if (!outcome.ok && outcome.status !== "success") {
          if (outcome.status === "denied") {
            resultBox.append(note(t("denied")));
            return;
          }
          if (outcome.status === "cancelled") {
            resultBox.append(note(t("cancelled")));
            return;
          }
          resultBox.append(note((t("error") + ": " + (outcome.error || "")).trim()));
          return;
        }
        const cap = settings().displayCapKB;
        resultBox.append(renderResult(outcome.result, cap));

        const tools = row();
        tools.append(
          btn(t("copy"), async () => {
            const ok = await copyText(resultToText(outcome.result));
            showToast(ok ? t("copied") : t("failed"));
          }),
          btn(t("saveFile"), async () => {
            await bridge.saveResult(resultText(outcome.result), `${tool.name}.json`);
          }),
          btn(t("saveAs"), async () => {
            const name = await promptDialog(t("saveFile"), `${tool.name}.json`);
            if (name) await bridge.saveResult(resultText(outcome.result), name);
          }, { small: true }),
          btn(t("insert"), async () => {
            await bridge.insertAtCursor(resultText(outcome.result));
            showToast(t("inserted"));
          }),
        );
        resultBox.append(tools);
      }, { primary: true });

      const cancelBtn = btn(t("cancel"), () => {
        ctrl?.abort();
      });
      cancelBtn.disabled = true;
      actions.append(runBtn, cancelBtn);
      body.append(actions);

      const resultBox = el("div");
      body.append(resultBox);
    },
    () => {
      ctrl?.abort();
      ctrl = null;
    },
  );
}

export function openResultPage(title: string, result: any): void {
  openPage("result", title, (body) => {
    body.append(heading(title, 3));
    body.append(renderResult(result, settings().displayCapKB));
    const text = resultToText(result);
    const actions = row();
    actions.append(
      btn(t("copy"), async () => {
        const ok = await copyText(text);
        showToast(ok ? t("copied") : t("failed"));
      }),
      btn(t("saveFile"), async () => {
        await bridge.saveResult(text, "mcp-result.json");
      }),
      btn(t("saveAs"), async () => {
        const name = await promptDialog(t("saveFile"), "mcp-result.json");
        if (name) await bridge.saveResult(text, name);
      }, { small: true }),
      btn(t("insert"), async () => {
        await bridge.insertAtCursor(text);
        showToast(t("inserted"));
      }),
    );
    body.append(actions);
  });
}
