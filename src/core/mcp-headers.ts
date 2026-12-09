const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const SENTINEL = /^=\?base64\?.*\?=$/;

function base64Utf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function encodeHeaderValue(value: string): string {
  const plain = /^[\x20-\x7e]*$/.test(value) && value === value.trim() && !SENTINEL.test(value);
  if (plain) return value;
  return `=?base64?${base64Utf8(value)}?=`;
}

export interface HeaderBinding {
  path: string[];
  name: string;
  type: string;
}

export function findHeaderBindings(schema: any): { bindings: HeaderBinding[]; problems: string[] } {
  const bindings: HeaderBinding[] = [];
  const problems: string[] = [];

  function walk(node: any, path: string[], reachable: boolean): void {
    if (!node || typeof node !== "object") return;
    const annotation = node["x-mcp-header"];
    if (annotation !== undefined) {
      if (typeof annotation !== "string" || !TOKEN.test(annotation)) {
        problems.push(`bad header name at ${path.join(".") || "root"}`);
      } else if (!reachable) {
        problems.push(`header ${annotation} is not statically reachable`);
      } else {
        const type = Array.isArray(node.type) ? node.type.join("|") : node.type;
        if (type !== "string" && type !== "integer" && type !== "boolean") {
          problems.push(`header ${annotation} has unsupported type ${String(type)}`);
        } else {
          bindings.push({ path: path.slice(), name: annotation, type });
        }
      }
    }
    if (node.properties && typeof node.properties === "object") {
      for (const [key, child] of Object.entries(node.properties)) {
        walk(child, [...path, key], reachable);
      }
    }
    for (const key of ["items", "oneOf", "anyOf", "allOf", "not", "if", "then", "else"]) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach((c) => walk(c, path, false));
      else if (child) walk(child, path, false);
    }
    if (node.$defs && typeof node.$defs === "object") {
      for (const child of Object.values(node.$defs)) walk(child, path, false);
    }
  }

  walk(schema, [], true);
  const seen = new Set<string>();
  for (const b of bindings) {
    const key = b.name.toLowerCase();
    if (seen.has(key)) problems.push(`duplicate header ${b.name}`);
    seen.add(key);
  }
  return { bindings, problems };
}

export function toolHeaderProblems(tool: any): string[] {
  if (!tool?.inputSchema) return [];
  return findHeaderBindings(tool.inputSchema).problems;
}

export function extractMcpHeaders(schema: any, args: any): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!schema || !args || typeof args !== "object") return headers;
  const { bindings } = findHeaderBindings(schema);
  for (const b of bindings) {
    let value: any = args;
    for (const key of b.path) {
      if (value === null || typeof value !== "object") {
        value = undefined;
        break;
      }
      value = value[key];
    }
    if (value === undefined || value === null) continue;
    let text: string;
    if (typeof value === "string") text = value;
    else if (typeof value === "boolean") text = value ? "true" : "false";
    else if (typeof value === "number" && Number.isSafeInteger(value)) text = String(value);
    else continue;
    headers["Mcp-Param-" + b.name] = encodeHeaderValue(text);
  }
  return headers;
}

export function sanitizeTools(tools: any[], warn: (msg: string) => void): any[] {
  const out: any[] = [];
  for (const tool of tools) {
    const problems = toolHeaderProblems(tool);
    if (problems.length) {
      warn(`tool ${tool?.name} rejected: ${problems.join(", ")}`);
      continue;
    }
    out.push(tool);
  }
  return out;
}
