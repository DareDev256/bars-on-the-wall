/**
 * Every rule about who may do what, in one place. Each guard has a test that
 * fails when its line is removed (scripts/mutation-check.mjs).
 */
import { ConvexError } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { LIMITS } from "../shared/limits";
import { mask } from "../shared/mask";
import { limiter, type RATE } from "./limits";

export const fail = (code: string, message: string) => new ConvexError({ code, message });

export async function hashSecret(secret: string): Promise<string> {
  if (!/^[0-9a-f]{32,64}$/.test(secret)) throw fail("bad-secret", "Reload the page and try again.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function roomByCode(ctx: QueryCtx, code: string) {
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_code", (q) => q.eq("code", code))
    .unique();
  if (!room) throw fail("no-room", "That wall is gone or the link is wrong.");
  return room;
}

export async function findPlayer(ctx: QueryCtx, room: Doc<"rooms">, secret: string) {
  const secretHash = await hashSecret(secret);
  return await ctx.db
    .query("players")
    .withIndex("by_room_and_secretHash", (q) => q.eq("roomId", room._id).eq("secretHash", secretHash))
    .unique();
}

/** The caller's own turn, proven by their secret. */
export async function ownTurn(ctx: QueryCtx, turnId: Doc<"turns">["_id"], secret: string) {
  const turn = await ctx.db.get("turns", turnId);
  if (!turn) throw fail("no-turn", "That turn is gone.");
  const player = await ctx.db.get("players", turn.playerId);
  if (!player || player.secretHash !== (await hashSecret(secret))) throw fail("not-your-turn", "That is not your turn."); // guard:ownership
  return { turn, player };
}

/** A turn only takes words while its clock is running. */
export function assertLive(turn: Doc<"turns">, now: number) {
  if (turn.state === "inked") throw fail("turn-over", "That turn is already on the wall."); // guard:inked
  if (now > turn.endsAt + LIMITS.graceMs) throw fail("too-late", "Time is up on that turn."); // guard:window
}

export async function limit(ctx: MutationCtx, name: keyof typeof RATE, key?: string) {
  const res = await limiter.limit(ctx, name, key === undefined ? {} : { key });
  if (!res.ok) throw fail("rate-limited", `Slow down. Try again in ${Math.ceil(res.retryAfter / 1000)} seconds.`); // guard:rate
}

/** Names are short and plain, with slurs starred out. */
export const safeName = (name: string) => cleanName(name).split(" ").map(mask).join(" ");


export function cleanName(name: string) {
  const tidy = name.replace(/[^\p{L}\p{N} ._'-]/gu, "").replace(/\s+/g, " ").trim();
  return tidy.slice(0, LIMITS.maxNameLength) || "No Name";
}
