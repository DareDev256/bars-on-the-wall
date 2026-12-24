import { describe, expect, it } from "vitest";
import { MODEL, openStream, streamUrl, type SocketLike } from "../src/mic/assemblyai";
import { placeHeard, type Placed } from "../src/mic/place";

/** Plays back messages shaped like the ones in the streaming docs. */
function fake() {
  const sent: (string | ArrayBuffer)[] = [];
  const socket: SocketLike & { say: (m: unknown) => void } = {
    binaryType: "blob",
    readyState: 1,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (d) => {
      sent.push(d);
      if (typeof d === "string" && d.includes("Terminate")) {
        socket.say({ type: "Termination", audio_duration_seconds: 1 });
      }
    },
    close: () => {},
    say: (m) => socket.onmessage?.({ data: JSON.stringify(m) }),
  };
  return { socket, sent };
}

const word = (text: string, start: number) => ({ text, start, end: start + 200, confidence: 0.9, word_is_final: false });
const turn = (turn_order: number, words: unknown[], end_of_turn = false) => ({ type: "Turn", turn_order, words, end_of_turn });

describe("AssemblyAI adapter", () => {
  it("asks for the right model with the token and keyterms", () => {
    const url = new URL(streamUrl("temp", ["brick"]));
    expect(url.host).toBe("streaming.assemblyai.com");
    expect(url.searchParams.get("speech_model")).toBe(MODEL);
    expect(url.searchParams.get("token")).toBe("temp");
    expect(url.searchParams.get("keyterms_prompt")).toBe('["brick"]');
  });

  it("holds audio until Begin, replaces revised turns and terminates", async () => {
    const { socket, sent } = fake();
    let heard: string[] = [];
    const stream = openStream({ token: "t", socket: () => socket, onWords: (w) => (heard = w.map((x) => x.text)), onFail: () => {} });
    stream.send(new ArrayBuffer(1600));
    expect(sent).toHaveLength(0);
    socket.say({ type: "Begin", id: "x", configuration: { model: MODEL } });
    expect(sent).toHaveLength(1);
    socket.say(turn(0, [word("pace", 100)]));
    socket.say(turn(0, [word("paste", 100), word("brick", 500)], true));
    socket.say(turn(1, [word("rain", 2000)]));
    expect(heard).toEqual(["paste", "brick", "rain"]);
    await stream.finish();
    expect(sent.slice(-2)).toEqual(['{"type":"ForceEndpoint"}', '{"type":"Terminate"}']);
  });

  it("reports a failure once, with a code and no words", () => {
    const { socket } = fake();
    const fails: unknown[] = [];
    openStream({ token: "t", socket: () => socket, onWords: () => {}, onFail: (f) => fails.push(f) });
    socket.say({ type: "Error", error_code: 1008, error: "Unauthorized" });
    socket.onclose?.({ code: 1008, reason: "" });
    expect(fails).toEqual([{ stage: "server", code: 1008 }]);
  });

  it("puts heard words on the beat clock and drops the count-in", () => {
    const placed: Placed[] = placeHeard(
      [{ text: "yo", start: 100 }, { text: "paste", start: 2800 }, { text: "late", start: 30_000 }],
      -2700,
      10_909,
    );
    expect(placed).toEqual([{ i: 0, text: "paste", t: 100 }]);
  });
});
