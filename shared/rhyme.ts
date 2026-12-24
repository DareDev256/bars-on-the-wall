import { normalise, syllables, type Syllable } from "./phonemes";

export interface RhymeWord {
  text: string;
  bar: number;
}

export interface Family {
  /** Stable while words are only appended: families are numbered as they form. */
  id: number;
  tag: string;
  members: number[];
  kind: "perfect" | "slant";
}

export interface Multi {
  a: [number, number];
  b: [number, number];
  syllables: number;
  family: number;
}

export interface Analysis {
  families: Family[];
  /** Family id for each word, or -1. */
  familyOf: number[];
  multis: Multi[];
  /** Words that answer an earlier word. */
  rhymes: number;
  totalSyllables: number;
  rhymedSyllables: number;
}

const STOP = new Set(
  ("a an the and or but nor of on in at to from for with by my your his her its our their i i'm im i'll i've i'd me you " +
    "you're he she it it's we they them us him is am are was were be been do does did so as if no not that this than then " +
    "there here what when who how all just like got get can could would will shall should may might must have has had " +
    "into up out off over some any too very yeah yo uh oh").split(" "),
);

const CLASS: Record<string, string> = {
  M: "n", N: "n", X: "n", P: "t", T: "t", K: "t", B: "t", D: "t", G: "t",
  F: "s", S: "s", Z: "s", W: "s", V: "s", U: "s", Q: "s", E: "s", H: "s", C: "c", J: "c", L: "l", R: "r",
};
const WEAK_VOWELS = new Set(["c", "j", "g", "b"]);
const classes = (coda: string) => Array.from(coda, (c) => CLASS[c] ?? c).join("");

interface Info {
  norm: string;
  syl: Syllable[];
  stop: boolean;
  /** Stressed vowel onward. */
  perfect: string;
  slant: string;
  vowel: string;
  tailLength: number;
}

function info(text: string): Info {
  const norm = normalise(text);
  const syl = syllables(text);
  let at = -1;
  syl.forEach((s, i) => { if (s.stressed) at = i; });
  if (at < 0) at = 0;
  const tail = syl.slice(at);
  return {
    norm,
    syl,
    stop: STOP.has(norm),
    perfect: tail.map((s) => s.vowel + s.coda).join("-"),
    slant: tail
      .map((s, i) => (i > 0 && WEAK_VOWELS.has(s.vowel) ? "_" : s.vowel) + classes(s.coda))
      .join("-"),
    vowel: tail[0]?.vowel ?? "",
    tailLength: tail.length,
  };
}

/** Same word, or one spelled as a plain extension of the other: not a rhyme. */
function repeats(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return l === s + "s" || l === s + "'s" || l === s + "es" || l === s + "ed";
}

function relation(a: Info, b: Info, barGap: number): "perfect" | "slant" | null {
  if (!a.syl.length || !b.syl.length || repeats(a.norm, b.norm)) return null;
  if (a.perfect === b.perfect && barGap <= 3) return "perfect";
  if (barGap > 1) return null;
  // An open syllable on a shared vowel is too loose to count unless it is exact.
  if (a.slant === b.slant && a.slant.length > 1) return "slant";
  return null;
}

/**
 * Longest run of matching syllables ending on words i and j, read backwards
 * across the line. Unstressed and filler syllables match each other.
 */
function tailMatch(words: RhymeWord[], infos: Info[], i: number, j: number) {
  const walk = (end: number) => {
    const out: { vowel: string; weak: boolean; word: number }[] = [];
    for (let w = end; w >= 0 && words[w]!.bar === words[end]!.bar && out.length < 6; w--) {
      const inf = infos[w]!;
      for (let s = inf.syl.length - 1; s >= 0; s--) {
        const syl = inf.syl[s]!;
        out.push({ vowel: syl.vowel, weak: inf.stop || !syl.stressed, word: w });
      }
    }
    return out;
  };
  const a = walk(i);
  const b = walk(j);
  let length = 0;
  let strong = 0;
  let count = 0;
  let strongCount = 0;
  let startA = i;
  let startB = j;
  for (let k = 0; k < Math.min(a.length, b.length); k++) {
    const x = a[k]!;
    const y = b[k]!;
    if (x.word === j || y.word === i) break;
    const exact = x.vowel === y.vowel;
    if (!exact && !(x.weak && y.weak)) break;
    count++;
    if (exact && (!x.weak || !y.weak)) strong++;
    // A run only extends on a real match, never on trailing filler.
    if (exact) {
      length = count;
      strongCount = strong;
      startA = x.word;
      startB = y.word;
    }
  }
  return { length, strong: strongCount, startA, startB };
}

export function analyse(words: RhymeWord[]): Analysis {
  const infos = words.map((w) => info(w.text));
  const lastOfBar = words.map((w, i) => i === words.length - 1 || words[i + 1]!.bar !== w.bar);
  const eligible = (i: number) => infos[i]!.syl.length > 0 && (!infos[i]!.stop || lastOfBar[i]!);
  const families: Family[] = [];
  const familyOf: number[] = words.map(() => -1);

  for (let i = 0; i < words.length; i++) {
    if (!eligible(i)) continue;
    // The same word said again joins no new family and earns nothing.
    let pick: { j: number; kind: "perfect" | "slant" } | null = null;
    let repeat = false;
    for (let j = i - 1; j >= 0; j--) {
      if (!eligible(j)) continue;
      if (repeats(infos[i]!.norm, infos[j]!.norm)) { repeat = true; continue; }
      const kind = relation(infos[i]!, infos[j]!, words[i]!.bar - words[j]!.bar);
      if (!kind) continue;
      if (!pick || (kind === "perfect" && pick.kind === "slant")) pick = { j, kind };
      if (pick.kind === "perfect") break;
    }
    if (!pick) {
      if (repeat) {
        const j = infos.findIndex((x, k) => k < i && repeats(x.norm, infos[i]!.norm) && familyOf[k]! >= 0);
        if (j >= 0) familyOf[i] = familyOf[j]!;
      }
      continue;
    }
    let id = familyOf[pick.j]!;
    if (id < 0) {
      id = families.length;
      families.push({ id, tag: String.fromCharCode(65 + (id % 26)), members: [pick.j], kind: pick.kind });
      familyOf[pick.j] = id;
    }
    familyOf[i] = id;
    // Only a fresh word counts as a member; a repeat only wears the ink.
    if (!repeat) families[id]!.members.push(i);
  }

  const multis: Multi[] = [];
  for (const f of families) {
    for (let y = 1; y < f.members.length; y++) {
      let best: Multi | null = null;
      for (let x = 0; x < y; x++) {
        const i = f.members[x]!;
        const j = f.members[y]!;
        const m = tailMatch(words, infos, i, j);
        const insideOneWord = m.startA === i && m.startB === j;
        if (m.length < 2 || m.strong < (insideOneWord ? 1 : 2)) continue;
        if (!best || m.length > best.syllables) {
          best = { a: [m.startA, i], b: [m.startB, j], syllables: m.length, family: f.id };
        }
      }
      if (best) multis.push(best);
    }
  }

  const rhymed = new Set<string>();
  const mark = (w: number, fromSyl: number) => {
    for (let s = fromSyl; s < infos[w]!.syl.length; s++) rhymed.add(`${w}.${s}`);
  };
  for (const f of families) for (const m of f.members) mark(m, infos[m]!.syl.length - infos[m]!.tailLength);
  for (const m of multis) {
    for (const [from, to] of [m.a, m.b]) for (let w = from; w <= to; w++) mark(w, 0);
  }

  return {
    families,
    familyOf,
    multis,
    rhymes: families.reduce((n, f) => n + f.members.length - 1, 0),
    totalSyllables: infos.reduce((n, x) => n + x.syl.length, 0),
    rhymedSyllables: rhymed.size,
  };
}

export const syllableCount = (text: string) => syllables(text).length;
