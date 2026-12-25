import { describe, expect, it } from "vitest";
import { linesFrom, troubleText, within } from "../src/turn/trouble";

describe("a turn that could not finish", () => {
  it("gives the words back as one line per bar", () => {
    const words = [["cold", 0], ["paste", 0], ["let", 1], ["it", 1], ["flip", 3]].map(([text, bar]) => ({ text: String(text), bar: Number(bar) }));
    expect(linesFrom(words)).toBe("cold paste\nlet it\nflip");
    expect(linesFrom([])).toBe("");
  });

  it("says what happened, where the words are and what to do", () => {
    expect(troubleText("socket", 9, true)).toMatch(/^The transcriber dropped out\. .*on the wall and in the box/);
    expect(troubleText("network", 9, false)).toMatch(/^Your connection dropped\. .*safe in the box/);
    expect(troubleText("network", 9, false)).not.toMatch(/on the wall/);
    expect(troubleText("token", 0, true)).toMatch(/Type your four bars/);
  });

  it("does not wait for ever on a server it cannot reach", async () => {
    expect(await within(Promise.resolve(true), 1000)).toBe(true);
    expect(await within(new Promise(() => {}), 5)).toBe(false);
  });
});
