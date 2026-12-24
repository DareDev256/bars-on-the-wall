import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { fail, limit, ownTurn } from "./guards";
import { LIMITS } from "../shared/limits";

const DAY = 86_400_000;

/** Saving your voice is your choice, for your own turn, just after it. */
export const uploadUrl = mutation({
  args: { turnId: v.id("turns"), secret: v.string() },
  handler: async (ctx, args) => {
    const { turn, player } = await ownTurn(ctx, args.turnId, args.secret);
    if (Date.now() > turn.endsAt + 10 * 60_000) throw fail("too-late", "Too late to save that take.");
    await limit(ctx, "upload", player.secretHash);
    return await ctx.storage.generateUploadUrl();
  },
});

export const attach = mutation({
  args: { turnId: v.id("turns"), secret: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const { turn, player } = await ownTurn(ctx, args.turnId, args.secret);
    const file = await ctx.db.system.get("_storage", args.storageId);
    if (!file) throw fail("no-file", "The upload did not arrive.");
    if (file.size > LIMITS.maxAudioBytes || !file.contentType?.startsWith("audio/")) {
      await ctx.storage.delete(args.storageId);
      return { saved: false };
    }
    const old = await ctx.db
      .query("recordings")
      .withIndex("by_turn", (q) => q.eq("turnId", turn._id))
      .take(5);
    for (const r of old) {
      await ctx.storage.delete(r.storageId);
      await ctx.db.delete("recordings", r._id);
    }
    await ctx.db.insert("recordings", {
      turnId: turn._id,
      roomId: turn.roomId,
      playerId: player._id,
      storageId: args.storageId,
      expiresAt: Date.now() + LIMITS.audioDays * DAY,
    });
    return { saved: true };
  },
});

export const remove = mutation({
  args: { turnId: v.id("turns"), secret: v.string() },
  handler: async (ctx, args) => {
    const { turn } = await ownTurn(ctx, args.turnId, args.secret);
    const rows = await ctx.db
      .query("recordings")
      .withIndex("by_turn", (q) => q.eq("turnId", turn._id))
      .take(5);
    for (const r of rows) {
      await ctx.storage.delete(r.storageId);
      await ctx.db.delete("recordings", r._id);
    }
  },
});

export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("recordings")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now()))
      .take(50);
    for (const r of rows) {
      await ctx.storage.delete(r.storageId);
      await ctx.db.delete("recordings", r._id);
    }
    if (rows.length === 50) await ctx.scheduler.runAfter(0, internal.recordings.purgeExpired, {});
    return rows.length;
  },
});
