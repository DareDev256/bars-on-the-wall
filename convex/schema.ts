import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const beatId = v.union(v.literal("subway"), v.literal("corner"), v.literal("lights"));
export const roomState = v.union(
  v.literal("lobby"),
  v.literal("countin"),
  v.literal("rapping"),
  v.literal("inked"),
  v.literal("passed"),
);
export const turnMode = v.union(v.literal("mic"), v.literal("tap"), v.literal("auto"));
export const reactionKind = v.union(v.literal("fire"), v.literal("sheesh"), v.literal("again"));
export const stats = v.object({
  words: v.number(),
  rhymes: v.number(),
  inks: v.number(),
  multis: v.number(),
  longest: v.number(),
  density: v.number(),
  onBeat: v.union(v.number(), v.null()),
});

export default defineSchema({
  rooms: defineTable({
    code: v.string(),
    state: roomState,
    beatId,
    turnCount: v.number(),
    turnId: v.optional(v.id("turns")),
    micPlayerId: v.optional(v.id("players")),
    lastActiveAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_lastActiveAt", ["lastActiveAt"]),
  players: defineTable({
    roomId: v.id("rooms"),
    secretHash: v.string(),
    name: v.string(),
  })
    .index("by_room", ["roomId"])
    .index("by_room_and_secretHash", ["roomId", "secretHash"]),
  turns: defineTable({
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    by: v.string(),
    n: v.number(),
    beatId,
    mode: turnMode,
    state: v.union(v.literal("countin"), v.literal("rapping"), v.literal("inked")),
    /** Server time of the first downbeat. */
    startsAt: v.number(),
    endsAt: v.number(),
    tokenMinted: v.boolean(),
    /** Typed and tapped turns: the lines, so every screen can set them once. */
    script: v.optional(v.array(v.array(v.string()))),
    stats: v.optional(stats),
  }).index("by_room_and_n", ["roomId", "n"]),
  words: defineTable({
    turnId: v.id("turns"),
    i: v.number(),
    text: v.string(),
    t: v.number(),
    bar: v.number(),
  }).index("by_turn_and_i", ["turnId", "i"]),
  reactions: defineTable({
    turnId: v.id("turns"),
    playerId: v.id("players"),
    kind: reactionKind,
  }).index("by_turn", ["turnId"]),
  recordings: defineTable({
    turnId: v.id("turns"),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    storageId: v.id("_storage"),
    expiresAt: v.number(),
  })
    .index("by_turn", ["turnId"])
    .index("by_expiresAt", ["expiresAt"])
    .index("by_storageId", ["storageId"])
    .index("by_room", ["roomId"]),
});
