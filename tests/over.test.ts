import { describe, expect, it } from "vitest";
import { BARS, barMs } from "../shared/beats";
import { SAMPLE_BATTLE, battleWords } from "../shared/sample";
import { pasteOver, resultText } from "../src/battle/corners";
import { rolled } from "../src/poster/over";

const names = { a: "Red", b: "Blue" };

describe("the paste-over", () => {
  it("goes on the loser and says who won", () => {
    expect(pasteOver("b", names, { a: 2, b: 5 })).toMatchObject({ loser: "a", over: { by: "Blue", score: [5, 2] } });
    expect(pasteOver("a", names, { a: 3, b: 0 })).toMatchObject({ loser: "b", over: { by: "Red", score: [3, 0] } });
  });

  it("does not happen on a tie or before a result", () => {
    expect(pasteOver("tie", names, { a: 2, b: 2 })).toBeNull();
    expect(pasteOver(null, names, { a: 2, b: 1 })).toBeNull();
    expect(resultText("tie", names, { a: 2, b: 2 })).toContain("A tie, 2 all");
    expect(resultText("tie", names, { a: 0, b: 0 })).toContain("No votes");
  });

  it("rolls down over time, or is simply there when motion is reduced", () => {
    const over = { by: "Blue", ink: "#fff", score: [1, 0] as [number, number], at: 1000 };
    expect(rolled(over, 999, false)).toBe(0);
    expect(rolled(over, 1200, false)).toBeGreaterThan(0);
    expect(rolled(over, 1200, false)).toBeLessThan(1);
    expect(rolled(over, 2000, false)).toBe(1);
    expect(rolled(over, 1000, true)).toBe(1);
    expect(rolled({ ...over, at: undefined }, 0, false)).toBe(1);
  });
});

describe("the sample battle", () => {
  it("keeps every word inside its own verse", () => {
    for (const side of ["a", "b"] as const) {
      const words = battleWords(side);
      expect(new Set(words.map((w) => w.bar)).size).toBe(BARS);
      expect(words.at(-1)!.t).toBeLessThan(barMs(SAMPLE_BATTLE.beat) * BARS);
    }
  });
});
