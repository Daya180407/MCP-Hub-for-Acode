import { state } from "./state";

const KEY = "mcp-hub-cache.json";

function file() {
  return state.cacheFile;
}

export async function readCache<T>(defaultValue: T): Promise<T> {
  const f = file();
  if (!f) return defaultValue;
  try {
    if (!(await f.exists())) return defaultValue;
    const raw = await f.readFile("utf-8");
    if (typeof raw === "string") {
      const text = raw.trim();
      if (!text) return defaultValue;
      return JSON.parse(text) as T;
    }
    return (raw as T) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

export async function writeCache(data: unknown): Promise<void> {
  const f = file();
  if (!f) return;
  try {
    await f.writeFile(JSON.stringify(data));
  } catch {
    // ignore
  }
}
