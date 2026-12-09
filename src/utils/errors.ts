export class McpError extends Error {
  code?: number;
  data?: unknown;
  modern?: boolean;
  constructor(message: string, code?: number, data?: unknown, modern?: boolean) {
    super(message);
    this.name = "McpError";
    this.code = code;
    this.data = data;
    this.modern = modern;
  }
}

export function toMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function toUserMessage(err: unknown): string {
  const msg = toMessage(err);
  if (/abort/i.test(msg)) return "Request cancelled or timed out";
  return msg;
}
