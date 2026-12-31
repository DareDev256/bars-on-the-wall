import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { LIMITS } from "../shared/limits";
import { presence } from "./rooms";

/** Walls nobody has touched for a while come down, a few at a time. */
export const staleRooms = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - LIMITS.staleRoomDays * 86_400_000;
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_lastActiveAt", (q) => q.lt("lastActiveAt", cutoff))
      .first();
    if (!room) return;
    const turns = await ctx.db
      .query("turns")
      .withIndex("by_room_and_n", (q) => q.eq("roomId", room._id))
      .take(5);
    for (const turn of turns) {
      for (const w of await ctx.db.query("words").withIndex("by_turn_and_i", (q) => q.eq("turnId", turn._id)).take(LIMITS.maxWords)) {
        await ctx.db.delete("words", w._id);
      }
      const reactions = await ctx.db.query("reactions").withIndex("by_turn", (q) => q.eq("turnId", turn._id)).take(200);
      for (const r of reactions) await ctx.db.delete("reactions", r._id);
      if (reactions.length < 200) await ctx.db.delete("turns", turn._id);
    }
    if (!turns.length) {
      const takes = await ctx.db.query("recordings").withIndex("by_room", (q) => q.eq("roomId", room._id)).take(50);
      for (const r of takes) {
        await ctx.storage.delete(r.storageId);
        await ctx.db.delete("recordings", r._id);
      }
      const battle = room.battleId ? await ctx.db.get("battles", room.battleId) : null;
      const votes = battle
        ? await ctx.db.query("votes").withIndex("by_battle_and_secretHash", (q) => q.eq("battleId", battle._id)).take(500)
        : [];
      for (const row of votes) await ctx.db.delete("votes", row._id);
      const players = await ctx.db.query("players").withIndex("by_room", (q) => q.eq("roomId", room._id)).take(20);
      for (const p of players) {
        await ctx.db.delete("players", p._id);
      }
      // A full batch means there may be more: come back for the rest first.
      if (takes.length < 50 && players.length < 20 && votes.length < 500) {
        if (battle) await ctx.db.delete("battles", battle._id);
        await presence.removeRoom(ctx, room._id);
        await ctx.db.delete("rooms", room._id);
      }
    }
    await ctx.scheduler.runAfter(0, internal.cleanup.staleRooms, {});
  },
});
