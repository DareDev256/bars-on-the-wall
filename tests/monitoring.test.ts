import { describe, expect, it, vi } from "vitest";
import { redactWall, report, startMonitoring } from "../src/monitoring";

const sent = vi.hoisted(() => [] as { message: string; tags: Record<string, unknown>; fingerprint: string[] }[]);
vi.mock("@sentry/react", () => ({
  init: () => {},
  captureMessage: (message: string, more: { tags: Record<string, unknown>; fingerprint: string[] }) => sent.push({ message, ...more }),
}));

describe("failure reports", () => {
  it("name the failure in the mail and stay one issue across deploys", async () => {
    await startMonitoring("https://key@example.invalid/1");
    report("socket transcription failed", { stage: "socket", code: 1006 });
    expect(sent[0]!.tags).toMatchObject({ area: "socket", stage: "socket", code: 1006, robot: "no" });
    expect(sent[0]!.fingerprint).toEqual(["socket transcription failed", "socket", "1006"]);
  });

  it("carry no wall link, battle link or rival's key", () => {
    expect(redactWall("https://x.test/r/abcdefgh2345")).toBe("https://x.test/r/[wall]");
    expect(redactWall("https://x.test/b/abcdefgh2345#rival=zyxwvuts9876")).toBe("https://x.test/b/[wall]");
  });
});
