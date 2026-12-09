import {
  getData,
  getSecretKey,
  saveSecretKey,
  listPermissions,
  clearPermission,
} from "../storage/profile-store";
import { settings, updateSettings } from "../storage/settings-store";
import { clearHistory } from "../storage/history-store";
import { resetRateLimits } from "../core/rate-limit";
import { exportProfiles, importProfiles } from "../integrations/config-io";
import { logger } from "../utils/logger";
import { APP_VERSION } from "../version";
import { btn, card, checkbox, copyText, el, field, heading, input, note, row, select, separator, textarea } from "./dom";
import { numberField, readClipboard, textTools, withTools } from "./touch";
import { confirmDialog, promptDialog, showToast } from "./dialogs";
import { t } from "../i18n/strings";

export async function renderSettings(root: HTMLElement, refresh: () => void): Promise<void> {
  const cfg = settings();
  const chatKey = await getSecretKey("chat:apiKey");

  root.append(heading(t("settings")));

  const language = select(
    [
      { value: "en", label: t("english") },
      { value: "hi", label: t("hindi") },
    ],
    cfg.language,
  );
  const safeMode = checkbox(t("safeMode"), cfg.safeMode);
  const confirmLow = checkbox(t("risk") + ": " + t("low"), cfg.confirmLowRisk);
  const rate = input(String(cfg.rateLimit), "30", "number");
  const timeout = input(String(cfg.timeoutSec), "30", "number");
  const maxResult = input(String(cfg.maxResultKB), "1024", "number");

  const displayCap = input(String(cfg.displayCapKB), "50", "number");
  const historyLimit = input(String(cfg.historyLimit), "100", "number");

  root.append(
    field(t("language"), language),
    safeMode.wrap,
    confirmLow.wrap,
    field(t("rateLimit"), numberField(rate, { min: 1, max: 600, step: 5 })),
    field(t("timeout"), numberField(timeout, { min: 5, max: 120, step: 5 })),
    field(t("displayCap"), numberField(displayCap, { min: 4, max: 512, step: 4 })),
    field(t("maxResultKB"), numberField(maxResult, { min: 16, max: 8192, step: 128 })),
    field(t("historyLimit"), numberField(historyLimit, { min: 10, max: 500, step: 10 })),
  );

  root.append(separator());
  root.append(heading(t("chatConfig"), 3));
  root.append(note(t("apiHint")));
  const baseUrl = input(cfg.chatBaseUrl, "https://api.openai.com/v1", "url");
  const model = input(cfg.chatModel, "gpt-4o-mini");
  const apiKey = input("", chatKey ? "(saved — leave empty to keep)" : "sk-...", "password");
  const systemPrompt = textarea(cfg.chatSystemPrompt, 3);
  const maxRounds = input(String(cfg.maxToolRounds), "4", "number");
  root.append(
    field(t("baseUrl"), withTools(baseUrl, textTools(baseUrl, {
      presets: ["https://api.openai.com/v1", "https://openrouter.ai/api/v1", "https://api.groq.com/openai/v1"],
    }))),
    field(t("model"), withTools(model, textTools(model, {
      presets: ["gpt-4o-mini", "gpt-4.1-mini", "llama-3.3-70b-versatile"],
    }))),
    field(t("apiKey"), withTools(apiKey, textTools(apiKey))),
    field(t("systemPrompt"), withTools(systemPrompt, textTools(systemPrompt, { quietBox: false }))),
    field(t("maxRounds"), numberField(maxRounds, { min: 1, max: 8, step: 1 })),
  );

  root.append(
    btn(
      t("saveSettings"),
      async () => {
        try {
          const next = await updateSettings({
            language: language.value === "hi" ? "hi" : "en",
            safeMode: safeMode.input.checked,
            confirmLowRisk: confirmLow.input.checked,
            rateLimit: Number(rate.value) || 30,
            timeoutSec: Number(timeout.value) || 30,
            maxResultKB: Number(maxResult.value) || 1024,
            displayCapKB: Number(displayCap.value) || 50,
            historyLimit: Number(historyLimit.value) || 100,
            chatBaseUrl: baseUrl.value.trim() || "https://api.openai.com/v1",
            chatModel: model.value.trim(),
            maxToolRounds: Number(maxRounds.value) || 4,
            chatSystemPrompt: systemPrompt.value,
          });
          if (apiKey.value.trim()) await saveSecretKey("chat:apiKey", apiKey.value.trim());
          showToast(t("saved"));
          if (next.language !== cfg.language) refresh();
        } catch (e: any) {
          showToast(t("failed") + ": " + (e?.message || String(e)), 3500);
        }
      },
      { primary: true },
    ),
  );

  root.append(separator());
  root.append(heading(t("permissions"), 3));
  const perms = await listPermissions();
  const keys = Object.keys(perms);
  if (!keys.length) {
    root.append(note(t("noPermissions")));
  } else {
    for (const key of keys) {
      const [profileId, ...rest] = key.split("::");
      const toolName = rest.join("::");
      const profile = (getData().profiles || []).find((p: any) => p.id === profileId);
      const box = card();
      box.append(el("div", { text: `${profile?.name || profileId} · ${toolName}`, style: { fontSize: "12px", wordBreak: "break-all" } }));
      box.append(
        row(
          btn(t("revoke"), async () => {
            await clearPermission(key);
            refresh();
          }, { small: true, danger: true }),
        ),
      );
      root.append(box);
    }
    root.append(
      btn(t("revokeAll"), async () => {
        if (!(await confirmDialog(t("revokeAll"), t("revokeAll") + "?"))) return;
        for (const key of Object.keys(await listPermissions())) await clearPermission(key);
        refresh();
      }, { danger: true }),
    );
  }

  root.append(separator());
  root.append(heading(t("data"), 3));
  root.append(
    row(
      btn(t("exportConfig"), async () => {
        const ok = await copyText(exportProfiles());
        showToast(ok ? t("exportDone") : t("failed"));
      }, { small: true }),
      btn(t("importConfig"), async () => {
        const clipboard = (await readClipboard()) || "";
        let text = clipboard.trim().startsWith("{") ? clipboard : "";
        if (!text) text = (await promptDialog(t("importConfig") + " (JSON)", "", "textarea")) || "";
        if (!text) return;
        const result = await importProfiles(text);
        showToast(`${t("importDone")}: +${result.added} (-${result.skipped})` + (result.errors.length ? " · " + result.errors[0] : ""), 4000);
        refresh();
      }, { small: true }),
      btn(t("clearHistory"), async () => {
        await clearHistory();
        showToast(t("saved"));
        refresh();
      }, { small: true, danger: true }),
      btn(t("resetLimits"), () => {
        resetRateLimits();
        showToast(t("saved"));
      }, { small: true }),
    ),
  );

  root.append(separator());
  root.append(heading(t("logs"), 3));
  const logs = logger.entries().slice(-30).reverse();
  if (!logs.length) root.append(note("—"));
  for (const entry of logs) {
    root.append(el("div", { text: `${new Date(entry.ts).toLocaleTimeString()} ${entry.level}: ${entry.msg}`, style: { fontSize: "11px", opacity: "0.8", wordBreak: "break-all" } }));
  }
  root.append(
    btn(t("clear"), () => {
      logger.clear();
      refresh();
    }, { small: true }),
  );

  root.append(separator());
  root.append(heading(t("about"), 3));
  root.append(note(`${t("version")}: ${APP_VERSION}`));
  root.append(note(`${t("developer")}: Dayasagar Kumar`));
  root.append(note("https://t.me/dayasagar_support"));
  root.append(note("https://github.com/Daya180407/MCP-Hub-for-Acode"));
}
