const hits = new Map<string, number[]>();

export interface RateResult {
  allowed: boolean;
  retryAfterMs: number;
  used: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  now = Date.now(),
  windowMs = 60000,
): RateResult {
  const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    hits.set(key, recent);
    return { allowed: false, retryAfterMs: Math.max(0, windowMs - (now - oldest)), used: recent.length };
  }
  recent.push(now);
  hits.set(key, recent);
  return { allowed: true, retryAfterMs: 0, used: recent.length };
}

export function resetRateLimits(): void {
  hits.clear();
}
