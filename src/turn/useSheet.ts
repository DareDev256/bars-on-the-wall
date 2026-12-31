import { useMemo, useRef } from "react";
import { explain, type Stats, type TimedWord } from "../../shared/verse";
import type { PosterModel } from "../poster/render";
import type { Live } from "./useDriver";

interface SheetTurn {
  id: string;
  state: "countin" | "rapping" | "inked";
  mode: "mic" | "tap" | "auto";
  words: TimedWord[];
  script: string[][] | null;
  stats: Stats | null;
}

/** What goes on the paper for a turn, and when each word hit it on this screen. */
export function useSheet(
  turn: SheetTurn | null,
  source: Live | null,
): Pick<PosterModel, "words" | "key" | "landAt" | "reserve" | "footer" | "footerAt"> {
  const landed = useRef(new Map<string, number>());
  const inkedAt = useRef(new Map<string, number>());
  const openWhenLoaded = useRef(new Set<string>());

  // Typed lines are known before they land, so the sheet is set once, up front.
  const script = source ? source.script : (turn?.script ?? null);
  const said: TimedWord[] = useMemo(() => source?.words ?? turn?.words ?? [], [source, turn]);
  const words: TimedWord[] = useMemo(() => {
    if (!script) return said;
    const byIndex = new Map(said.map((w) => [w.i, w]));
    return script
      .flatMap((line, bar) => line.map((text) => ({ text, bar })))
      .map((w, i) => ({ i, t: byIndex.get(i)?.t ?? 0, ...w }));
  }, [script, said]);
  const down = new Set(said.map((w) => w.i));

  // My own turn is known here a moment before the server's copy comes back.
  const key = source?.turnId ?? turn?.id ?? "none";
  const inked = turn?.state === "inked" && turn.id === key;
  const now = performance.now();
  if (key !== "none" && !inked) openWhenLoaded.current.add(key);
  const animate = openWhenLoaded.current.has(key);
  const landAt = animate
    ? words.map((w) => {
        // Not said yet: its place is held and nothing is printed there.
        if (script && !down.has(w.i)) return Infinity;
        const k = `${key}:${w.i}`;
        if (!landed.current.has(k)) landed.current.set(k, now);
        return landed.current.get(k)!;
      })
    : undefined;
  if (inked && animate && !inkedAt.current.has(key)) inkedAt.current.set(key, now);

  return {
    words,
    key,
    landAt,
    reserve: Boolean(script),
    footer: inked && turn?.stats ? explain(turn.stats, turn.mode) : null,
    footerAt: inkedAt.current.get(key),
  };
}
