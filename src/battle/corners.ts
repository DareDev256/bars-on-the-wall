import type { Side } from "../../convex/battleRules";
import { INKS } from "../poster/ink";
import type { PasteOver } from "../poster/over";

export type { Side };
export type Result = Side | "tie";

/** Red corner and blue corner. */
export const TINT: Record<Side, string> = { a: INKS[0], b: INKS[1] };
export const LABEL: Record<Side, string> = { a: "RED CORNER", b: "BLUE CORNER" };
export const other = (side: Side): Side => (side === "a" ? "b" : "a");

/** The sheet that goes over the loser, or nothing on a tie. */
export function pasteOver(
  result: Result | null,
  names: Record<Side, string>,
  votes: Record<Side, number>,
  at?: number,
): { loser: Side; over: PasteOver } | null {
  if (!result || result === "tie") return null;
  const loser = other(result);
  return { loser, over: { by: names[result], ink: TINT[result], score: [votes[result], votes[loser]], at } };
}

export function resultText(result: Result, names: Record<Side, string>, votes: Record<Side, number>): string {
  if (result !== "tie") return `${names[result]} takes the wall, ${votes[result]} to ${votes[other(result)]}.`;
  return votes.a ? `A tie, ${votes.a} all. Both posters stay up.` : "No votes, so it is a tie. Both posters stay up.";
}
