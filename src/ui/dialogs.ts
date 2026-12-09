import { t } from "../i18n/strings";
import type { ConfirmInfo, PermissionDecision } from "../core/tool-runner";

function hasAcode(): boolean {
  return typeof acode !== "undefined" && !!acode;
}

export function showToast(msg: string, ms = 2000): void {
  try {
    if (typeof toast === "function") {
      toast(msg, ms);
      return;
    }
  } catch {
    // fall through
  }
  try {
    (window as any).toast?.(msg, ms);
  } catch {
    // ignore
  }
}

export async function confirmDialog(title: string, message: string): Promise<boolean> {
  try {
    if (hasAcode() && acode.confirm) return await acode.confirm(title, message);
  } catch {
    // ignore
  }
  try {
    return window.confirm(message);
  } catch {
    return false;
  }
}

export async function promptDialog(
  message: string,
  defaultValue = "",
  type: "text" | "textarea" | "number" | "url" = "text",
): Promise<string | null> {
  try {
    if (hasAcode() && acode.prompt) {
      const value = await acode.prompt(message, defaultValue, type as any, {});
      return value == null ? null : String(value);
    }
  } catch {
    // ignore
  }
  try {
    return window.prompt(message, defaultValue);
  } catch {
    return null;
  }
}

export async function selectDialog(title: string, items: string[]): Promise<string | null> {
  if (!items.length) return null;
  try {
    if (hasAcode() && acode.select) {
      const value = await acode.select(title, items);
      return value == null ? null : String(value);
    }
  } catch {
    // ignore
  }
  try {
    return window.prompt(title, items[0]);
  } catch {
    return null;
  }
}

export async function choosePermission(info: ConfirmInfo): Promise<PermissionDecision> {
  const label = `${info.toolName} — ${info.serverName}\n${t("risk")}: ${t(info.risk)}\n${info.argsPreview}`;
  const items = [t("allowOnce"), t("alwaysAllow"), t("deny")];
  let choice: string | null = null;
  try {
    if (hasAcode() && acode.select) {
      choice = await acode.select(label, items);
    } else {
      choice = window.prompt(label, items[0]);
    }
  } catch {
    choice = null;
  }
  if (choice === t("alwaysAllow")) return "always";
  if (choice === t("allowOnce")) return "once";
  return "deny";
}

export async function askText(title: string, defaultValue = "", multiline = false): Promise<string | null> {
  return promptDialog(title, defaultValue, multiline ? "textarea" : "text");
}
