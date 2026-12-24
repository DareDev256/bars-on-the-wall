import { BARS, barOf, barMs, offBeatMs, stepMs, type Beat } from "./beats";
import { analyse, syllableCount, type Analysis } from "./rhyme";

export interface TimedWord {
  i: number;
  text: string;
  /** Milliseconds from the first downbeat. */
  t: number;
  bar: number;
}

export type TurnMode = "mic" | "tap" | "auto" | "sample";

/** Split typed text into bars: one per line, or evenly when typed as one run. */
export function toBars(text: string): string[][] {
  const lines = text.split(/\n+/).map((l) => l.trim().split(/\s+/).filter(Boolean)).filter((l) => l.length);
  if (lines.length === BARS) return lines;
  const all = lines.flat();
  const out: string[][] = [];
  const total = all.reduce((n, w) => n + Math.max(1, syllableCount(w)), 0);
  let line: string[] = [];
  let used = 0;
  for (const w of all) {
    line.push(w);
    used += Math.max(1, syllableCount(w));
    if (out.length < BARS - 1 && used >= (total * (out.length + 1)) / BARS) {
      out.push(line);
      line = [];
    }
  }
  if (line.length) out.push(line);
  return out;
}

/** Put typed words on the beat: each syllable gets a slice of its bar. */
export function autoPlace(beat: Beat, bars: string[][]): TimedWord[] {
  const out: TimedWord[] = [];
  bars.slice(0, BARS).forEach((line, bar) => {
    const sizes = line.map((w) => Math.max(1, syllableCount(w)));
    const total = sizes.reduce((a, b) => a + b, 0);
    let used = 0;
    let lastStep = -1;
    line.forEach((text, k) => {
      let step = Math.round((used / total) * 15);
      if (total <= 8) step = Math.round((used / total) * 8) * 2;
      step = Math.min(15, Math.max(step, lastStep + 1));
      lastStep = step;
      used += sizes[k]!;
      out.push({ i: out.length, text, bar, t: Math.ceil(bar * barMs(beat) + stepMs(beat, step)) });
    });
  });
  return out;
}

export function timeWord(beat: Beat, i: number, text: string, t: number): TimedWord {
  return { i, text, t: Math.round(t), bar: barOf(beat, t) };
}

export interface Stats {
  words: number;
  rhymes: number;
  inks: number;
  multis: number;
  longest: number;
  /** Share of syllables that are part of a rhyme, 0 to 1. */
  density: number;
  /** Words within 90 ms of an eighth note, only when a person set the timing. */
  onBeat: number | null;
}

export function statsFor(beat: Beat, words: TimedWord[], mode: TurnMode, a: Analysis = analyse(words)): Stats {
  return {
    words: words.length,
    rhymes: a.rhymes,
    inks: a.families.length,
    multis: a.multis.length,
    longest: a.multis.reduce((n, m) => Math.max(n, m.syllables), 0),
    density: a.totalSyllables ? a.rhymedSyllables / a.totalSyllables : 0,
    onBeat: mode === "auto" || mode === "sample" ? null : words.filter((w) => offBeatMs(beat, w.t) <= 90).length,
  };
}

const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const say = (n: number) => NUM[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function explain(s: Stats, mode: TurnMode): string[] {
  const lines = [
    s.rhymes === 0
      ? "No rhymes caught yet."
      : `${s.rhymes} ${s.rhymes === 1 ? "rhyme" : "rhymes"} across ${say(s.inks)} ${s.inks === 1 ? "ink" : "inks"}.`,
  ];
  if (s.multis) {
    lines.push(
      s.longest === 2
        ? `${cap(say(s.multis))} ran two syllables deep.`
        : `${cap(say(s.multis))} ran more than one syllable deep, the longest ${say(s.longest)}.`,
    );
  }
  if (s.words) lines.push(`${Math.round(s.density * 10)} in 10 syllables are part of a rhyme.`);
  if (s.onBeat !== null && s.words) lines.push(`${s.onBeat} of ${s.words} words landed on the beat.`);
  if (mode === "auto") lines.push("Typed bars, set on the beat for you. Timing not judged.");
  return lines;
}
