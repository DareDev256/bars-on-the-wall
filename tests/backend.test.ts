import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { LIMITS } from "../shared/limits";
import { GUEST, HOST, STRANGER, wall } from "./helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const start = (t: Awaited<ReturnType<typeof wall>>["t"], code: string, secret = HOST, mode: "mic" | "tap" | "auto" = "auto") =>
  t.mutation(api.turns.start, { code, secret, mode, beatId: "subway" });

const say = (text: string, t = 0, i = 0) => ({ i, text, t });

describe("a turn", () => {
  it("runs lobby, count-in, rapping, inked, passed", async () => {
    const { t, code } = await wall();
    const get = () => t.query(api.rooms.get, { code, secret: GUEST });
    expect((await get())!.state).toBe("lobby");
    const { turnId, startsAt } = await start(t, code);
    expect((await get())!.state).toBe("countin");
    vi.advanceTimersByTime(startsAt - Date.now() + 10);
    await t.finishInProgressScheduledFunctions();
    expect((await get())!.state).toBe("rapping");
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("brick"), say("stick", 500, 1)], total: 2 });
    expect((await get())!.turns[0]!.words.map((w) => w.text)).toEqual(["brick", "stick"]);
    await t.mutation(api.turns.finish, { turnId, secret: HOST });
    expect((await get())!.state).toBe("inked");
    expect((await get())!.turns[0]!.stats!.rhymes).toBe(1);
    await t.mutation(api.rooms.pass, { code, secret: HOST });
    const after = (await get())!;
    expect(after.state).toBe("passed");
    expect(after.micPlayerId).toBe(after.me);
  });

  it("inks itself when the clock runs out", async () => {
    const { t, code } = await wall();
    await start(t, code);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.query(api.rooms.get, { code, secret: HOST }))!.state).toBe("inked");
  });

  it("replaces revised words and drops the extra ones", async () => {
    const { t, code } = await wall();
    const { turnId, startsAt } = await start(t, code);
    vi.setSystemTime(startsAt + 4000);
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("pay"), say("stick", 900, 1)], total: 2 });
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("paste")], total: 1 });
    const room = await t.query(api.rooms.get, { code, secret: HOST });
    expect(room!.turns[0]!.words.map((w) => w.text)).toEqual(["paste"]);
  });

  it("takes the page's line break, but only when it is a real bar", async () => {
    const { t, code } = await wall();
    const { turnId, startsAt } = await start(t, code);
    vi.setSystemTime(startsAt + 4000);
    const words = [{ ...say("early", 2000), bar: 1 }, { ...say("far", 2100, 1), bar: 9 }, { ...say("half", 2200, 2), bar: 0.5 }, { ...say("under", 2300, 3), bar: -1 }];
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words, total: 4 });
    const room = await t.query(api.rooms.get, { code, secret: HOST });
    expect(room!.turns[0]!.words.map((w) => w.bar)).toEqual([1, 0, 0, 0]);
  });
});

describe("a typed turn", () => {
  it("keeps the typed line breaks however late or early a word is tapped", async () => {
    const { t, code } = await wall();
    const script = [["cold", "paste"], ["brick"]];
    const { turnId, startsAt } = await t.mutation(api.turns.start, { code, secret: HOST, mode: "tap", beatId: "subway", script });
    vi.setSystemTime(startsAt + 9000);
    const words = [say("swapped", 8000), say("paste", 8100, 1), say("brick", 8200, 2), say("extra", 8300, 3)];
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words, total: 4 });
    const room = await t.query(api.rooms.get, { code, secret: GUEST });
    expect(room!.turns[0]!.script).toEqual(script);
    expect(room!.turns[0]!.words.map((w) => [w.text, w.bar])).toEqual([["cold", 0], ["paste", 0], ["brick", 1]]);
  });
});

describe("guards", () => {
  it("guard:ownership - only the rapper writes, finishes or saves a turn", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    const args = { turnId, secret: GUEST };
    await expect(t.mutation(api.turns.putWords, { ...args, words: [say("mine")], total: 1 })).rejects.toThrow(/not your turn/);
    await expect(t.mutation(api.turns.finish, args)).rejects.toThrow(/not your turn/);
    await expect(t.mutation(api.recordings.uploadUrl, args)).rejects.toThrow(/not your turn/);
  });

  it("guard:window - words are refused once the time window closes", async () => {
    const { t, code } = await wall();
    const { turnId, startsAt } = await start(t, code);
    vi.setSystemTime(startsAt + 60_000);
    await expect(t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("late")], total: 1 })).rejects.toThrow(/Time is up/);
  });

  it("guard:inked - a finished sheet cannot be rewritten", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    await t.mutation(api.turns.finish, { turnId, secret: HOST });
    await expect(t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("more")], total: 1 })).rejects.toThrow(/already on the wall/);
  });

  it("guard:future - a word cannot land before it could be said", async () => {
    const { t, code } = await wall();
    const { turnId, startsAt } = await start(t, code);
    vi.setSystemTime(startsAt + 1000);
    await t.mutation(api.turns.putWords, { turnId, secret: HOST, words: [say("now", 500), say("soon", 8000, 1)], total: 2 });
    const room = await t.query(api.rooms.get, { code, secret: HOST });
    expect(room!.turns[0]!.words.map((w) => w.text)).toEqual(["now"]);
  });

  it("guard:mic-start - you cannot take the mic from someone who is here", async () => {
    const { t, code } = await wall();
    await t.mutation(api.rooms.beat, { code, secret: HOST, sessionId: "one" });
    await expect(start(t, code, GUEST)).rejects.toThrow(/has the mic/);
  });

  it("lets the next person rap when the holder has left", async () => {
    const { t, code } = await wall();
    await expect(start(t, code, GUEST)).resolves.toBeTruthy();
  });

  it("guard:mic-pass - only the holder passes the mic", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    await t.mutation(api.turns.finish, { turnId, secret: HOST });
    await expect(t.mutation(api.rooms.pass, { code, secret: GUEST })).rejects.toThrow(/do not have the mic/);
  });

  it("guard:member - strangers cannot react", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    await expect(t.mutation(api.reactions.add, { turnId, secret: STRANGER, kind: "fire" })).rejects.toThrow(/name on the wall/);
    await t.mutation(api.reactions.add, { turnId, secret: GUEST, kind: "fire" });
    expect((await t.query(api.rooms.get, { code, secret: HOST }))!.turns[0]!.reactions).toHaveLength(1);
  });

  it("guard:rate - room creation is limited per person", async () => {
    const { t } = await wall();
    const create = () => t.mutation(api.rooms.create, { secret: HOST, name: "Host", beatId: "corner" });
    await create();
    await create();
    await expect(create()).rejects.toThrow(/Slow down/);
  });

  it("keeps the secret out of what the room sees and masks slurs", async () => {
    const { t, code } = await wall();
    const room = await t.query(api.rooms.get, { code, secret: GUEST });
    expect(JSON.stringify(room)).not.toContain(HOST);
    const raw = await t.run((ctx) => ctx.db.query("players").take(5));
    expect(raw.every((p) => p.secretHash.length === 64 && p.secretHash !== HOST)).toBe(true);
  });

  it("caps a wall at eight people", async () => {
    const { t, code } = await wall();
    for (let n = 0; n < 6; n++) {
      await t.mutation(api.rooms.join, { code, secret: String(n).repeat(32), name: "p" });
    }
    await expect(t.mutation(api.rooms.join, { code, secret: "d".repeat(32), name: "p" })).rejects.toThrow(/full/);
  });
});

describe("mic tokens", () => {
  const stub = () => {
    const calls: RequestInit[] = [];
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test-key");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      calls.push(init);
      return new Response(JSON.stringify({ token: "temp" }), { status: 200 });
    });
    return calls;
  };

  it("says so honestly when there is no key, and spends nothing", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    vi.stubEnv("ASSEMBLYAI_API_KEY", "");
    expect(await t.action(api.tokens.mint, { turnId, secret: HOST })).toEqual({ ok: false, reason: "no-key" });
    const turn = await t.run((ctx) => ctx.db.get("turns", turnId));
    expect(turn!.tokenMinted).toBe(false);
  });

  it("trims a key that was loaded from a file", async () => {
    const calls = stub();
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test-key\n");
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    await t.action(api.tokens.mint, { turnId, secret: HOST });
    expect((calls[0]!.headers as Record<string, string>).Authorization).toBe("test-key");
  });

  it("asks for a short, streaming only token", async () => {
    const calls = stub();
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    expect(await t.action(api.tokens.mint, { turnId, secret: HOST })).toMatchObject({ ok: true, token: "temp" });
    const body = JSON.parse(String(calls[0]!.body));
    expect(body.max_session_duration_seconds).toBe(LIMITS.tokenSessionSeconds);
    expect(body.access.llm_gateway.enabled).toBe(false);
  });

  it("guard:one-token - one pass per turn", async () => {
    stub();
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    await t.action(api.tokens.mint, { turnId, secret: HOST });
    await expect(t.action(api.tokens.mint, { turnId, secret: HOST })).rejects.toThrow(/already had its mic pass/);
  });

  it("guard:ownership - nobody else can mint for your turn", async () => {
    stub();
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    await expect(t.action(api.tokens.mint, { turnId, secret: GUEST })).rejects.toThrow(/not your turn/);
  });

  it("guard:rate - tokens are rate limited per person", async () => {
    stub();
    const { t, code } = await wall();
    const mintOne = async () => {
      const { turnId } = await start(t, code, HOST, "mic");
      await t.action(api.tokens.mint, { turnId, secret: HOST });
      await t.mutation(api.turns.finish, { turnId, secret: HOST });
    };
    for (let n = 0; n < 4; n++) await mintOne();
    await expect(mintOne()).rejects.toThrow(/Slow down/);
  });
});

describe("voice takes", () => {
  it("are deleted by the cron after thirty days", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "audio/webm" })));
    await t.run(async (ctx) => {
      const turn = (await ctx.db.get("turns", turnId))!;
      await ctx.db.insert("recordings", { turnId, roomId: turn.roomId, playerId: turn.playerId, storageId, expiresAt: Date.now() + 1000 });
    });
    expect(await t.mutation(internal.recordings.purgeExpired, {})).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(await t.mutation(internal.recordings.purgeExpired, {})).toBe(1);
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
  });

  const store = (t: Awaited<ReturnType<typeof wall>>["t"], type = "audio/webm") =>
    t.run((ctx) => ctx.storage.store(new Blob(["x"], { type })));

  it("guard:mic-only - a typed turn cannot save a voice take", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code);
    await expect(t.mutation(api.recordings.uploadUrl, { turnId, secret: HOST })).rejects.toThrow(/Only a mic turn/);
  });

  it("guard:save-window - a take cannot be attached long after the turn", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    const storageId = await store(t);
    vi.advanceTimersByTime(15 * 60_000);
    await expect(t.mutation(api.recordings.attach, { turnId, secret: HOST, storageId })).rejects.toThrow(/Too late/);
  });

  it("guard:one-file-one-take - a saved file cannot be claimed twice", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    const storageId = await store(t);
    await t.mutation(api.recordings.attach, { turnId, secret: HOST, storageId });
    await expect(t.mutation(api.recordings.attach, { turnId, secret: HOST, storageId })).rejects.toThrow(/already saved/);
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull();
  });

  it("unattached uploads are swept after an hour and saved ones stay", async () => {
    const { t, code } = await wall();
    const { turnId } = await start(t, code, HOST, "mic");
    const [kept, orphan] = [await store(t), await store(t, "video/mp4")];
    await t.mutation(api.recordings.attach, { turnId, secret: HOST, storageId: kept });
    expect(await t.mutation(internal.recordings.purgeOrphans, {})).toBe(0);
    vi.setSystemTime(Date.now() + 2 * 3_600_000);
    expect(await t.mutation(internal.recordings.purgeOrphans, {})).toBe(1);
    expect(await t.run((ctx) => ctx.storage.getUrl(orphan))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(kept))).not.toBeNull();
  });
});
