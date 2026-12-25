export type Voice = "kick" | "snare" | "hat" | "open" | "clap" | "rim";

export interface Beat {
  id: BeatId;
  name: string;
  feel: string;
  bpm: number;
  /** Sixteen steps per bar, one pattern per drum voice. "x" hits, "." rests. */
  drums: Partial<Record<Voice, string>>;
  /** Bass notes as [step, midi note, length in steps], one list per bar, cycled. */
  bass: [number, number, number][][];
  swing: number;
}

export type BeatId = "subway" | "corner" | "lights";
export const BEAT_IDS: BeatId[] = ["subway", "corner", "lights"];

export const BEATS: Record<BeatId, Beat> = {
  subway: {
    id: "subway", name: "Subway Grit", feel: "slow boom bap", bpm: 88, swing: 0.14,
    drums: { kick: "x......x..x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x." },
    bass: [
      [[0, 33, 3], [7, 33, 2], [10, 36, 4]],
      [[0, 31, 3], [7, 31, 2], [10, 28, 4]],
    ],
  },
  corner: {
    id: "corner", name: "Corner Store", feel: "bouncy, mid tempo", bpm: 96, swing: 0.2,
    drums: { kick: "x..x....x.x.....", clap: "....x.......x...", hat: "x.x.x.xxx.x.x.x.", open: "..............x." },
    bass: [
      [[0, 38, 2], [3, 38, 1], [8, 41, 2], [10, 43, 3]],
      [[0, 36, 2], [3, 36, 1], [8, 33, 5]],
    ],
  },
  lights: {
    id: "lights", name: "Lights Out", feel: "half time, heavy", bpm: 140, swing: 0,
    drums: { kick: "x.........x.....", snare: "........x.......", hat: "x.x.x.x.x.x.xxxx", rim: "..............x." },
    bass: [
      [[0, 29, 9], [10, 29, 5]],
      [[0, 32, 6], [7, 31, 2], [10, 25, 6]],
    ],
  },
};

export const BARS = 4;
export const beatMs = (b: Beat) => 60000 / b.bpm;
export const barMs = (b: Beat) => beatMs(b) * 4;
export const turnMs = (b: Beat) => barMs(b) * BARS;
export const countInMs = (b: Beat) => barMs(b);

/** Time of a sixteenth step within a bar, with swing on the off steps. */
export function stepMs(b: Beat, step: number): number {
  const s = beatMs(b) / 4;
  return step * s + (step % 2 === 1 ? b.swing * s : 0);
}

export function barOf(b: Beat, t: number): number {
  // A word that starts a hair before the downbeat belongs to the coming bar.
  return Math.max(0, Math.min(BARS - 1, Math.floor((t + beatMs(b) / 4) / barMs(b))));
}

/** How early a rapper may come in ahead of the first downbeat: two beats. */
export const pickupMs = (b: Beat) => beatMs(b) * 2;

export interface Said {
  t: number;
  /** When the word stopped, if known. */
  end?: number;
  /** How strongly the transcript says a phrase ended here: 0, 1 comma, 2 full stop. */
  stop?: 0 | 1 | 2;
}

/**
 * The bar each spoken word belongs to. Rappers lean into a line before its
 * downbeat or run past it, so each break goes where the phrase really ends near
 * the downbeat: a silence, or a stop in the transcript. Words come in order.
 */
export function splitBars(b: Beat, words: Said[]): number[] {
  const starts: number[] = [];
  for (let bar = 1; bar < BARS; bar++) {
    const downbeat = bar * barMs(b);
    const from = starts.at(-1) ?? 0;
    let best = words.findIndex((w, k) => k >= from && w.t >= downbeat - beatMs(b) / 4);
    if (best < 0) best = words.length;
    // The next word is already in this bar, so the one before it was silent.
    if (best === from) {
      starts.push(from);
      continue;
    }
    let bestScore = -Infinity;
    for (let k = Math.max(1, from + 1); k < words.length; k++) {
      const off = words[k]!.t - downbeat;
      if (off < -beatMs(b) * 2 || off > beatMs(b) * 1.5) continue;
      const before = words[k - 1]!;
      const silence = words[k]!.t - (before.end ?? before.t);
      const score = silence + (before.stop ?? 0) * 200 - Math.abs(off) * 0.35;
      if (score > bestScore) [best, bestScore] = [k, score];
    }
    starts.push(best);
  }
  return words.map((_, k) => starts.filter((s) => k >= s).length);
}

/** Distance in ms from the nearest eighth note. */
export function offBeatMs(b: Beat, t: number): number {
  const eighth = beatMs(b) / 2;
  const d = ((t % eighth) + eighth) % eighth;
  return Math.min(d, eighth - d);
}
