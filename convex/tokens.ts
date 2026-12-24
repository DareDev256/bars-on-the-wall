import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation } from "./_generated/server";
import { assertLive, fail, limit, ownTurn } from "./guards";
import { report } from "./sentry";
import { LIMITS } from "../shared/limits";
import { analyse } from "../shared/rhyme";

/** One token per turn, only for the turn's owner, only while it is live. */
export const authorise = internalMutation({
  args: { turnId: v.id("turns"), secret: v.string() },
  handler: async (ctx, args) => {
    const { turn, player } = await ownTurn(ctx, args.turnId, args.secret);
    assertLive(turn, Date.now());
    if (turn.mode !== "mic") throw fail("not-mic", "This turn is not using the mic.");
    if (turn.tokenMinted) throw fail("token-used", "This turn already had its mic pass."); // guard:one-token
    await limit(ctx, "tokenPerPlayer", player.secretHash);
    await limit(ctx, "tokenPerDay");
    await ctx.db.patch("turns", turn._id, { tokenMinted: true });
    // Rhyme words from the last verse are what an answer is likely to reach for.
    const prev = await ctx.db
      .query("turns")
      .withIndex("by_room_and_n", (q) => q.eq("roomId", turn.roomId).lt("n", turn.n))
      .order("desc")
      .first();
    if (!prev) return { keyterms: [] as string[] };
    const words = await ctx.db
      .query("words")
      .withIndex("by_turn_and_i", (q) => q.eq("turnId", prev._id))
      .take(LIMITS.maxWords);
    const a = analyse(words);
    const terms = words
      .filter((_, i) => (a.familyOf[i] ?? -1) >= 0)
      .map((w) => w.text.replace(/[^A-Za-z0-9' -]/g, ""))
      .filter((t) => t.length > 1 && !t.includes("*"));
    return { keyterms: [...new Set(terms)].slice(0, 40) };
  },
});

type Minted =
  | { ok: true; token: string; keyterms: string[] }
  | { ok: false; reason: "no-key" | "upstream" };

export const mint = action({
  args: { turnId: v.id("turns"), secret: v.string() },
  handler: async (ctx, args): Promise<Minted> => {
    const key = process.env.ASSEMBLYAI_API_KEY?.trim();
    if (!key) return { ok: false, reason: "no-key" };
    const { keyterms }: { keyterms: string[] } = await ctx.runMutation(internal.tokens.authorise, args);
    try {
      const res = await fetch("https://token.assemblyai.com/v1/token", {
        method: "POST",
        headers: { Authorization: key, "Content-Type": "application/json" },
        body: JSON.stringify({
          product: "streaming",
          expires_in_seconds: LIMITS.tokenExpiresSeconds,
          max_session_duration_seconds: LIMITS.tokenSessionSeconds,
          // This token may open live transcription and nothing else.
          access: {
            tts: { enabled: false },
            speech_to_speech: { enabled: false },
            llm_gateway: { enabled: false },
            sync: { enabled: false },
            dictation: { enabled: false },
          },
        }),
      });
      if (!res.ok) {
        await report("assemblyai token refused", { status: res.status });
        return { ok: false, reason: "upstream" };
      }
      const body = (await res.json()) as { token?: unknown };
      if (typeof body.token !== "string") {
        await report("assemblyai token missing in reply", { status: res.status });
        return { ok: false, reason: "upstream" };
      }
      return { ok: true, token: body.token, keyterms };
    } catch {
      await report("assemblyai token request failed", { status: 0 });
      return { ok: false, reason: "upstream" };
    }
  },
});
