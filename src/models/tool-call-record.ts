export type CallStatus = "running" | "success" | "error" | "cancelled" | "denied";

export interface ToolCallRecord {
  id: string;
  profileId: string;
  serverName: string;
  toolName: string;
  argsRedacted: any;
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  status: CallStatus;
  resultSummary: string;
  resultSize: number;
  isError: boolean;
  errorMessage: string | null;
  riskLevel: "low" | "medium" | "high";
  permission: "allow-once" | "always" | "deny" | "auto" | "n/a";
  via: "ui" | "chat";
}
