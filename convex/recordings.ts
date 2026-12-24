import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { fail, limit, ownTurn } from "./guards";
import { LIMITS } from "../shared/limits";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** A take can be saved for ten minutes after a mic turn, and never later. */
function assertSavable(turn: Doc<"turns">) {
  if (turn.mode !== "mic") throw fail("no-take", "Only a mic turn has a voice take."); // guard:mic-only
  if (Date.now() > turn.endsAt + 10 * 60_000) throw fail("too-late", "Too late to save that take."); // guard:save-window
}

/** Saving your voice is your choice, for your own turn, just after it. */
export const uploadUrl = mutation({
  args: { turnId: v.id("turns"), secret: v.string() },
  handler: async (ctx, args) => {
    const { turn, player } = await ownTurn(ctx, args.turnId, args.secret);
    assertSavable(turn);
    await limit(ctx, "upload", player.secretHash);
    await limit(ctx, "uploadPerDay");
    return await ctx.storage.generateUploadUrl();
  },
});

export const attach = mutation({
  args: { turnId: v.id("turns"), secret: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const { turn, player } = await ownTurn(ctx, args.turnId, args.secret);
    assertSavable(turn);
    const used = await ctx.db
      .query("recordings")
      .withIndex("by_storageId", (q) => q.eq("storageId", args.storageId))
      .first();
    if (used) throw fail("file-used", "That file is already saved."); // guard:one-file-one-take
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

/** Uploads nobody attached to a turn, an hour on. Site files live in the hosting component, not here. */
export const purgeOrphans = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", Date.now() - HOUR))
      .paginate({ numItems: 50, cursor: args.cursor ?? null });
    let removed = 0;
    for (const file of page.page) {
      const used = await ctx.db
        .query("recordings")
        .withIndex("by_storageId", (q) => q.eq("storageId", file._id))
        .first();
      if (used) continue;
      await ctx.storage.delete(file._id);
      removed++;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.recordings.purgeOrphans, { cursor: page.continueCursor });
    return removed;
  },
});
