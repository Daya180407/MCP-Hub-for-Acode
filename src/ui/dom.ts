type Child = Node | string | null | undefined | false;

export interface ElProps {
  text?: string;
  title?: string;
  class?: string;
  style?: Record<string, string | number>;
  dataset?: Record<string, string>;
  attrs?: Record<string, string>;
  onclick?: (ev: MouseEvent) => void;
  oninput?: (ev: Event) => void;
  onchange?: (ev: Event) => void;
  value?: string;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
  checked?: boolean;
  rows?: number;
  html?: string;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElProps = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.text !== undefined) node.textContent = props.text;
  if (props.html !== undefined) node.innerHTML = props.html;
  if (props.class) node.className = props.class;
  if (props.title) node.title = props.title;
  if (props.style) {
    for (const [k, v] of Object.entries(props.style)) {
      (node.style as any)[k] = typeof v === "number" ? `${v}px` : v;
    }
  }
  if (props.dataset) {
    for (const [k, v] of Object.entries(props.dataset)) node.dataset[k] = v;
  }
  if (props.attrs) {
    for (const [k, v] of Object.entries(props.attrs)) node.setAttribute(k, v);
  }
  if (props.placeholder !== undefined && "placeholder" in node) (node as any).placeholder = props.placeholder;
  if (props.type !== undefined && "type" in node) (node as any).type = props.type;
  if (props.value !== undefined && "value" in node) (node as any).value = props.value;
  if (props.disabled !== undefined && "disabled" in node) (node as any).disabled = props.disabled;
  if (props.checked !== undefined && "checked" in node) (node as any).checked = props.checked;
  if (props.rows !== undefined && "rows" in node) (node as any).rows = props.rows;
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  if (props.onclick) node.addEventListener("click", props.onclick as EventListener);
  if (props.oninput) node.addEventListener("input", props.oninput);
  if (props.onchange) node.addEventListener("change", props.onchange);
  return node;
}

export function btn(label: string, onclick: () => void, opts: { primary?: boolean; small?: boolean; danger?: boolean } = {}): HTMLButtonElement {
  const b = el("button", { text: label, onclick });
  b.style.padding = opts.small ? "3px 8px" : "7px 12px";
  b.style.fontSize = opts.small ? "12px" : "13px";
  b.style.borderRadius = "6px";
  b.style.marginRight = "6px";
  b.style.marginTop = "4px";
  if (opts.primary) {
    b.style.background = "var(--button-background-color, #3b82f6)";
    b.style.color = "var(--button-text-color, #fff)";
    b.style.border = "none";
  } else {
    b.style.background = "transparent";
    b.style.color = "inherit";
    b.style.border = "1px solid var(--border-color, #555)";
  }
  if (opts.danger) b.style.color = "var(--error-color, #f55)";
  return b;
}

export function card(...children: Child[]): HTMLDivElement {
  const c = el("div", {
    style: {
      border: "1px solid var(--border-color, #444)",
      borderRadius: "8px",
      padding: "10px",
      marginBottom: "8px",
    },
  }, ...children);
  return c;
}

export function heading(text: string, size = 2): HTMLHeadingElement {
  return el(size === 1 ? "h1" : size === 2 ? "h2" : "h3", { text, style: { margin: "6px 0" } });
}

export function note(text: string): HTMLParagraphElement {
  return el("p", { text, style: { fontSize: "12px", opacity: "0.75", margin: "4px 0" } });
}

export function row(...children: Child[]): HTMLDivElement {
  return el("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center" } }, ...children);
}

export function field(label: string, input: HTMLElement, hint?: string): HTMLDivElement {
  const wrap = el("div", { style: { marginBottom: "10px" } });
  wrap.append(el("label", { text: label, style: { display: "block", fontSize: "12px", marginBottom: "2px" } }));
  wrap.append(input);
  if (hint) wrap.append(note(hint));
  return wrap;
}

export function input(value = "", placeholder = "", type = "text"): HTMLInputElement {
  const i = el("input", { value, placeholder, type });
  i.style.width = "100%";
  i.style.padding = "7px";
  i.style.borderRadius = "6px";
  i.style.border = "1px solid var(--border-color, #555)";
  i.style.background = "var(--input-background-color, transparent)";
  i.style.color = "inherit";
  i.style.boxSizing = "border-box";
  return i;
}

export function textarea(value = "", rows = 3, placeholder = ""): HTMLTextAreaElement {
  const a = el("textarea", { value, rows, placeholder });
  a.style.width = "100%";
  a.style.padding = "7px";
  a.style.borderRadius = "6px";
  a.style.border = "1px solid var(--border-color, #555)";
  a.style.background = "var(--input-background-color, transparent)";
  a.style.color = "inherit";
  a.style.boxSizing = "border-box";
  a.style.fontFamily = "inherit";
  return a;
}

export function checkbox(label: string, checked: boolean): { wrap: HTMLLabelElement; input: HTMLInputElement } {
  const i = el("input", { type: "checkbox", checked });
  const wrap = el("label", { style: { display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px", fontSize: "13px" } });
  wrap.append(i, document.createTextNode(label));
  return { wrap, input: i };
}

export function select(options: { value: string; label: string }[], value?: string): HTMLSelectElement {
  const s = el("select");
  s.style.width = "100%";
  s.style.padding = "7px";
  s.style.borderRadius = "6px";
  s.style.background = "var(--input-background-color, transparent)";
  s.style.color = "inherit";
  s.style.border = "1px solid var(--border-color, #555)";
  for (const o of options) {
    const opt = el("option", { text: o.label, value: o.value });
    s.append(opt);
  }
  if (value !== undefined) s.value = value;
  return s;
}

export function separator(): HTMLHRElement {
  return el("hr", { style: { border: "none", borderTop: "1px solid var(--border-color, #444)", margin: "12px 0" } });
}

export function badge(text: string, color: string): HTMLSpanElement {
  return el("span", {
    text,
    style: {
      fontSize: "10px",
      padding: "1px 6px",
      borderRadius: "8px",
      border: `1px solid ${color}`,
      color,
      marginLeft: "6px",
      whiteSpace: "nowrap",
    },
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }
  try {
    const area = el("textarea", { value: text, style: { position: "fixed", opacity: "0" } });
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
