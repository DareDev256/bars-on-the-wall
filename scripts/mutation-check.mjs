// Removes each guard in turn and requires the backend tests to go red.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FILES = ["convex/guards.ts", "convex/turns.ts", "convex/rooms.ts", "convex/reactions.ts", "convex/tokens.ts", "convex/recordings.ts", "convex/battleRules.ts", "convex/battles.ts"];
let checked = 0;
let survived = 0;

for (const file of FILES) {
  const source = readFileSync(file, "utf8");
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const tag = /\/\/ guard:([a-z-]+)/.exec(lines[i]);
    if (!tag) continue;
    checked++;
    const mutated = [...lines];
    mutated[i] = "// removed by mutation check";
    writeFileSync(file, mutated.join("\n"));
    let red = false;
    try {
      execSync("npx vitest run tests/backend.test.ts tests/battle.test.ts", { stdio: "pipe" });
    } catch {
      red = true;
    } finally {
      writeFileSync(file, source);
    }
    if (!red) survived++;
    console.log(`${red ? "RED (good)" : "STILL GREEN (bad)"}  guard:${tag[1]}  ${file}:${i + 1}`);
  }
}
console.log(`${checked} guards removed one at a time, ${survived} not caught.`);
process.exit(survived || !checked ? 1 : 0);
