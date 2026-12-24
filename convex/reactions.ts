import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { reactionKind } from "./schema";
import { fail, hashSecret, limit } from "./guards";

export const add = mutation({
  args: { turnId: v.id("turns"), secret: v.string(), kind: reactionKind },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (!turn) throw fail("no-turn", "That turn is gone.");
    const secretHash = await hashSecret(args.secret);
    const player = await ctx.db
      .query("players")
      .withIndex("by_room_and_secretHash", (q) => q.eq("roomId", turn.roomId).eq("secretHash", secretHash))
      .unique();
    if (!player) throw fail("not-joined", "Put your name on the wall first."); // guard:member
    await limit(ctx, "reaction", secretHash);
    await ctx.db.insert("reactions", { turnId: turn._id, playerId: player._id, kind: args.kind });
  },
});
