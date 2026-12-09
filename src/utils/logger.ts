const LOG_KEY = "mcp-hub:log";
const MAX = 200;

export type LogLevel = "error" | "warn" | "info" | "debug";

interface LogEntry {
  ts: number;
  level: LogLevel;
  msg: string;
}

const mem: LogEntry[] = [];

function redact(s: string): string {
  // best-effort redact of bearer tokens / long hex
  return s.replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer ***").replace(/[A-Fa-f0-9]{32,}/g, "***");
}

export const logger = {
  log(level: LogLevel, msg: string): void {
    const entry: LogEntry = { ts: Date.now(), level, msg: redact(msg) };
    mem.push(entry);
    if (mem.length > MAX) mem.shift();
    try {
      if (typeof log === "function") log(level, entry.msg);
    } catch {
      // ignore
    }
  },
  error(m: string) {
    this.log("error", m);
  },
  warn(m: string) {
    this.log("warn", m);
  },
  info(m: string) {
    this.log("info", m);
  },
  debug(m: string) {
    this.log("debug", m);
  },
  entries(): LogEntry[] {
    return mem.slice();
  },
  clear() {
    mem.length = 0;
  },
};
