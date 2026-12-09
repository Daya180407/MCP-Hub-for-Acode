import { getData, saveSettings } from "./profile-store";
import { setLanguage, type Language } from "../i18n/strings";

export interface Settings {
  language: Language;
  safeMode: boolean;
  confirmLowRisk: boolean;
  rateLimit: number;
  timeoutSec: number;
  maxResultKB: number;
  displayCapKB: number;
  historyLimit: number;
  chatBaseUrl: string;
  chatModel: string;
  maxToolRounds: number;
  chatSystemPrompt: string;
}

export const DEFAULT_SETTINGS: Settings = {
  language: "en",
  safeMode: true,
  confirmLowRisk: false,
  rateLimit: 30,
  timeoutSec: 30,
  maxResultKB: 1024,
  displayCapKB: 50,
  historyLimit: 100,
  chatBaseUrl: "https://api.openai.com/v1",
  chatModel: "",
  maxToolRounds: 4,
  chatSystemPrompt: "You are a helpful assistant inside Acode. Use the MCP tools when they help.",
};

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function settings(): Settings {
  const raw = (getData().settings || {}) as Partial<Settings>;
  const s: Settings = { ...DEFAULT_SETTINGS, ...raw };
  s.rateLimit = clamp(Number(s.rateLimit), 1, 600);
  s.timeoutSec = clamp(Number(s.timeoutSec), 5, 120);
  s.maxResultKB = clamp(Number(s.maxResultKB), 16, 8192);
  s.displayCapKB = clamp(Number(s.displayCapKB), 4, 512);
  s.historyLimit = clamp(Number(s.historyLimit), 10, 500);
  s.maxToolRounds = clamp(Number(s.maxToolRounds), 1, 8);
  if (s.language !== "hi") s.language = "en";
  return s;
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  await saveSettings({ ...settings(), ...patch });
  const s = settings();
  setLanguage(s.language);
  return s;
}

export function applyLanguage(): void {
  setLanguage(settings().language);
}
