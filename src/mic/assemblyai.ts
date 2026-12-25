/**
 * AssemblyAI streaming (v3) from the browser with a temporary token.
 * https://www.assemblyai.com/docs/streaming/message-sequence
 */
export const MODEL = "assemblyai-stt-3-7-realtime";
export const SAMPLE_RATE = 16000;

export interface Heard {
  text: string;
  /** Milliseconds from the start of the audio sent. */
  start: number;
  end?: number;
}

export interface SocketLike {
  binaryType: BinaryType;
  readyState: number;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number; reason: string }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  send: (data: string | ArrayBuffer) => void;
  close: () => void;
}

export interface StreamOptions {
  token: string;
  keyterms?: string[];
  onWords: (words: Heard[]) => void;
  /** A failure worth telling the rapper about. Never carries any words. */
  onFail: (info: { stage: "socket" | "server" | "model"; code: number }) => void;
  socket?: (url: string) => SocketLike;
}

export function streamUrl(token: string, keyterms: string[] = []) {
  const q = new URLSearchParams({
    speech_model: MODEL,
    sample_rate: String(SAMPLE_RATE),
    encoding: "pcm_s16le",
    token,
  });
  const terms = keyterms.filter((k) => k.length <= 50).slice(0, 100);
  if (terms.length) q.set("keyterms_prompt", JSON.stringify(terms));
  return `wss://streaming.assemblyai.com/v3/ws?${q}`;
}

interface Message {
  type?: string;
  turn_order?: number;
  words?: { text?: unknown; start?: unknown; end?: unknown }[];
  configuration?: { model?: string };
  error_code?: number;
}

export function openStream(opts: StreamOptions) {
  const make = opts.socket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const ws = make(streamUrl(opts.token, opts.keyterms));
  ws.binaryType = "arraybuffer";
  // Every Turn message replaces the whole of that turn, so keep them by order.
  const turns = new Map<number, Heard[]>();
  const queued: ArrayBuffer[] = [];
  let begun = false;
  let done = false;
  let failed = false;
  let finished: () => void = () => {};
  const closed = new Promise<void>((resolve) => (finished = resolve));

  const fail = (stage: "socket" | "server" | "model", code: number) => {
    if (failed || done) return;
    failed = true;
    opts.onFail({ stage, code });
  };

  ws.onmessage = (e) => {
    let m: Message;
    try {
      m = JSON.parse(String(e.data)) as Message;
    } catch {
      return;
    }
    if (m.type === "Begin") {
      // Unknown query parameters are ignored, so check what was applied.
      if (m.configuration?.model && m.configuration.model !== MODEL) fail("model", 0);
      begun = true;
      for (const chunk of queued.splice(0)) ws.send(chunk);
    } else if (m.type === "Turn" && typeof m.turn_order === "number") {
      turns.set(
        m.turn_order,
        (m.words ?? []).flatMap((w) =>
          typeof w.text === "string" && typeof w.start === "number" 
            ? [{ text: w.text, start: w.start, ...(typeof w.end === "number" ? { end: w.end } : {}) }]
            : [],
        ),
      );
      opts.onWords([...turns.keys()].sort((a, b) => a - b).flatMap((k) => turns.get(k)!));
    } else if (m.type === "Termination") {
      done = true;
      finished();
    } else if (m.type === "Error") {
      fail("server", m.error_code ?? 0);
    }
  };
  ws.onerror = () => fail("socket", 0);
  ws.onclose = (e) => {
    if (e.code !== 1000) fail("socket", e.code);
    done = true;
    finished();
  };

  return {
    send(chunk: ArrayBuffer) {
      if (done) return;
      if (begun && ws.readyState === 1) ws.send(chunk);
      else if (queued.length < 100) queued.push(chunk);
    },
    /** Flush the last words, then end the session so it stops being billed. */
    async finish(waitMs = 2500) {
      if (!done && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: "ForceEndpoint" }));
        ws.send(JSON.stringify({ type: "Terminate" }));
        await Promise.race([closed, new Promise((r) => setTimeout(r, waitMs))]);
      }
      done = true;
      ws.close();
    },
    abort() {
      done = true;
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: "Terminate" }));
      ws.close();
    },
  };
}
