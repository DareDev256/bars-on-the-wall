import type { Heard } from "./assemblyai";

export interface Placed {
  i: number;
  text: string;
  t: number;
}

/**
 * Move heard words onto the beat clock. Anything said during the count-in or
 * after the last bar is left off the poster.
 */
export function placeHeard(heard: Heard[], offsetMs: number, turnLengthMs: number): Placed[] {
  return heard
    .map((w) => ({ text: w.text, t: Math.round(w.start + offsetMs) }))
    .filter((w) => w.t >= -250 && w.t <= turnLengthMs + 400)
    .map((w, i) => ({ i, ...w }));
}
