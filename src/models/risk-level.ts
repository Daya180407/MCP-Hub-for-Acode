export type RiskLevel = "low" | "medium" | "high";

export function riskBadge(r: RiskLevel): string {
  if (r === "high") return "HIGH";
  if (r === "medium") return "MED";
  return "LOW";
}
