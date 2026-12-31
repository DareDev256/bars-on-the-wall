import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { LIMITS } from "../shared/limits";
import { backend, GUEST, HOST, STRANGER } from "./helpers";

afterEach(() => {
  vi.useRealTimers();
});

const fan = (n: number) => String(n).repeat(32);

/** A battle with one corner taken, and the key only its caller can read. */
async function called() {
  vi.useFakeTimers({ now: new Date("2026-12-31T12:00:00Z"), toFake: ["Date", "setTimeout", "setInterval"] });
  const t = backend();
  const { code } = await t.mutation(api.battles.create, { secret: HOST, name: "Red Corner", beatId: "lights" });
  const key = (await t.query(api.battles.mine, { code, secret: HOST }))!.rivalKey!;
  const get = async () => (await t.query(api.battles.get, { code }))!;
  const mine = async (secret: string) => (await t.query(api.battles.mine, { code, secret }))!;
  const start = (secret: string, beatId: "lights" | "subway" = "lights") =>
    t.mutation(api.turns.start, { code, secret, mode: "auto", beatId, script: [["paste"], ["haste"]] });
  const rap = async (secret: string, broke = false) => {
    const { turnId, startsAt } = await start(secret);
    vi.setSystemTime(startsAt + 4000);
    const words = [{ i: 0, text: "paste", t: 0 }, { i: 1, text: "haste", t: 1800 }];
    await t.mutation(api.turns.putWords, { turnId, secret, words, total: 2 });
    await t.mutation(api.turns.finish, { turnId, secret, broke });
    return turnId;
  };
  const vote = (secret: string, side: "a" | "b") => t.mutation(api.battles.vote, { code, secret, side });
  return { t, code, key, get, mine, start, rap, vote };
}

async function paired() {
  const b = await called();
  await b.t.mutation(api.battles.takeCorner, { code: b.code, secret: GUEST, name: "Blue Corner", key: b.key });
  return b;
}

async function voting() {
  const b = await paired();
  await b.rap(HOST);
  await b.rap(GUEST);
  return b;
}

describe("a battle", () => {
  it("runs waiting, first verse, second verse, vote, result", async () => {
    const { t, get, rap, vote, mine } = await paired();
    expect(await get()).toMatchObject({
      state: "first",
      up: "a",
      beatId: "lights",
      a: { name: "Red Corner" },
      b: { name: "Blue Corner", verse: null },
    });
    await rap(HOST);
    expect(await get()).toMatchObject({ state: "second", up: "b" });
    await rap(GUEST);
    expect(await get()).toMatchObject({ state: "voting", up: null, votes: { a: 0, b: 0 }, result: null });
    await vote(fan(1), "a");
    await vote(fan(2), "b");
    await vote(fan(3), "b");
    expect((await mine(fan(3))).vote).toBe("b");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const over = await get();
    expect(over).toMatchObject({ state: "done", votes: { a: 1, b: 2 }, result: "b" });
    expect(over.a!.verse!.words.map((w) => w.text)).toEqual(["paste", "haste"]);
    expect(over.b!.verse!.stats!.rhymes).toBe(1);
  });

  it("calls a tie a tie, with votes", async () => {
    const { t, vote, get } = await voting();
    await vote(fan(1), "a");
    await vote(fan(2), "b");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await get()).toMatchObject({ votes: { a: 1, b: 1 }, result: "tie" });
  });

  it("calls a tie a tie, with no votes at all", async () => {
    const { t, get } = await voting();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await get()).toMatchObject({ votes: { a: 0, b: 0 }, result: "tie" });
  });

  it("is called off when the rapper who is up never starts", async () => {
    const { t, get, start } = await paired();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await get()).state).toBe("off");
    await expect(start(HOST)).rejects.toThrow(/verses are over/);
  });

  it("leaves ordinary walls as they were", async () => {
    const { t, code } = await called();
    const wall = await t.mutation(api.rooms.create, { secret: HOST, name: "Host", beatId: "subway" });
    expect(await t.query(api.battles.get, { code: wall.code })).toBeNull();
    expect(await t.query(api.battles.mine, { code: wall.code, secret: HOST })).toBeNull();
    await expect(t.mutation(api.battles.vote, { code: wall.code, secret: STRANGER, side: "a" })).rejects.toThrow(/no battle/);
    expect((await t.query(api.rooms.get, { code: wall.code, secret: HOST }))!.state).toBe("lobby");
    expect(await t.query(api.rooms.get, { code, secret: HOST })).toBeNull();
  });

  it("is taken down whole when it goes stale", async () => {
    const { t, vote } = await voting();
    await vote(fan(1), "a");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.setSystemTime(Date.now() + (LIMITS.staleRoomDays + 1) * 86_400_000);
    await t.mutation(internal.cleanup.staleRooms, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => [
      ...(await ctx.db.query("battles").take(5)),
      ...(await ctx.db.query("votes").take(5)),
      ...(await ctx.db.query("rooms").take(5)),
      ...(await ctx.db.query("words").take(5)),
    ]);
    expect(left).toEqual([]);
  });
});

describe("battle guards", () => {
  it("guard:verse-check, guard:verse-order - nobody raps out of turn", async () => {
    const { rap, start } = await paired();
    await expect(start(GUEST)).rejects.toThrow(/not your verse/);
    await rap(HOST);
    await expect(start(HOST)).rejects.toThrow(/not your verse/);
  });

  it("guard:verse-open - no verse before the rival arrives", async () => {
    const { start } = await called();
    await expect(start(HOST)).rejects.toThrow(/Wait for your rival/);
  });

  it("guard:verse-open - no verse after the last one", async () => {
    const { start } = await voting();
    await expect(start(HOST)).rejects.toThrow(/verses are over/);
  });

  it("guard:one-beat - both verses run on the beat it was called on", async () => {
    const { start, get } = await paired();
    await start(HOST, "subway");
    expect(await get()).toMatchObject({ beatId: "lights", a: { verse: { beatId: "lights" } } });
  });

  it("guard:one-more-go - a broken verse can be done once more, not for ever", async () => {
    const { rap, get } = await paired();
    await rap(HOST, true);
    expect((await get()).state).toBe("first");
    await rap(HOST, true);
    expect((await get()).state).toBe("second");
  });

  it("gives an empty verse one more go too", async () => {
    const { t, start, get } = await paired();
    const { turnId } = await start(HOST);
    await t.mutation(api.turns.finish, { turnId, secret: HOST });
    expect((await get()).state).toBe("first");
  });

  it("guard:call-off - a rapper who started in time is not called off", async () => {
    const { t, start, get } = await paired();
    const { startBy } = await get();
    vi.setSystemTime(startBy! - 1000);
    await start(HOST);
    const battleId = await t.run(async (ctx) => (await ctx.db.query("battles").first())!._id);
    await t.mutation(internal.battles.callOff, { battleId, startBy: startBy! });
    expect((await get()).state).toBe("first");
  });

  it("guard:rival-key - the crowd link does not open a corner", async () => {
    const { t, code } = await called();
    const fanTries = t.mutation(api.battles.takeCorner, { code, secret: GUEST, name: "Fan", key: "guess" });
    await expect(fanTries).rejects.toThrow(/rival's link/);
  });

  it("guard:key-private - only the caller can read the rival's key", async () => {
    const { get, mine, key } = await called();
    expect(JSON.stringify(await get())).not.toContain(key);
    expect((await mine(STRANGER)).rivalKey).toBeNull();
    expect((await mine(HOST)).rivalKey).toBe(key);
  });

  it("guard:corner-taken - a battle has two corners", async () => {
    const { t, code, key, mine } = await paired();
    const third = t.mutation(api.battles.takeCorner, { code, secret: STRANGER, name: "Third", key });
    await expect(third).rejects.toThrow(/already took/);
    expect(await mine(STRANGER)).toMatchObject({ side: null, vote: null });
  });

  it("does not let you battle yourself from one device", async () => {
    const { t, code, key, get } = await called();
    expect(await t.mutation(api.battles.takeCorner, { code, secret: HOST, name: "Me", key })).toEqual({ side: "a" });
    expect((await get()).state).toBe("waiting");
  });

  it("guard:battle-door - the ordinary join does not let you in", async () => {
    const { t, code } = await called();
    await expect(t.mutation(api.rooms.join, { code, secret: STRANGER, name: "Side door" })).rejects.toThrow(/is a battle/);
  });

  it("guard:vote-open - no votes before both verses are done", async () => {
    const { rap, vote } = await paired();
    await expect(vote(STRANGER, "a")).rejects.toThrow(/not open/);
    await rap(HOST);
    await expect(vote(STRANGER, "a")).rejects.toThrow(/not open/);
  });

  it("guard:vote-window - no votes at or after the closing time", async () => {
    const { get, vote } = await voting();
    const { voteEndsAt } = await get();
    vi.setSystemTime(voteEndsAt! - 1);
    await vote(fan(1), "a");
    vi.setSystemTime(voteEndsAt!);
    await expect(vote(fan(2), "a")).rejects.toThrow(/Time is up/);
  });

  it("guard:rapper-vote - neither rapper can vote", async () => {
    const { vote, get } = await voting();
    await expect(vote(HOST, "a")).rejects.toThrow(/do not get a vote/);
    await expect(vote(GUEST, "b")).rejects.toThrow(/do not get a vote/);
    expect((await get()).votes).toEqual({ a: 0, b: 0 });
  });

  it("guard:one-vote - a second vote moves the first one", async () => {
    const { t, vote, get, mine } = await voting();
    await vote(STRANGER, "a");
    await vote(STRANGER, "b");
    expect((await get()).votes).toEqual({ a: 0, b: 1 });
    await vote(STRANGER, "b");
    expect((await get()).votes).toEqual({ a: 0, b: 1 });
    expect((await mine(STRANGER)).vote).toBe("b");
    expect(await t.run((ctx) => ctx.db.query("votes").take(5))).toHaveLength(1);
  });

  it("guard:vote-rate - one phone cannot hammer the vote", async () => {
    const { vote } = await voting();
    for (let n = 0; n < 8; n++) await vote(STRANGER, n % 2 ? "a" : "b");
    await expect(vote(STRANGER, "a")).rejects.toThrow(/Slow down/);
  });

  it("stores the hash of a voter's secret and never the secret", async () => {
    const { t, vote } = await voting();
    await vote(STRANGER, "a");
    const row = (await t.run((ctx) => ctx.db.query("votes").first()))!;
    expect(row.secretHash).toHaveLength(64);
    expect(row.secretHash).not.toContain(STRANGER);
  });
});
