/** The order of a battle: who is up, when a verse counts, when the crowd may vote. */
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { fail } from "./guards";
import { LIMITS } from "../shared/limits";

type Battle = Doc<"battles">;
export type Side = "a" | "b";

export async function battleOf(ctx: QueryCtx, room: Doc<"rooms">) {
  return room.battleId ? await ctx.db.get("battles", room.battleId) : null;
}

export const upIn = (battle: Battle): Side | null =>
  battle.state === "first" ? "a" : battle.state === "second" ? "b" : null;

export const sideOf = (battle: Battle, playerId: Id<"players">): Side | null =>
  playerId === battle.aId ? "a" : playerId === battle.bId ? "b" : null;

/** One verse each, in order. */
export function assertUp(battle: Battle, playerId: Id<"players">) {
  const up = upIn(battle);
  if (!up) throw fail("no-verse", battle.state === "waiting" ? "Wait for your rival." : "The verses are over."); // guard:verse-open
  if (sideOf(battle, playerId) !== up) throw fail("not-your-verse", "It is not your verse."); // guard:verse-order
}

/** Start the clock on whoever is up, so nobody can hold a battle open by walking off. */
export async function callUp(ctx: MutationCtx, battleId: Id<"battles">, state: "first" | "second") {
  const startBy = Date.now() + LIMITS.startByMs;
  await ctx.db.patch("battles", battleId, { state, startBy });
  await ctx.scheduler.runAt(startBy, internal.battles.callOff, { battleId, startBy });
}

export async function verseStarted(ctx: MutationCtx, battle: Battle, playerId: Id<"players">, turnId: Id<"turns">) {
  const goes = { ...battle.goes };
  if (sideOf(battle, playerId) === "a") {
    goes.a++;
    await ctx.db.patch("battles", battle._id, { goes, turnA: turnId, startBy: undefined });
  } else {
    goes.b++;
    await ctx.db.patch("battles", battle._id, { goes, turnB: turnId, startBy: undefined });
  }
}

/** A verse is on the wall: next rapper, or the vote. A broken or empty one can be done once more. */
export async function verseEnded(ctx: MutationCtx, battle: Battle, broken: boolean) {
  const up = upIn(battle);
  if (!up) return;
  let again = broken;
  if (battle.goes[up] >= LIMITS.goes) again = false; // guard:one-more-go
  if (again) return await callUp(ctx, battle._id, up === "a" ? "first" : "second");
  if (up === "a") return await callUp(ctx, battle._id, "second");
  const voteEndsAt = Date.now() + LIMITS.voteMs;
  await ctx.db.patch("battles", battle._id, { state: "voting", voteEndsAt });
  await ctx.scheduler.runAt(voteEndsAt, internal.battles.closeVote, { battleId: battle._id });
}
