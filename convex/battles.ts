import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { battleOf, callUp, sideOf, upIn } from "./battleRules";
import { fail, findPlayer, hashSecret, limit, roomByCode, safeName } from "./guards";
import { newCode, presence } from "./rooms";
import { beatId, side } from "./schema";
import { LIMITS } from "../shared/limits";

async function battleByCode(ctx: QueryCtx, code: string) {
  const room = await roomByCode(ctx, code);
  const battle = await battleOf(ctx, room);
  if (!battle) throw fail("no-battle", "There is no battle on that wall.");
  return { room, battle };
}

/** Call a battle: a wall of its own, reached by link only. */
export const create = mutation({
  args: { secret: v.string(), name: v.string(), beatId },
  handler: async (ctx, args) => {
    const secretHash = await hashSecret(args.secret);
    await limit(ctx, "roomPerPlayer", secretHash);
    await limit(ctx, "roomPerDay");
    const code = newCode();
    const roomId = await ctx.db.insert("rooms", {
      code,
      state: "lobby",
      beatId: args.beatId,
      turnCount: 0,
      lastActiveAt: Date.now(),
    });
    const aId = await ctx.db.insert("players", { roomId, secretHash, name: safeName(args.name) });
    const battleId = await ctx.db.insert("battles", {
      roomId,
      state: "waiting",
      rivalKey: newCode(),
      aId,
      goes: { a: 0, b: 0 },
      votes: { a: 0, b: 0 },
    });
    await ctx.db.patch("rooms", roomId, { battleId });
    return { code };
  },
});

/** Take the other corner. Needs the key in the rival's link, which the crowd never sees. */
export const takeCorner = mutation({
  args: { code: v.string(), secret: v.string(), name: v.string(), key: v.string() },
  handler: async (ctx, args) => {
    const { room, battle } = await battleByCode(ctx, args.code);
    const existing = await findPlayer(ctx, room, args.secret);
    if (existing) return { side: sideOf(battle, existing._id) };
    const secretHash = await hashSecret(args.secret);
    await limit(ctx, "joinPerPlayer", secretHash);
    if (args.key !== battle.rivalKey) throw fail("rival-only", "That corner needs the rival's link."); // guard:rival-key
    if (battle.bId) throw fail("corner-taken", "Somebody already took that corner."); // guard:corner-taken
    const bId = await ctx.db.insert("players", { roomId: room._id, secretHash, name: safeName(args.name) });
    await ctx.db.patch("battles", battle._id, { bId });
    await ctx.db.patch("rooms", room._id, { lastActiveAt: Date.now() });
    await callUp(ctx, battle._id, "first");
    return { side: "b" as const };
  },
});

async function takeBack(ctx: MutationCtx, voteId: Id<"votes">) {
  await ctx.db.delete("votes", voteId);
  return 1;
}

/** One vote per device, changeable until the window closes. */
export const vote = mutation({
  args: { code: v.string(), secret: v.string(), side },
  handler: async (ctx, args) => {
    const { room, battle } = await battleByCode(ctx, args.code);
    if (battle.state !== "voting") throw fail("vote-shut", "The vote is not open."); // guard:vote-open
    if (Date.now() >= (battle.voteEndsAt ?? 0)) throw fail("vote-late", "Time is up. The vote is closed."); // guard:vote-window
    if (await findPlayer(ctx, room, args.secret)) throw fail("rapper-vote", "Rappers do not get a vote."); // guard:rapper-vote
    const secretHash = await hashSecret(args.secret);
    await limit(ctx, "vote", secretHash); // guard:vote-rate
    await limit(ctx, "votePerBattle", battle._id);
    const votes = { ...battle.votes };
    const old = await ctx.db
      .query("votes")
      .withIndex("by_battle_and_secretHash", (q) => q.eq("battleId", battle._id).eq("secretHash", secretHash))
      .unique();
    if (old) votes[old.side] -= await takeBack(ctx, old._id); // guard:one-vote
    await ctx.db.insert("votes", { battleId: battle._id, secretHash, side: args.side });
    votes[args.side]++;
    await ctx.db.patch("battles", battle._id, { votes });
  },
});

export const closeVote = internalMutation({
  args: { battleId: v.id("battles") },
  handler: async (ctx, args) => {
    const battle = await ctx.db.get("battles", args.battleId);
    if (!battle || battle.state !== "voting") return;
    const { a, b } = battle.votes;
    await ctx.db.patch("battles", battle._id, { state: "done", result: a === b ? "tie" : a > b ? "a" : "b" });
  },
});

/** The rapper who was up never started. `startBy` says which call-up this was for. */
export const callOff = internalMutation({
  args: { battleId: v.id("battles"), startBy: v.number() },
  handler: async (ctx, args) => {
    const battle = await ctx.db.get("battles", args.battleId);
    if (!battle || battle.startBy !== args.startBy) return; // guard:call-off
    await ctx.db.patch("battles", battle._id, { state: "off", startBy: undefined });
  },
});

async function shapeVerse(ctx: QueryCtx, turnId: Id<"turns"> | undefined) {
  const turn: Doc<"turns"> | null = turnId ? await ctx.db.get("turns", turnId) : null;
  if (!turn) return null;
  const words = await ctx.db
    .query("words")
    .withIndex("by_turn_and_i", (q) => q.eq("turnId", turn._id))
    .take(LIMITS.maxWords);
  return {
    id: turn._id,
    beatId: turn.beatId,
    mode: turn.mode,
    state: turn.state,
    startsAt: turn.startsAt,
    stats: turn.stats ?? null,
    script: turn.state === "inked" ? null : (turn.script ?? null),
    words: words.map((w) => ({ i: w.i, text: w.text, t: w.t, bar: w.bar })),
  };
}

/**
 * What everybody sees. It takes no secret, so a whole crowd shares one cached
 * answer instead of running the query once per phone.
 */
export const get = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .unique();
    const battle = room && (await battleOf(ctx, room));
    if (!battle) return null;
    const online = new Set((await presence.listRoom(ctx, room._id, true, LIMITS.maxPlayers)).map((p) => p.userId));
    const corner = async (id: Id<"players"> | undefined, turnId: Id<"turns"> | undefined) => {
      const player = id ? await ctx.db.get("players", id) : null;
      if (!player) return null;
      return { name: player.name, online: online.has(player._id), verse: await shapeVerse(ctx, turnId) };
    };
    return {
      state: battle.state,
      beatId: room.beatId,
      up: upIn(battle),
      a: await corner(battle.aId, battle.turnA),
      b: await corner(battle.bId, battle.turnB),
      startBy: battle.startBy ?? null,
      votes: battle.votes,
      voteEndsAt: battle.voteEndsAt ?? null,
      result: battle.result ?? null,
    };
  },
});

/** What only you may know: your corner, your vote and, if you called it, the rival's key. */
export const mine = query({
  args: { code: v.string(), secret: v.string() },
  handler: async (ctx, args) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .unique();
    const battle = room && (await battleOf(ctx, room));
    if (!battle) return null;
    const player = await findPlayer(ctx, room, args.secret);
    const mySide = player ? sideOf(battle, player._id) : null;
    let rivalKey = battle.bId ? null : battle.rivalKey;
    if (mySide !== "a") rivalKey = null; // guard:key-private
    const secretHash = await hashSecret(args.secret);
    const cast = await ctx.db
      .query("votes")
      .withIndex("by_battle_and_secretHash", (q) => q.eq("battleId", battle._id).eq("secretHash", secretHash))
      .unique();
    return {
      side: mySide,
      vote: cast?.side ?? null,
      goes: mySide ? battle.goes[mySide] : 0,
      rivalKey,
    };
  },
});
