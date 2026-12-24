import { DICT_DATA } from "./dict.data";

export interface Syllable {
  vowel: string;
  stressed: boolean;
  /** Consonants that follow the vowel. */
  coda: string;
}

let dict: Map<string, string> | null = null;
function lookup(word: string): string | undefined {
  if (!dict) {
    dict = new Map();
    for (const row of DICT_DATA.split(" ")) {
      const i = row.indexOf(":");
      dict.set(row.slice(0, i), row.slice(i + 1));
    }
  }
  return dict.get(word);
}

export const normalise = (text: string) =>
  text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, "").replace(/^'+|'+$/g, "");

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const RULES: [RegExp, string][] = [
  [/^igh/, "f"], [/^eigh/, "i"], [/^(ee|ea)/, "k"], [/^oo/, "o"], [/^(ai|ay|ey)/, "i"], [/^oa/, "l"],
  [/^(ou|ow)/, "e"], [/^(oi|oy)/, "m"], [/^(au|aw)/, "a"], [/^(er|ir|ur)/, "h"], [/^ie/, "k"], [/^(ue|ew)/, "o"],
  [/^a(?=[b-df-hj-np-tvz]e$)/, "i"], [/^i(?=[b-df-hj-np-tvz]e$)/, "f"], [/^o(?=[b-df-hj-np-tvz]e$)/, "l"],
  [/^u(?=[b-df-hj-np-tvz]e$)/, "o"],
  [/^tch/, "C"], [/^sh/, "W"], [/^ch/, "C"], [/^th/, "U"], [/^ng(?![aeiou])/, "X"], [/^ck/, "K"], [/^ph/, "F"],
  [/^qu/, "KY"], [/^c(?=[eiy])/, "S"],
  [/^a/, "b"], [/^e(?!$)/, "g"], [/^i/, "j"], [/^o/, "a"], [/^u/, "c"], [/^e$/, ""],
  [/^y$/, "k"], [/^y(?![aeiou])/, "j"], [/^y/, "I"],
  [/^c/, "K"], [/^x/, "KS"], [/^q/, "K"], [/^w/, "Y"], [/^j/, "J"],
];

/** Rough spelling rules for slang and names the dictionary does not know. */
export function guess(word: string): string {
  let rest = word.replace(/[^a-z]/g, "").replace(/([b-df-hj-np-tvxz])\1/g, "$1");
  let out = "";
  let stressed = false;
  outer: while (rest) {
    for (const [re, code] of RULES) {
      const m = re.exec(rest);
      if (!m) continue;
      if (!stressed && /^[a-o]/.test(code)) { out += "'"; stressed = true; }
      out += code;
      rest = rest.slice(m[0].length);
      continue outer;
    }
    out += rest[0]!.toUpperCase();
    rest = rest.slice(1);
  }
  return out;
}

export function codeFor(raw: string): string {
  const w = normalise(raw);
  if (!w) return "";
  const hit = lookup(w) ?? (/^\d+$/.test(w) ? lookup(NUMBERS[Number(w)] ?? "") : undefined);
  if (hit !== undefined) return hit;
  if (/in'?$/.test(w)) {
    const g = lookup(w.replace(/in'?$/, "ing"));
    if (g) return g.replace(/X$/, "N");
  }
  const possessive = /^(.*)'s$/.exec(w);
  if (possessive) {
    const base = lookup(possessive[1]!);
    if (base) return base + "Z";
  }
  return guess(w);
}

export function syllables(raw: string): Syllable[] {
  const code = codeFor(raw);
  const out: Syllable[] = [];
  let stress = false;
  for (const ch of code) {
    if (ch === "'") { stress = true; continue; }
    if (ch >= "a" && ch <= "z") {
      // Canadian ears: "cot" and "caught" share a vowel.
      out.push({ vowel: ch === "d" ? "a" : ch, stressed: stress, coda: "" });
      stress = false;
    } else if (out.length) {
      out[out.length - 1]!.coda += ch;
    }
  }
  return out;
}
