import { getData, saveHistory } from "./profile-store";
import { settings } from "./settings-store";
import type { ToolCallRecord } from "../models/tool-call-record";

export function listHistory(): ToolCallRecord[] {
  return (getData().history || []) as ToolCallRecord[];
}

export async function appendHistory(rec: any): Promise<void> {
  const h = listHistory();
  h.push(rec);
  const limit = settings().historyLimit;
  await saveHistory(h.slice(-limit));
}

export async function clearHistory(): Promise<void> {
  await saveHistory([]);
}

export function historyForProfile(profileId: string): ToolCallRecord[] {
  return listHistory().filter((r) => r.profileId === profileId);
}
