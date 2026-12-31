/** What a phone in the crowd shows: one line of huge live words, then two buttons. */
import { useMemo } from "react";
import { mask } from "../../shared/mask";
import { analyse } from "../../shared/rhyme";
import type { TimedWord } from "../../shared/verse";
import { inkFor } from "../poster/ink";
import type { Side } from "./corners";

interface Words {
  words: TimedWord[];
  by: string;
  side: Side;
  countdown: number | null;
}

/** The line being said now, as big as a phone allows. */
export function BigWords({ words, by, side, countdown }: Words) {
  const analysis = useMemo(() => analyse(words), [words]);
  const bar = words.at(-1)?.bar ?? 0;
  const line = words.map((w, at) => ({ ...w, family: analysis.familyOf[at] ?? -1 })).filter((w) => w.bar === bar);
  const before = words.filter((w) => w.bar === bar - 1);
  return (
    <section className={`big big-${side}`} aria-label={`${by} is on the mic`}>
      <h2>{by}</h2>
      {countdown !== null ? (
        <p className="big-count">{countdown}</p>
      ) : (
        <>
          <p className="big-before">{before.map((w) => mask(w.text)).join(" ")}</p>
          <p className="big-line" data-testid="big-words">
            {line.map((w) => (
              <span key={`${bar}:${w.i}`} style={w.family >= 0 ? { background: inkFor(w.family) } : undefined}>{mask(w.text)} </span>
            ))}
          </p>
        </>
      )}
    </section>
  );
}

interface VoteProps {
  names: Record<Side, string>;
  open: boolean;
  picked: Side | null;
  onVote: (side: Side) => void;
}

export function VoteButtons({ names, open, picked, onVote }: VoteProps) {
  return (
    <div className="ballot">
      {(["a", "b"] as const).map((side) => (
        <button key={side} className={`ballot-${side}`} disabled={!open} aria-pressed={picked === side} onClick={() => onVote(side)}>
          <small>{picked === side ? "Your vote" : open ? "Vote" : side === "a" ? "Red corner" : "Blue corner"}</small>
          {names[side]}
        </button>
      ))}
    </div>
  );
}
