import { BARS } from "../../shared/beats";

/** Why a turn could not run to its end. */
export type Trouble = "token" | "connect" | "socket" | "server" | "network" | "mic";

const WHY: Record<Trouble, string> = {
  token: "The transcriber did not answer.",
  connect: "The transcriber did not answer.",
  socket: "The transcriber dropped out.",
  server: "The transcriber dropped out.",
  network: "Your connection dropped.",
  mic: "Your mic went away.",
};

/** One plain message: what happened, where the words are, what to do now. */
export function troubleText(why: Trouble, words: number, saved: boolean): string {
  if (!words) return `${WHY[why]} Type your four bars in the box, or try the mic again.`;
  if (saved) return `${WHY[why]} Your words so far are on the wall and in the box. Finish them there, or rap it again.`;
  return `${WHY[why]} Your words are safe in the box. Drop them on the beat again.`;
}

/** Placed words as typed lines, one per bar, ready to finish by hand. */
export function linesFrom(words: { text: string; bar: number }[]): string {
  const lines = Array.from({ length: BARS }, (): string[] => []);
  for (const w of words) lines[Math.max(0, Math.min(BARS - 1, w.bar))]!.push(w.text);
  return lines.filter((line) => line.length).map((line) => line.join(" ")).join("\n");
}

/** The answer, or false if it takes too long. The work itself carries on. */
export const within = (work: Promise<boolean>, ms: number): Promise<boolean> =>
  Promise.race([work, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
