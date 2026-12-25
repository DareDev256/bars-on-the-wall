/**
 * Runs the rapper's own turn: starts the clock, plays the beat, gets words from
 * the mic, taps or typed bars, and sends them up as they land.
 */
import { useMutation, useAction } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { BEATS, turnMs, type BeatId } from "../../shared/beats";
import { autoPlace } from "../../shared/verse";
import { playBeat, type Transport } from "../audio/beat";
import { errorText, secret } from "../id";
import { openStream } from "../mic/assemblyai";
import { openMic, type Mic } from "../mic/capture";
import { placeHeard, type Placed } from "../mic/place";
import { report } from "../monitoring";

export type Plan =
  | { mode: "mic"; keep: boolean }
  | { mode: "tap"; bars: string[][] }
  | { mode: "auto"; bars: string[][] };

export interface Live {
  turnId: Id<"turns"> | null;
  mode: Plan["mode"];
  words: Placed[];
  tapped: number;
  toTap: string[];
  /** The typed lines, when there are any. */
  script: string[][] | null;
  transport: Transport;
}

export function useDriver(code: string) {
  const startTurn = useMutation(api.turns.start);
  const putWords = useMutation(api.turns.putWords);
  const finishTurn = useMutation(api.turns.finish);
  const mintToken = useAction(api.tokens.mint);
  const uploadUrl = useMutation(api.recordings.uploadUrl);
  const attach = useMutation(api.recordings.attach);

  const [live, setLive] = useState<Live | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [micBlocked, setMicBlocked] = useState(false);
  const [take, setTake] = useState<{ turnId: Id<"turns">; blob: Blob } | null>(null);
  const run = useRef<{ stop: (abandon?: boolean) => Promise<void>; tap: () => void; level: () => number } | null>(null);
  const starting = useRef(false);

  /** True once the page is left, even if a turn is still being set up. */
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      void run.current?.stop(true);
    };
  }, []);

  const start = useCallback(
    async (beatId: BeatId, plan: Plan) => {
      if (starting.current || run.current) return;
      starting.current = true;
      setProblem(null);
      setTake(null);
      const beat = BEATS[beatId];
      let mic: Mic | null = null;
      try {
        if (plan.mode === "mic") {
          try {
            mic = await openMic();
          } catch (e) {
            const name = e instanceof Error ? e.name : "unknown";
            report("mic refused or unavailable", { name });
            setMicBlocked(true);
            setProblem("No mic for us. Type your four bars instead, they land the same way.");
            return;
          }
        }
        if (gone.current) {
          await mic?.stop();
          return;
        }
        const s = secret();
        const script = plan.mode === "mic" ? undefined : plan.bars;
        const res = await startTurn({ code, secret: s, mode: plan.mode, beatId, script });
        if (gone.current) {
          await mic?.stop();
          await finishTurn({ turnId: res.turnId, secret: s }).catch(() => {});
          return;
        }
        const transport = playBeat(beat, res.serverNow - res.startsAt);
        const turnId = res.turnId;
        const length = turnMs(beat);

        let words: Placed[] = [];
        let sent = "";
        let inFlight: Promise<unknown> = Promise.resolve();
        let done = false;
        let stream: ReturnType<typeof openStream> | null = null;
        let offset = 0;
        const flat = plan.mode === "tap" ? plan.bars.flat() : [];
        const scheduled = plan.mode === "auto" ? autoPlace(beat, plan.bars) : [];
        const state: Live = { turnId, mode: plan.mode, words, tapped: 0, toTap: flat, script: script ?? null, transport };

        const publish = () => setLive({ ...state, words });
        const flush = () => {
          const key = words.map((w) => `${w.text}@${w.t}/${w.bar}`).join("|");
          if (key === sent) return;
          sent = key;
          const payload = words.slice(0, 100).map(({ i, text, t, bar }) => ({ i, text, t, bar }));
          inFlight = putWords({ turnId, secret: s, words: payload, total: payload.length }).catch((e: unknown) => {
            if (!done) setProblem(errorText(e));
          });
        };

        const stop = async (abandon = false) => {
          if (done) return;
          done = true;
          clearInterval(timer);
          if (abandon) {
            stream?.abort();
            transport.stop();
            await mic?.stop();
          } else {
            await stream?.finish();
            const blob = (await mic?.stop()) ?? null;
            if (blob && plan.mode === "mic" && plan.keep) setTake({ turnId, blob });
            if (plan.mode === "mic" && !words.length && stream) {
              setProblem("The mic did not catch any words. Get closer, or type your bars.");
            }
            flush();
            await inFlight;
            await finishTurn({ turnId, secret: s }).catch(() => {});
            setTimeout(() => transport.stop(), 400);
          }
          run.current = null;
          setLive(null);
        };

        const timer = setInterval(() => {
          const t = transport.now();
          if (plan.mode === "auto") {
            const due = scheduled.filter((w) => w.t <= t);
            if (due.length !== words.length) {
              words = due;
              publish();
              flush();
            }
          } else if (plan.mode === "mic") {
            flush();
          }
          // The mic gets a beat of silence for the last word to come through.
          if (t > length + (plan.mode === "mic" ? 700 : 300)) void stop();
        }, plan.mode === "mic" ? 200 : 40);

        run.current = {
          stop,
          level: () => mic?.level() ?? 0,
          tap: () => {
            if (plan.mode !== "tap" || done || state.tapped >= flat.length) return;
            const t = transport.now();
            if (t < -200) return;
            words = [...words, { i: state.tapped, text: flat[state.tapped]!, t: Math.round(t), bar: 0 }];
            state.tapped++;
            publish();
            flush();
          },
        };
        publish();

        if (mic && plan.mode === "mic") {
          if (plan.keep) mic.record();
          const minted = await mintToken({ turnId, secret: s });
          if (!minted.ok) {
            report("token mint failed", { reason: minted.reason });
            setProblem(
              minted.reason === "no-key"
                ? "Live transcription is not switched on for this wall yet. Type your four bars instead."
                : "The transcriber did not answer. Type your four bars instead.",
            );
            await stop();
            return;
          }
          if (done) return;
          stream = openStream({
            token: minted.token,
            keyterms: minted.keyterms,
            onWords: (heard) => {
              words = placeHeard(heard, offset, beat);
              publish();
            },
            onFail: (info) => {
              report("socket transcription failed", { stage: info.stage, code: info.code });
              setProblem("The transcriber dropped out. Whatever landed is on the wall.");
            },
          });
          const began = mic.listen((chunk) => stream?.send(chunk));
          // Word times count from the first audio sent; shift them to bar one.
          offset = (began - transport.zero) * 1000 - 60;
        }
      } catch (e) {
        report("turn start failed", { mode: plan.mode });
        setProblem(errorText(e));
        await mic?.stop();
        await run.current?.stop(true);
      } finally {
        starting.current = false;
      }
    },
    [code, startTurn, putWords, finishTurn, mintToken],
  );

  const keepTake = useCallback(async () => {
    if (!take) return;
    try {
      const s = secret();
      const url = await uploadUrl({ turnId: take.turnId, secret: s });
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": take.blob.type }, body: take.blob });
      if (!res.ok) throw new Error("upload");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await attach({ turnId: take.turnId, secret: s, storageId });
      setTake(null);
    } catch (e) {
      report("upload voice take failed");
      setProblem(errorText(e));
    }
  }, [take, uploadUrl, attach]);

  return {
    live,
    problem,
    micBlocked,
    take,
    keepTake,
    start,
    stop: () => void run.current?.stop(),
    tap: () => run.current?.tap(),
    level: () => run.current?.level() ?? 0,
  };
}
