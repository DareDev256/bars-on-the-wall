import { describe, expect, it } from "vitest";
import { MODEL, openStream, streamUrl, type SocketLike } from "../src/mic/assemblyai";
import { placeHeard, type Placed } from "../src/mic/place";
import { BEATS, splitBars } from "../shared/beats";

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

  it("says so when the service never answers", async () => {
    const { socket } = fake();
    const fails: unknown[] = [];
    openStream({ token: "t", connectMs: 5, socket: () => socket, onWords: () => {}, onFail: (f) => fails.push(f) });
    await new Promise((r) => setTimeout(r, 30));
    expect(fails).toEqual([{ stage: "connect", code: 0 }]);
  });

  it("counts a clean close or an early end as a failure while the verse is running", () => {
    for (const cut of ["close", "end"] as const) {
      const { socket } = fake();
      const fails: { stage: string }[] = [];
      openStream({ token: "t", socket: () => socket, onWords: () => {}, onFail: (f) => fails.push(f) });
      socket.say({ type: "Begin", id: "x", configuration: { model: MODEL } });
      if (cut === "close") socket.onclose?.({ code: 1000, reason: "" });
      else socket.say({ type: "Termination", session_duration_seconds: 60 });
      expect(fails, cut).toHaveLength(1);
    }
  });

  it("does not cry failure over a rough close after we asked for the end", async () => {
    const { socket } = fake();
    socket.send = () => socket.onclose?.({ code: 1006, reason: "" });
    const fails: unknown[] = [];
    const stream = openStream({ token: "t", socket: () => socket, onWords: () => {}, onFail: (f) => fails.push(f) });
    socket.say({ type: "Begin", id: "x", configuration: { model: MODEL } });
    await stream.finish();
    expect(fails).toEqual([]);
  });

  it("reports another model and still reports a later drop", () => {
    const { socket } = fake();
    const fails: { stage: string }[] = [];
    openStream({ token: "t", socket: () => socket, onWords: () => {}, onFail: (f) => fails.push(f) });
    socket.say({ type: "Begin", id: "x", configuration: { model: "something-else" } });
    socket.onclose?.({ code: 1006, reason: "" });
    expect(fails.map((f) => f.stage)).toEqual(["model", "socket"]);
  });

  it("puts heard words on the beat clock and drops the count-in", () => {
    const placed: Placed[] = placeHeard(
      [{ text: "yo", start: 100 }, { text: "paste", start: 2800 }, { text: "late", start: 30_000 }],
      -2700,
      BEATS.subway,
    );
    expect(placed).toEqual([{ i: 0, text: "paste", t: 100, bar: 0 }]);
  });

  it("keeps a pickup into bar one and prints words without prose punctuation", () => {
    const heard = [{ text: "Cold", start: 2000 }, { text: "rain.", start: 2900 }, { text: "don't,", start: 3300 }, { text: "-", start: 3400 }];
    expect(placeHeard(heard, -2700, BEATS.subway).map((w) => [w.text, w.t])).toEqual([["Cold", -700], ["rain", 200], ["don't", 600]]);
  });

  it("breaks bars at the pause near the downbeat, not exactly on it", () => {
    // Four words a bar at 88 BPM, every line coming in 500 ms early.
    const early = [0, 1, 2, 3].flatMap((bar) => [0, 450, 900, 1350].map((t) => ({ t: bar * 2727 + t - 500 })));
    expect(splitBars(BEATS.subway, early)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
    expect(splitBars(BEATS.subway, [])).toEqual([]);
    expect(splitBars(BEATS.subway, [{ t: 100 }])).toEqual([0]);
    expect(splitBars(BEATS.subway, [{ t: 100 }, { t: 9000 }])).toEqual([0, 3]);
  });

  it("leaves a silent bar empty", () => {
    expect(splitBars(BEATS.subway, [{ t: 2600 }, { t: 2900 }])).toEqual([1, 1]);
    expect(splitBars(BEATS.subway, [{ t: 0 }, { t: 400 }, { t: 5500 }, { t: 5900 }])).toEqual([0, 0, 2, 2]);
  });

  it("prefers the end of a phrase over a long word", () => {
    // "rain." is held right up to the next line; "drip" is followed by a wider start gap.
    const heard = [
      { text: "the", start: 1500, end: 1600 }, { text: "rain.", start: 1700, end: 2300 },
      { text: "Let", start: 2400, end: 2500 }, { text: "it", start: 2550, end: 2650 },
      { text: "drip,", start: 2700, end: 3300 }, { text: "let", start: 3420, end: 3500 },
    ];
    expect(placeHeard(heard, 0, BEATS.subway).map((w) => w.bar)).toEqual([0, 0, 1, 1, 1, 1]);
  });
});
