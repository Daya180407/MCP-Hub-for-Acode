export interface ServerProfile {
  id: string;
  name: string;
  url: string;
  transportHint: "auto" | "modern" | "legacy" | "sse";
  authType: "none" | "bearer" | "custom";
  secretKeys: string[];
  headers: Record<string, string>;
  timeoutSec: number;
  enabled: boolean;
  createdAt: number;
  lastConnectedAt: number | null;
  lastError: string | null;
  cachedTools: any[];
  cachedProtocolVersion: string | null;
  tags: string[];
  permissionOverrides: Record<string, "allow" | "deny">;
}

export interface ToolDefLike {
  name: string;
  description?: string;
  inputSchema?: any;
  outputSchema?: any;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
    title?: string;
  };
  title?: string;
}
