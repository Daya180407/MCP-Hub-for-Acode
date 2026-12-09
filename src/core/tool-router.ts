import type { ToolDef } from "../models/tool-def";

const STOP = new Set([
  "the", "a", "an", "and", "or", "to", "for", "of", "in", "on", "is", "are", "my", "me",
  "please", "can", "you", "with", "from", "this", "that", "it", "i", "we",
]);

export function tokens(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

export function scoreTool(tool: ToolDef, query: string): number {
  const words = tokens(query);
  if (words.length === 0) return 0;
  const name = (tool.name || "").toLowerCase();
  const desc = (tool.description || "").toLowerCase();
  const title = (tool.title || "").toLowerCase();
  let score = 0;
  for (const w of words) {
    if (name === w) score += 8;
    else if (name.includes(w)) score += 4;
    if (title.includes(w)) score += 2;
    if (desc.includes(w)) score += 1;
  }
  return score;
}

export interface Candidate {
  profileId: string;
  serverName: string;
  tool: ToolDef;
}

export function routeTools(candidates: Candidate[], query: string, limit = 20): Candidate[] {
  const scored = candidates.map((c) => ({ c, s: scoreTool(c.tool, query) }));
  const hits = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const chosen = (hits.length ? hits : scored).slice(0, Math.max(1, limit));
  return chosen.map((x) => x.c);
}
