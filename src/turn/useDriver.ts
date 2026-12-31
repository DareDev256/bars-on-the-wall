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
import { linesFrom, troubleText, within, type Trouble } from "./trouble";

/** How long the page waits for the server before it hands the words back. */
const GIVE_UP_MS = 4000;
/** How long the mic pass may take. Later than this and most of the verse is lost. */
const PASS_MS = 6000;
/** An unanswered mic prompt is easy to miss, so point at it after this long. */
const NUDGE_MS = 4000;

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
  /** The verse is over and the last words are on their way up. */
  ending: boolean;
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
  /** Lines handed back after a turn that could not finish, for the typing box. */
  const [draft, setDraft] = useState<{ text: string } | null>(null);
  const [take, setTake] = useState<{ turnId: Id<"turns">; blob: Blob } | null>(null);
  const run = useRef<{ stop: (abandon?: boolean) => Promise<void>; tap: () => void; level: () => number } | null>(null);
  const starting = useRef(false);
  /** The browser is still asking about the mic. */
  const asking = useRef(false);
  const attempt = useRef(0);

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
    /** True once the turn is running, so the page knows the typed lines are used. */
    async (beatId: BeatId, plan: Plan): Promise<boolean> => {
      // A mic prompt nobody has answered must not stand in the way of a typed turn.
      if (run.current || (starting.current && !(asking.current && plan.mode !== "mic"))) return false;
      const mine = ++attempt.current;
      const current = () => attempt.current === mine;
      starting.current = true;
      asking.current = false;
      setProblem(null);
      setTake(null);
      setDraft(null);
      const beat = BEATS[beatId];
      let mic: Mic | null = null;
      let opened: Id<"turns"> | null = null;
      try {
        if (plan.mode === "mic") {
          asking.current = true;
          const nudge = setTimeout(() => {
            if (current()) setProblem("Your browser is asking about the mic. Allow it there, or type your bars.");
          }, NUDGE_MS);
          try {
            mic = await openMic();
          } catch (e) {
            if (!current()) return false;
            const name = e instanceof Error ? e.name : "unknown";
            report("mic refused or unavailable", { name });
            setMicBlocked(true);
            setProblem("No mic for us. Type your four bars instead, they land the same way.");
            return false;
          } finally {
            clearTimeout(nudge);
            if (current()) asking.current = false;
          }
          if (!current()) {
            await mic.stop();
            return false;
          }
          setProblem(null);
        }
        if (gone.current) {
          await mic?.stop();
          return false;
        }
        const s = secret();
        const script = plan.mode === "mic" ? undefined : plan.bars;
        const res = await startTurn({ code, secret: s, mode: plan.mode, beatId, script });
        opened = res.turnId;
        if (gone.current) {
          await mic?.stop();
          await finishTurn({ turnId: res.turnId, secret: s }).catch(() => {});
          return false;
        }
        const transport = playBeat(beat, res.serverNow - res.startsAt);
        const turnId = res.turnId;
        const length = turnMs(beat);
        // The beat's clock stands still if the phone takes the sound away. This one does not.
        const overBy = performance.now() + (res.startsAt - res.serverNow) + length + 4000;

        let words: Placed[] = [];
        let sent = "";
        /** Whether the server took the latest words. */
        let inFlight: Promise<boolean> = Promise.resolve(true);
        let done = false;
        let why: Trouble | null = null;
        let because: string | null = null;
        let stream: ReturnType<typeof openStream> | null = null;
        let offset = 0;
        const flat = plan.mode === "tap" ? plan.bars.flat() : [];
        const scheduled = plan.mode === "auto" ? autoPlace(beat, plan.bars) : [];
        const state: Live = { turnId, mode: plan.mode, words, tapped: 0, toTap: flat, script: script ?? null, transport, ending: false };

        const publish = () => setLive({ ...state, words });
        const flush = () => {
          const key = words.map((w) => `${w.text}@${w.t}/${w.bar}`).join("|");
          if (key === sent) return;
          sent = key;
          const payload = words.slice(0, 100).map(({ i, text, t, bar }) => ({ i, text, t, bar }));
          inFlight = putWords({ turnId, secret: s, words: payload, total: payload.length }).then(
            () => true,
            (e: unknown) => {
              if (!done) setProblem(errorText(e));
              return false;
            },
          );
        };

        const stop = async (abandon = false) => {
          if (done) return;
          done = true;
          clearInterval(timer);
          window.removeEventListener("offline", offline);
          if (abandon) {
            stream?.abort();
            transport.stop();
            await mic?.stop();
          } else {
            state.ending = true;
            publish();
            // Nobody is listening any more, so do not leave them rapping to the beat.
            if (why) transport.stop();
            await stream?.finish();
            const blob = (await mic?.stop()) ?? null;
            if (blob && plan.mode === "mic" && plan.keep) setTake({ turnId, blob });
            flush();
            // Without a connection both wait in line until it is back. The page does not.
            const ended = finishTurn({ turnId, secret: s, broke: why !== null }).then(() => true, () => false);
            const saved = await within(inFlight, GIVE_UP_MS);
            if (saved) await within(ended, GIVE_UP_MS);
            setTimeout(() => transport.stop(), 400);
            if (why || !saved) {
              const lines = plan.mode === "mic" ? linesFrom(words) : plan.bars.map((bar) => bar.join(" ")).join("\n");
              setDraft({ text: lines });
              setProblem(because ?? troubleText(why ?? "network", lines.length, saved));
            } else if (plan.mode === "mic" && !words.length && stream) {
              setProblem("The mic did not catch any words. Get closer, or type your bars.");
            }
          }
          run.current = null;
          setLive(null);
        };

        /** The turn cannot go on. Stop it now, keep the words, say what happened. */
        const trouble = (kind: Trouble, message: string | null = null) => {
          if (done) return;
          why = navigator.onLine === false ? "network" : kind;
          because = message;
          void stop();
        };
        const offline = () => trouble("network");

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
          if (t > length + (plan.mode === "mic" ? 700 : 300) || performance.now() > overBy) void stop();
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
          window.addEventListener("offline", offline);
          mic.onLost(() => {
            report("mic went away");
            trouble("mic");
          });
          if (plan.keep) mic.record();
          const minted = await Promise.race([
            mintToken({ turnId, secret: s }).catch((e: unknown) => ({
              ok: false as const,
              reason: "refused" as const,
              said: errorText(e),
            })),
            new Promise<{ ok: false; reason: "slow" }>((r) => setTimeout(() => r({ ok: false, reason: "slow" }), PASS_MS)),
          ]);
          if (done) return true;
          if (!minted.ok) {
            report("token mint failed", { reason: minted.reason });
            trouble(
              "token",
              minted.reason === "no-key"
                ? "Live transcription is not switched on for this wall yet. Type your four bars instead."
                : minted.reason === "refused"
                  ? `${minted.said} Or type your four bars in the box.`
                  : null,
            );
            return true;
          }
          stream = openStream({
            token: minted.token,
            keyterms: minted.keyterms,
            onWords: (heard) => {
              words = placeHeard(heard, offset, beat);
              publish();
            },
            onFail: (info) => {
              report("socket transcription failed", { stage: info.stage, code: info.code });
              if (info.stage !== "model") trouble(info.stage);
            },
          });
          const began = mic.listen((chunk) => stream?.send(chunk));
          // Word times count from the first audio sent; shift them to bar one.
          offset = (began - transport.zero) * 1000 - 60;
        }
        return true;
      } catch (e) {
        report("turn start failed", { mode: plan.mode });
        setProblem(errorText(e));
        await mic?.stop();
        await run.current?.stop(true);
        // Free the wall now, not when the server's own clock runs out.
        if (opened) void finishTurn({ turnId: opened, secret: secret() }).catch(() => {});
        return false;
      } finally {
        if (current()) starting.current = false;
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
    /** Let them have another go at the mic without a reload. */
    allowMic: () => {
      setMicBlocked(false);
      setProblem(null);
    },
    draft,
    take,
    keepTake,
    start,
    stop: () => void run.current?.stop(),
    tap: () => run.current?.tap(),
    level: () => run.current?.level() ?? 0,
  };
}
