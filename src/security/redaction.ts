export function redactArgs(args: any): any {
  try {
    return JSON.parse(
      JSON.stringify(args, (k, v) => {
        if (typeof v === "string" && /token|secret|password|api[_-]?key|authorization/i.test(k)) {
          return v.length <= 4 ? "***" : "***" + v.slice(-4);
        }
        return v;
      }),
    );
  } catch {
    return args;
  }
}

export function maskToken(t: string): string {
  if (!t) return "";
  if (t.length <= 4) return "****";
  return "****" + t.slice(-4);
}
