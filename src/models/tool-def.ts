export interface ToolDef {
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
