import { validate } from "../utils/schema-validator";
import { el, note } from "./dom";
import { t } from "../i18n/strings";

export interface ToolFormHandle {
  element: HTMLElement;
  getArgs: () => any;
  validate: () => string[];
}

interface FieldHandle {
  key: string;
  required: boolean;
  el: HTMLElement;
  get: () => any;
}

function makeInput(key: string, sch: any, required: boolean): FieldHandle {
  const wrap = el("div", { style: { marginBottom: "10px" } });
  const label = el("label", {
    text: key + (required ? " *" : ""),
    style: { display: "block", fontSize: "12px", marginBottom: "2px", fontWeight: "bold" },
  });
  wrap.append(label);
  if (sch?.description) {
    wrap.append(note(String(sch.description)));
  }

  const type = Array.isArray(sch?.type) ? sch.type[0] : sch?.type;

  if (Array.isArray(sch?.enum) && sch.enum.length) {
    const sel = el("select", { style: { width: "100%", padding: "7px" } });
    if (!required) sel.append(el("option", { text: "", value: "" }));
    for (const v of sch.enum) sel.append(el("option", { text: String(v), value: String(v) }));
    wrap.append(sel);
    const get = () => {
      if (!sel.value) return undefined;
      const match = sch.enum.find((x: any) => String(x) === sel.value);
      return match !== undefined ? match : sel.value;
    };
    return { key, required, el: wrap, get };
  }

  if (type === "boolean") {
    const cb = el("input", { type: "checkbox" });
    wrap.append(cb);
    return { key, required, el: wrap, get: () => cb.checked };
  }

  if (type === "number" || type === "integer") {
    const inp = el("input", { type: "number", style: { width: "100%", padding: "7px" } });
    wrap.append(inp);
    return {
      key,
      required,
      el: wrap,
      get: () => (inp.value === "" ? undefined : Number(inp.value)),
    };
  }

  if (type === "array" || type === "object") {
    const area = el("textarea", {
      rows: 4,
      placeholder: type === "array" ? "JSON array" : "JSON object",
      style: { width: "100%", padding: "7px", fontFamily: "monospace" },
    });
    wrap.append(area);
    return {
      key,
      required,
      el: wrap,
      get: () => {
        const v = area.value.trim();
        if (!v) return required ? (type === "array" ? [] : {}) : undefined;
        try {
          return JSON.parse(v);
        } catch {
          return v;
        }
      },
    };
  }

  const long = sch?.maxLength && sch.maxLength > 120;
  const inp = long ? el("textarea", { rows: 3, style: { width: "100%", padding: "7px" } }) : el("input", { style: { width: "100%", padding: "7px" } });
  if (sch?.placeholder) (inp as any).placeholder = String(sch.placeholder);
  if (sch?.default !== undefined && typeof sch.default === "string") (inp as any).value = sch.default;
  wrap.append(inp);
  return {
    key,
    required,
    el: wrap,
    get: () => {
      const v = (inp as any).value as string;
      if (!v) return undefined;
      return v;
    },
  };
}

export function renderToolForm(tool: any): ToolFormHandle {
  const container = el("div");
  const schema = tool?.inputSchema || {};
  const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
  const required: string[] = Array.isArray(schema.required) ? schema.required : [];
  const handles: FieldHandle[] = [];

  if (tool?.description) {
    container.append(note(String(tool.description)));
  }

  const entries = Object.entries(props);
  if (!entries.length) {
    container.append(note("(" + t("args") + ": JSON)"));
    const area = el("textarea", { rows: 4, placeholder: "{}", style: { width: "100%", padding: "7px", fontFamily: "monospace" } });
    container.append(area);
    return {
      element: container,
      getArgs: () => {
        const v = area.value.trim();
        if (!v) return {};
        try {
          return JSON.parse(v);
        } catch {
          return { raw: v };
        }
      },
      validate: () => [],
    };
  }

  for (const [key, sch] of entries) {
    const h = makeInput(key, sch, required.includes(key));
    handles.push(h);
    container.append(h.el);
  }

  const getArgs = () => {
    const args: any = {};
    for (const h of handles) {
      const v = h.get();
      if (v !== undefined) args[h.key] = v;
    }
    return args;
  };

  return {
    element: container,
    getArgs,
    validate: () => validate(schema, getArgs()),
  };
}
