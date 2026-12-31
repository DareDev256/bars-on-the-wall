import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BARS, barMs, beatMs, turnMs } from "../../shared/beats";
import { battleWords, SAMPLE_BATTLE } from "../../shared/sample";
import { explain, statsFor } from "../../shared/verse";
import { pasteSound, playBeat, type Transport } from "../audio/beat";
import { PASTE_MS } from "../poster/over";
import type { PosterModel } from "../poster/render";
import { LABEL, TINT, pasteOver, type Side } from "./corners";

const beat = SAMPLE_BATTLE.beat;
const VERSE = turnMs(beat);
/** The whole show on one clock, in ms from the first downbeat. */
export const SHOW = {
  secondVerse: VERSE,
  voteFrom: VERSE * 2 + 200,
  voteEvery: 210,
  pasteAt: VERSE * 2 + 2900,
  end: VERSE * 2 + 2900 + PASTE_MS + 600,
};
const NAMES = { a: SAMPLE_BATTLE.a.by, b: SAMPLE_BATTLE.b.by };

function countVotes(t: number) {
  const votes = { a: 0, b: 0 };
  SAMPLE_BATTLE.votes.forEach((side, i) => {
    if (t >= SHOW.voteFrom + i * SHOW.voteEvery) votes[side]++;
  });
  return votes;
}

/** The seeded battle: two verses on one beat, made up votes, one paste-over. */
export function useSampleBattle() {
  const [playing, setPlaying] = useState(false);
  /** Where the show is. Infinity once it is over: everything is up. */
  const [t, setT] = useState(Infinity);
  const transport = useRef<Transport | null>(null);
  const pasted = useRef(false);
  const words = useMemo(() => ({ a: battleWords("a"), b: battleWords("b") }), []);

  const stop = useCallback(() => {
    transport.current?.stop();
    transport.current = null;
    setPlaying(false);
    setT(Infinity);
  }, []);

  const play = useCallback(() => {
    transport.current?.stop();
    transport.current = playBeat(beat, -barMs(beat), BARS * 2);
    pasted.current = false;
    setT(-barMs(beat));
    setPlaying(true);
  }, []);

  useEffect(() => () => transport.current?.stop(), []);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const now = transport.current?.now();
      if (now === undefined) return;
      setT(now);
      if (now >= SHOW.pasteAt && !pasted.current) {
        pasted.current = true;
        pasteSound();
      }
      if (now > SHOW.end) stop();
    }, 40);
    return () => clearInterval(id);
  }, [playing, stop]);

  const votes = countVotes(t);
  const paste = t >= SHOW.pasteAt ? pasteOver("b", NAMES, votes, playing ? SHOW.pasteAt : undefined) : null;
  if (paste) paste.over.sample = true;

  const sheet = (side: Side): PosterModel => {
    const from = side === "a" ? 0 : SHOW.secondVerse;
    return {
      words: words[side],
      landAt: playing ? words[side].map((w) => w.t + from) : undefined,
      reserve: true,
      by: NAMES[side],
      turn: 1,
      label: LABEL[side],
      tint: TINT[side],
      beatName: beat.name,
      bpm: beat.bpm,
      sample: true,
      footer: t >= from + VERSE + 100 ? explain(statsFor(beat, words[side], "sample"), "sample") : null,
      footerAt: playing ? from + VERSE + 100 : undefined,
      countdown: side === "a" && t < 0 ? Math.min(4, Math.ceil(-t / beatMs(beat))) : null,
      idle: side === "b" ? "Next|on the|mic." : undefined,
      over: paste?.loser === side ? paste.over : undefined,
    };
  };

  const clock = useCallback(() => transport.current?.now() ?? 1e12, []);
  const line =
    t < SHOW.secondVerse
      ? `${NAMES.a} goes first.`
      : t < SHOW.voteFrom
        ? `${NAMES.b} answers on the same beat.`
        : t < SHOW.pasteAt
          ? "The crowd votes from their phones."
          : `${NAMES.b} takes the wall. ${NAMES.a} gets pasted over.`;
  const focus: Side = t >= SHOW.secondVerse && t < SHOW.pasteAt ? "b" : "a";
  return { models: { a: sheet("a"), b: sheet("b") }, names: NAMES, votes, line, focus, clock, playing, play, stop };
}
