import { el } from "./dom";
import { showToast } from "./dialogs";
import { t } from "../i18n/strings";

export type TextBox = HTMLInputElement | HTMLTextAreaElement;

function fire(node: HTMLElement): void {
  try {
    node.dispatchEvent(new Event("input", { bubbles: true }));
  } catch {
    // ignore
  }
}

function fireChange(node: HTMLElement): void {
  try {
    node.dispatchEvent(new Event("change", { bubbles: true }));
  } catch {
    // ignore
  }
}

export function currentFilePath(): string {
  try {
    const em = (window as any).editorManager;
    const file = em?.activeFile || em?.editor?.file;
    const uri = file?.uri || file?.filename || "";
    return typeof uri === "string" ? uri : "";
  } catch {
    return "";
  }
}

export async function readClipboard(): Promise<string | null> {
  try {
    if (navigator.clipboard?.readText) {
      const value = await navigator.clipboard.readText();
      return value == null ? "" : String(value);
    }
  } catch {
    // blocked
  }
  return null;
}

export async function pasteInto(box: TextBox): Promise<boolean> {
  const value = await readClipboard();
  if (value === null) {
    showToast(t("pasteFailed"), 3500);
    return false;
  }
  if (!value) {
    showToast(t("pasteEmpty"), 2000);
    return false;
  }
  box.value = value;
  fire(box);
  showToast(t("pasted"), 1200);
  return true;
}

// Keep the on-screen keyboard closed until the user asks for it.
export function quiet(box: TextBox): void {
  box.setAttribute("inputmode", "none");
  box.setAttribute("autocapitalize", "off");
  box.setAttribute("autocorrect", "off");
  box.setAttribute("spellcheck", "false");
  box.style.minHeight = "42px";
  box.style.fontSize = "15px";
}

export function miniBtn(label: string, onclick: () => void, title?: string): HTMLButtonElement {
  const b = el("button", { text: label, onclick });
  b.type = "button";
  if (title) b.title = title;
  b.style.minHeight = "38px";
  b.style.padding = "0 12px";
  b.style.fontSize = "12px";
  b.style.borderRadius = "19px";
  b.style.marginRight = "6px";
  b.style.marginTop = "6px";
  b.style.border = "1px solid var(--border-color, #555)";
  b.style.background = "transparent";
  b.style.color = "inherit";
  return b;
}

export function chip(label: string, onclick: () => void, title?: string): HTMLButtonElement {
  const b = miniBtn(label, onclick, title);
  b.setAttribute("data-chip", "1");
  b.style.background = "rgba(59,130,246,0.12)";
  b.style.borderColor = "rgba(59,130,246,0.55)";
  return b;
}

export function withTools(box: TextBox, ...tools: HTMLElement[]): HTMLElement {
  const wrap = el("div");
  wrap.append(box);
  const bar = el("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center" } });
  for (const tool of tools) bar.append(tool);
  wrap.append(bar);
  return wrap;
}

export interface TextToolsOpts {
  presets?: string[];
  files?: boolean;
  templates?: string[];
  quietBox?: boolean;
}

export function textTools(box: TextBox, opts: TextToolsOpts = {}): HTMLElement {
  if (opts.quietBox !== false) quiet(box);
  const bar = el("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center" } });
  bar.append(
    miniBtn("⌨ " + t("type"), () => {
      box.removeAttribute("inputmode");
      box.focus();
    }, t("typeHint")),
    miniBtn(t("paste"), () => void pasteInto(box)),
    miniBtn(t("clear"), () => {
      box.value = "";
      fire(box);
    }),
  );
  if (opts.files) {
    bar.append(
      miniBtn("📄 " + t("currentFile"), () => {
        const path = currentFilePath();
        if (!path) {
          showToast(t("noOpenFile"), 2500);
          return;
        }
        box.value = path;
        fire(box);
      }),
    );
  }
  for (const value of opts.templates || []) {
    bar.append(
      chip(value, () => {
        box.value = value;
        fire(box);
      }),
    );
  }
  for (const value of opts.presets || []) {
    bar.append(
      chip(value.length > 22 ? value.slice(0, 20) + "…" : value, () => {
        box.value = value;
        fire(box);
      }, value),
    );
  }
  return bar;
}

export function numberStepper(
  box: HTMLInputElement,
  opts: { step?: number; min?: number; max?: number } = {},
): HTMLElement {
  const step = opts.step ?? 1;
  const bar = el("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center" } });
  const apply = (delta: number) => {
    const raw = Number(box.value);
    const base = Number.isFinite(raw) ? raw : 0;
    let next = base + delta;
    if (typeof opts.min === "number") next = Math.max(opts.min, next);
    if (typeof opts.max === "number") next = Math.min(opts.max, next);
    box.value = String(Math.round(next * 1000) / 1000);
    fire(box);
  };
  bar.append(
    miniBtn("−", () => apply(-step), t("decrease")),
    miniBtn("+", () => apply(step), t("increase")),
  );
  quiet(box);
  return bar;
}

export function numberField(
  box: HTMLInputElement,
  opts: { step?: number; min?: number; max?: number } = {},
): HTMLElement {
  const wrap = el("div");
  wrap.append(box, numberStepper(box, opts));
  return wrap;
}

export function bigToggle(box: HTMLInputElement): HTMLElement {
  box.style.display = "none";
  const b = el("button");
  b.type = "button";
  b.style.minHeight = "44px";
  b.style.minWidth = "112px";
  b.style.borderRadius = "22px";
  b.style.border = "1px solid var(--border-color, #555)";
  b.style.background = "transparent";
  b.style.color = "inherit";
  b.style.fontWeight = "bold";
  b.style.fontSize = "14px";
  const paint = () => {
    b.textContent = box.checked ? "✓ " + t("on") : "✕ " + t("off");
    b.style.background = box.checked ? "rgba(34,197,94,0.2)" : "transparent";
    b.style.borderColor = box.checked ? "#22c55e" : "var(--border-color, #555)";
  };
  b.addEventListener("click", () => {
    box.checked = !box.checked;
    fire(box);
    fireChange(box);
    paint();
  });
  paint();
  return b;
}

export function bigControl(node: HTMLElement): HTMLElement {
  node.style.minHeight = "44px";
  node.style.fontSize = "15px";
  node.style.width = "100%";
  node.style.boxSizing = "border-box";
  return node;
}
