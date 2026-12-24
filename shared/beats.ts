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

/** Distance in ms from the nearest eighth note. */
export function offBeatMs(b: Beat, t: number): number {
  const eighth = beatMs(b) / 2;
  const d = ((t % eighth) + eighth) % eighth;
  return Math.min(d, eighth - d);
}
