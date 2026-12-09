export function isAllowedUrl(url: string): { ok: boolean; reason?: string } {
  try {
    const u = new URL(url);
    if (u.protocol === "file:" || u.protocol === "javascript:" || u.protocol === "data:") {
      return { ok: false, reason: "Blocked scheme" };
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return { ok: false, reason: "Only http(s) URLs allowed" };
    }
    if (u.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) {
      return { ok: false, reason: "http only allowed for localhost" };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Invalid URL" };
  }
}
