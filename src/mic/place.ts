import { pickupMs, splitBars, turnMs, type Beat } from "../../shared/beats";
import type { Heard } from "./assemblyai";

export interface Placed {
  i: number;
  text: string;
  t: number;
  bar: number;
}

/** The transcript arrives punctuated like prose. A poster wants the words. */
const bare = (text: string) => text.replace(/^[^\p{L}\p{N}$#]+|[^\p{L}\p{N}%'’]+$/gu, "");
const stopAfter = (text: string) => (/[.?!]$/.test(text) ? 2 : /[,;:]$/.test(text) ? 1 : 0);

/**
 * Move heard words onto the beat clock and into bars. A pickup into bar one is
 * kept. Anything earlier in the count-in, or after the last bar, is left off.
 */
export function placeHeard(heard: Heard[], offsetMs: number, beat: Beat): Placed[] {
  const words = heard
    .map((w) => ({
      text: bare(w.text),
      t: Math.round(w.start + offsetMs),
      end: w.end === undefined ? undefined : Math.round(w.end + offsetMs),
      stop: stopAfter(w.text) as 0 | 1 | 2,
    }))
    .filter((w) => w.text && w.t >= -pickupMs(beat) && w.t <= turnMs(beat) + 400);
  const bars = splitBars(beat, words);
  return words.map(({ text, t }, i) => ({ i, text, t, bar: bars[i]! }));
}
