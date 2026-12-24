import { describe, expect, it } from "vitest";
import { analyse } from "../shared/rhyme";
import { codeFor, guess, syllables } from "../shared/phonemes";
import { BEATS, barMs, offBeatMs } from "../shared/beats";
import { autoPlace, statsFor, toBars, explain } from "../shared/verse";
import { sampleWords, SAMPLE_BARS, SAMPLE_BEAT } from "../shared/sample";
import { mask } from "../shared/mask";

const bars = (...lines: string[]) =>
  lines.flatMap((l, bar) => l.split(" ").map((text) => ({ text, bar })));
const family = (words: { text: string; bar: number }[], text: string) => {
  const a = analyse(words);
  return a.familyOf[words.findIndex((w) => w.text === text)];
};

describe("rhyme engine", () => {
  it("pairs perfect rhymes from the stressed vowel onward", () => {
    const w = bars("the night is bright", "a distant light");
    expect(family(w, "night")).toBeGreaterThanOrEqual(0);
    expect(family(w, "light")).toBe(family(w, "night"));
    expect(family(w, "bright")).toBe(family(w, "night"));
    expect(family(w, "distant")).toBe(-1);
  });

  it("catches slant rhymes on the vowel skeleton", () => {
    const w = bars("pocket full of static", "and a habit of chalk");
    expect(family(w, "static")).toBe(family(w, "habit"));
    expect(analyse(w).families[0]!.kind).toBe("slant");
  });

  it("does not reward a repeated word", () => {
    expect(analyse(bars("rain rain rain", "rain rain")).rhymes).toBe(0);
    const once = analyse(bars("rain train", "plain"));
    const again = analyse(bars("rain train", "plain train rain"));
    expect(again.rhymes).toBe(once.rhymes);
  });

  it("ignores filler words unless they end a bar", () => {
    expect(analyse(bars("to do too much", "a the of and")).rhymes).toBe(0);
  });

  it("counts a multisyllable rhyme across words", () => {
    const a = analyse(bars("my name in the rain", "a stain on the train"));
    expect(Math.max(...a.multis.map((m) => m.syllables))).toBeGreaterThanOrEqual(2);
  });

  const deepest = (w: { text: string; bar: number }[]) => Math.max(0, ...analyse(w).multis.map((m) => m.syllables));

  it("counts only the syllables a listener hears, not the filler between them", () => {
    // name/stain and rain/train. "in the" and "on the" add nothing.
    expect(deepest(bars("name in the rain", "stain on the train"))).toBe(2);
    // ha-/map and chalk/walk. "of" against "I" and "a" against "a" add nothing.
    expect(deepest(bars("a habit of chalk", "a map when I walk"))).toBe(2);
    // Saying "let it" twice is repetition, so drip/stick stays a single rhyme.
    expect(deepest(bars("let it drip", "let it stick"))).toBe(0);
    // Both syllables inside the two words count.
    expect(deepest(bars("static", "habit"))).toBe(2);
    expect(deepest(sampleWords())).toBe(2);
    expect(explain(statsFor(SAMPLE_BEAT, sampleWords(), "sample"), "sample")[1]).toMatch(/ran two syllables deep\.$/);
  });

  it("keeps ink ids stable as words arrive", () => {
    const w = sampleWords();
    const full = analyse(w);
    for (let n = 2; n < w.length; n++) {
      const part = analyse(w.slice(0, n));
      part.familyOf.forEach((id, i) => {
        // Filler that only counted as a bar ending may let go of its ink.
        if (id >= 0 && i < n - 1) expect(full.familyOf[i]).toBe(id);
      });
    }
  });

  it("inks the sample verse with internal and multisyllable rhymes", () => {
    const w = sampleWords();
    const a = analyse(w);
    const by = (t: string) => a.familyOf[w.findIndex((x) => x.text === t)];
    expect(by("rain")).toBe(by("train"));
    expect(by("rain")).toBe(by("stain"));
    expect(by("brick")).toBe(by("stick"));
    expect(by("chalk")).toBe(by("walk"));
    expect(by("static")).toBe(by("habit"));
    expect(a.families.length).toBeGreaterThanOrEqual(4);
    expect(a.multis.length).toBeGreaterThanOrEqual(1);
    const s = statsFor(SAMPLE_BEAT, w, "sample", a);
    expect(explain(s, "sample")[0]).toMatch(/rhymes across/);
    expect(explain(s, "sample").join(" ")).not.toContain("—");
  });

  it("falls back to spelling rules for slang and names", () => {
    expect(syllables("skrrt").length).toBe(0);
    expect(syllables("zorptane").length).toBeGreaterThanOrEqual(2);
    expect(guess("blate")).toContain("i");
    expect(codeFor("chillin'")).toMatch(/N$/);
    const w = bars("zorp", "gorp");
    expect(family(w, "gorp")).toBe(family(w, "zorp"));
  });
});

describe("placing words", () => {
  it("splits one long line into four bars", () => {
    expect(toBars(SAMPLE_BARS.join(" "))).toHaveLength(4);
    expect(toBars("a\nb\nc\nd")).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("keeps auto placed words inside their bar and in order", () => {
    for (const beat of Object.values(BEATS)) {
      const w = autoPlace(beat, SAMPLE_BARS.map((l) => l.split(" ")));
      w.forEach((x, i) => {
        expect(x.t).toBeGreaterThanOrEqual(x.bar * barMs(beat));
        expect(x.t).toBeLessThan((x.bar + 1) * barMs(beat));
        if (i) expect(x.t).toBeGreaterThan(w[i - 1]!.t);
      });
    }
  });

  it("measures distance from the beat grid", () => {
    expect(offBeatMs(BEATS.corner, 0)).toBe(0);
    expect(offBeatMs(BEATS.corner, 312.5 + 40)).toBeCloseTo(40);
  });
});

describe("blocklist", () => {
  it("masks slurs and leaves other words alone", () => {
    const slur = "ergneq".replace(/./g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
    expect(mask(slur)).toBe(slur[0] + "*".repeat(slur.length - 1));
    expect(mask("raccoon")).toBe("raccoon");
    expect(mask("Toronto,")).toBe("Toronto,");
  });
});
