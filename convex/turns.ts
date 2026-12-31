import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { beatId as beatIdValue, turnMode } from "./schema";
import { assertLive, fail, findPlayer, limit, ownTurn, roomByCode } from "./guards";
import { onlinePlayers } from "./rooms";
import { assertUp, battleOf, verseEnded, verseStarted } from "./battleRules";
import { BARS, BEATS, barOf, countInMs, pickupMs, turnMs } from "../shared/beats";
import { LIMITS } from "../shared/limits";
import { mask } from "../shared/mask";
import { statsFor } from "../shared/verse";

const tidy = (text: string) => mask(text.replace(/\s+/g, "").slice(0, LIMITS.maxWordLength));

/** The page hears the pauses, so it says where a line breaks. Only a real bar counts. */
const cleanBar = (bar?: number) => (bar !== undefined && Number.isInteger(bar) && bar >= 0 && bar < BARS ? bar : null);

function cleanScript(script: string[][]) {
  const lines = script.slice(0, BARS).map((line) => line.slice(0, LIMITS.maxWords).map(tidy).filter(Boolean));
  if (lines.reduce((n, l) => n + l.length, 0) > LIMITS.maxWords) throw fail("too-many", "Too many words.");
  return lines;
}

export const start = mutation({
  args: {
    code: v.string(),
    secret: v.string(),
    mode: turnMode,
    beatId: beatIdValue,
    script: v.optional(v.array(v.array(v.string()))),
  },
  handler: async (ctx, args) => {
    const room = await roomByCode(ctx, args.code);
    const me = await findPlayer(ctx, room, args.secret);
    if (!me) throw fail("not-joined", "Put your name on the wall first.");
    if (room.state === "countin" || room.state === "rapping") throw fail("busy", "Somebody is rapping. Hold on.");
    const battle = await battleOf(ctx, room);
    if (battle) assertUp(battle, me._id); // guard:verse-check
    if (room.micPlayerId && room.micPlayerId !== me._id) {
      const online = await onlinePlayers(ctx, room._id);
      if (online.has(room.micPlayerId)) throw fail("not-your-mic", "Somebody else has the mic."); // guard:mic-start
    }
    await limit(ctx, "turnPerPlayer", me.secretHash);

    // Both rappers in a battle get the beat it was called on.
    let beatId = args.beatId;
    if (battle) beatId = room.beatId; // guard:one-beat
    const beat = BEATS[beatId];
    const startsAt = Date.now() + LIMITS.leadMs + countInMs(beat);
    const endsAt = startsAt + turnMs(beat);
    const n = room.turnCount + 1;
    const turnId = await ctx.db.insert("turns", {
      roomId: room._id,
      playerId: me._id,
      by: me.name,
      n,
      beatId,
      mode: args.mode,
      state: "countin",
      startsAt,
      endsAt,
      tokenMinted: false,
      script: args.mode === "mic" || !args.script ? undefined : cleanScript(args.script),
    });
    await ctx.db.patch("rooms", room._id, {
      state: "countin",
      beatId,
      turnCount: n,
      turnId,
      // A battle's order comes from the battle, so its mic is never passed by hand.
      micPlayerId: battle ? undefined : me._id,
      lastActiveAt: Date.now(),
    });
    if (battle) await verseStarted(ctx, battle, me._id, turnId);
    await ctx.scheduler.runAt(startsAt, internal.turns.begin, { turnId });
    await ctx.scheduler.runAt(endsAt + LIMITS.graceMs, internal.turns.close, { turnId });
    return { turnId, startsAt, serverNow: Date.now() };
  },
});

export const begin = internalMutation({
  args: { turnId: v.id("turns") },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (!turn || turn.state !== "countin") return;
    await ctx.db.patch("turns", turn._id, { state: "rapping" });
    const room = await ctx.db.get("rooms", turn.roomId);
    if (room?.turnId === turn._id) await ctx.db.patch("rooms", room._id, { state: "rapping" });
  },
});

async function ink(ctx: MutationCtx, turnId: Id<"turns">, broke = false) {
  const turn = await ctx.db.get("turns", turnId);
  if (!turn || turn.state === "inked") return;
  const words = await ctx.db
    .query("words")
    .withIndex("by_turn_and_i", (q) => q.eq("turnId", turnId))
    .take(LIMITS.maxWords);
  const stats = statsFor(BEATS[turn.beatId], words, turn.mode);
  await ctx.db.patch("turns", turnId, { state: "inked", stats });
  const room = await ctx.db.get("rooms", turn.roomId);
  if (room?.turnId !== turnId) return;
  await ctx.db.patch("rooms", room._id, { state: "inked" });
  const battle = await battleOf(ctx, room);
  if (battle) await verseEnded(ctx, battle, broke || !words.length);
}

export const close = internalMutation({
  args: { turnId: v.id("turns") },
  handler: async (ctx, args) => ink(ctx, args.turnId),
});

export const finish = mutation({
  args: {
    turnId: v.id("turns"),
    secret: v.string(),
    /** The mic, network or transcriber gave out. In a battle that verse can be done once more. */
    broke: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await ownTurn(ctx, args.turnId, args.secret);
    await ink(ctx, args.turnId, args.broke);
  },
});

/**
 * Live words. A streaming transcript revises itself, so words are written by
 * position and anything past `total` is dropped.
 */
export const putWords = mutation({
  args: {
    turnId: v.id("turns"),
    secret: v.string(),
    words: v.array(v.object({ i: v.number(), text: v.string(), t: v.number(), bar: v.optional(v.number()) })),
    total: v.number(),
  },
  handler: async (ctx, args) => {
    const { turn } = await ownTurn(ctx, args.turnId, args.secret);
    assertLive(turn, Date.now());
    if (args.words.length > LIMITS.maxWords) throw fail("too-many", "Too many words.");
    const beat = BEATS[turn.beatId];
    const lines = turn.script?.flatMap((line, bar) => line.map((text) => ({ text, bar })));
    for (const w of args.words) {
      if (!Number.isInteger(w.i) || w.i < 0 || w.i >= LIMITS.maxWords) continue;
      // A typed turn keeps its own words and line breaks, whenever they land.
      const planned = lines?.[w.i];
      if (lines && !planned) continue;
      const text = planned?.text ?? tidy(w.text);
      if (!text || !Number.isFinite(w.t)) continue;
      // No word can land before it could have been said. Skip it, keep the rest.
      const elapsed = Date.now() - turn.startsAt;
      if (w.t > elapsed + 1500) continue; // guard:future
      const t = Math.round(Math.max(-pickupMs(beat), Math.min(turnMs(beat) + 1000, w.t)));
      const row = { turnId: turn._id, i: w.i, text, t, bar: planned?.bar ?? cleanBar(w.bar) ?? barOf(beat, t) };
      const old = await ctx.db
        .query("words")
        .withIndex("by_turn_and_i", (q) => q.eq("turnId", turn._id).eq("i", w.i))
        .unique();
      if (old) await ctx.db.patch("words", old._id, row);
      else await ctx.db.insert("words", row);
    }
    const extra = await ctx.db
      .query("words")
      .withIndex("by_turn_and_i", (q) => q.eq("turnId", turn._id).gte("i", Math.max(0, args.total)))
      .take(LIMITS.maxWords);
    for (const row of extra) await ctx.db.delete("words", row._id);
  },
});
