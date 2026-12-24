import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { barMs, beatMs, turnMs } from "../../shared/beats";
import { analyse } from "../../shared/rhyme";
import { SAMPLE_BEAT, sampleWords } from "../../shared/sample";
import { explain, statsFor } from "../../shared/verse";
import { playBeat, type Transport } from "../audio/beat";
import type { PosterModel } from "../poster/render";

/** The seeded turn: a finished sheet that can be played back on the beat. */
export function useSampleTurn() {
  const [phase, setPhase] = useState<"done" | "playing">("done");
  const [count, setCount] = useState<number | null>(null);
  const [showFooter, setShowFooter] = useState(true);
  const transport = useRef<Transport | null>(null);
  const [run, setRun] = useState(0);

  const words = useMemo(sampleWords, []);
  const footer = useMemo(() => explain(statsFor(SAMPLE_BEAT, words, "sample", analyse(words)), "sample"), [words]);

  const stop = useCallback(() => {
    transport.current?.stop();
    transport.current = null;
    setPhase("done");
    setCount(null);
    setShowFooter(true);
  }, []);

  const play = useCallback(() => {
    transport.current?.stop();
    transport.current = playBeat(SAMPLE_BEAT, -barMs(SAMPLE_BEAT));
    setPhase("playing");
    setShowFooter(false);
    setCount(4);
    setRun((r) => r + 1);
  }, []);

  useEffect(() => () => transport.current?.stop(), []);

  useEffect(() => {
    if (phase !== "playing") return;
    const id = setInterval(() => {
      const t = transport.current?.now();
      if (t === undefined) return;
      setCount(t < 0 ? Math.min(4, Math.ceil(-t / beatMs(SAMPLE_BEAT))) : null);
      if (t > turnMs(SAMPLE_BEAT) + 250) setShowFooter(true);
      if (t > turnMs(SAMPLE_BEAT) + 1400) setPhase("done");
    }, 40);
    return () => clearInterval(id);
  }, [phase, run]);

  const model: PosterModel = {
    words,
    landAt: phase === "playing" ? words.map((w) => w.t) : undefined,
    reserve: true,
    by: "Sample turn",
    turn: 1,
    beatName: SAMPLE_BEAT.name,
    bpm: SAMPLE_BEAT.bpm,
    sample: true,
    footer: showFooter ? footer : null,
    footerAt: phase === "playing" ? turnMs(SAMPLE_BEAT) + 250 : undefined,
    countdown: count,
  };

  const clock = useCallback(() => transport.current?.now() ?? 1e12, []);
  return { model, clock, phase, play, stop };
}
