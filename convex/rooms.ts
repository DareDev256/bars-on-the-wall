import { v } from "convex/values";
import { Presence } from "@convex-dev/presence";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { beatId } from "./schema";
import { fail, findPlayer, hashSecret, limit, roomByCode, safeName } from "./guards";
import { LIMITS } from "../shared/limits";

export const presence = new Presence(components.presence);
const HEARTBEAT_MS = 10_000;
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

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
    const playerId = await ctx.db.insert("players", { roomId, secretHash, name: safeName(args.name) });
    await ctx.db.patch("rooms", roomId, { micPlayerId: playerId });
    return { code };
  },
});

export const join = mutation({
  args: { code: v.string(), secret: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const room = await roomByCode(ctx, args.code);
    if (room.battleId) throw fail("battle", "This wall is a battle. A corner needs the rival's link."); // guard:battle-door
    const existing = await findPlayer(ctx, room, args.secret);
    if (existing) return { playerId: existing._id, serverNow: Date.now() };
    const secretHash = await hashSecret(args.secret);
    await limit(ctx, "joinPerPlayer", secretHash);
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(LIMITS.maxPlayers);
    if (players.length >= LIMITS.maxPlayers) throw fail("full", "This wall is full. Eight is the limit.");
    const playerId = await ctx.db.insert("players", { roomId: room._id, secretHash, name: safeName(args.name) });
    // A mic passed with nobody waiting goes to whoever walks up next.
    const patch: { lastActiveAt: number; micPlayerId?: Id<"players"> } = { lastActiveAt: Date.now() };
    if (room.state === "passed" && !room.micPlayerId) patch.micPlayerId = playerId;
    await ctx.db.patch("rooms", room._id, patch);
    return { playerId, serverNow: Date.now() };
  },
});

/** Presence heartbeat. Who you are comes from your secret, never an argument. */
export const beat = mutation({
  args: { code: v.string(), secret: v.string(), sessionId: v.string() },
  handler: async (ctx, args) => {
    const room = await roomByCode(ctx, args.code);
    const player = await findPlayer(ctx, room, args.secret);
    if (!player) return { serverNow: Date.now(), sessionToken: null };
    const { sessionToken } = await presence.heartbeat(
      ctx,
      room._id,
      player._id,
      `${player._id}:${args.sessionId.slice(0, 40)}`,
      HEARTBEAT_MS,
    );
    return { serverNow: Date.now(), sessionToken };
  },
});

export const leave = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await presence.disconnect(ctx, args.sessionToken);
  },
});

export async function onlinePlayers(ctx: MutationCtx, roomId: Id<"rooms">) {
  const online = await presence.listRoom(ctx, roomId, true, LIMITS.maxPlayers);
  return new Set(online.map((p) => p.userId));
}

/** Hand the mic on, in the order people walked up, skipping anyone who left. */
export const pass = mutation({
  args: { code: v.string(), secret: v.string() },
  handler: async (ctx, args) => {
    const room = await roomByCode(ctx, args.code);
    const me = await findPlayer(ctx, room, args.secret);
    if (!me || room.micPlayerId !== me._id) throw fail("not-your-mic", "You do not have the mic."); // guard:mic-pass
    if (room.state !== "inked") throw fail("not-yet", "Finish your bars first.");
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(LIMITS.maxPlayers);
    const online = await onlinePlayers(ctx, room._id);
    const at = players.findIndex((p) => p._id === me._id);
    const queue = [...players.slice(at + 1), ...players.slice(0, at)];
    const next = queue.find((p) => online.has(p._id)) ?? queue[0];
    await ctx.db.patch("rooms", room._id, {
      state: "passed",
      micPlayerId: next?._id,
      lastActiveAt: Date.now(),
    });
  },
});

export const get = query({
  args: { code: v.string(), secret: v.string() },
  handler: async (ctx, args) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .unique();
    // A battle has its own page and its own query.
    if (!room || room.battleId) return null;
    const me = await findPlayer(ctx, room, args.secret);
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(LIMITS.maxPlayers);
    const online = new Set(
      (await presence.listRoom(ctx, room._id, true, LIMITS.maxPlayers)).map((p) => p.userId),
    );
    const turns = await ctx.db
      .query("turns")
      .withIndex("by_room_and_n", (q) => q.eq("roomId", room._id))
      .order("desc")
      .take(6);
    const shaped = await Promise.all(
      turns.map(async (turn) => {
        const words = await ctx.db
          .query("words")
          .withIndex("by_turn_and_i", (q) => q.eq("turnId", turn._id))
          .take(LIMITS.maxWords);
        const reactions = await ctx.db
          .query("reactions")
          .withIndex("by_turn", (q) => q.eq("turnId", turn._id))
          .order("desc")
          .take(60);
        const recording = await ctx.db
          .query("recordings")
          .withIndex("by_turn", (q) => q.eq("turnId", turn._id))
          .first();
        return {
          id: turn._id,
          n: turn.n,
          by: turn.by,
          mine: turn.playerId === me?._id,
          beatId: turn.beatId,
          mode: turn.mode,
          state: turn.state,
          startsAt: turn.startsAt,
          stats: turn.stats ?? null,
          script: turn.state === "inked" ? null : (turn.script ?? null),
          words: words.map((w) => ({ i: w.i, text: w.text, t: w.t, bar: w.bar })),
          reactions: reactions.map((r) => ({ id: r._id, kind: r.kind })),
          audioUrl: recording ? await ctx.storage.getUrl(recording.storageId) : null,
        };
      }),
    );
    return {
      code: room.code,
      state: room.state,
      beatId: room.beatId,
      me: me?._id ?? null,
      micPlayerId: room.micPlayerId ?? null,
      players: players.map((p) => ({ id: p._id, name: p.name, online: online.has(p._id) })),
      turns: shaped,
    };
  },
});
