let counter = 0;

export function nextId(): number {
  return ++counter;
}

export function makeRequest(method: string, params?: any, id?: number): any {
  const req: any = { jsonrpc: "2.0", method };
  if (id !== undefined) req.id = id;
  else req.id = nextId();
  if (params !== undefined) req.params = params;
  return req;
}

export function makeNotification(method: string, params?: any): any {
  const n: any = { jsonrpc: "2.0", method };
  if (params !== undefined) n.params = params;
  return n;
}

export function isResponse(msg: any): boolean {
  return msg && msg.jsonrpc === "2.0" && (msg.result !== undefined || msg.error !== undefined) && msg.id !== undefined;
}

export function isError(msg: any): boolean {
  return !!msg && msg.error !== undefined;
}
