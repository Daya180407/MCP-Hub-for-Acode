export interface SseEvent {
  event: string;
  data: string;
  id?: string;
}

export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let current: { event: string; data: string[]; id?: string } = { event: "message", data: [] };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (line === "") {
          // dispatch
          if (current.data.length > 0) {
            yield { event: current.event, data: current.data.join("\n"), id: current.id };
          }
          current = { event: "message", data: [] };
          continue;
        }
        if (line.startsWith(":")) continue; // comment
        const idx = line.indexOf(":");
        if (idx === -1) continue;
        const field = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).replace(/^ /, "");
        if (field === "event") current.event = val || "message";
        else if (field === "data") current.data.push(val);
        else if (field === "id") current.id = val;
      }
    }
    if (current.data.length > 0) {
      yield { event: current.event, data: current.data.join("\n"), id: current.id };
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
