import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { BEATS, BEAT_IDS, beatMs, type BeatId } from "../../shared/beats";
import { LIMITS } from "../../shared/limits";
import { explain, toBars, type TimedWord } from "../../shared/verse";
import { playBeat, audio, type Transport } from "../audio/beat";
import { errorText, saveTag, secret, tag } from "../id";
import { PosterCanvas } from "../poster/PosterCanvas";
import { exportPoster, type PosterModel } from "../poster/render";
import { useDriver } from "../turn/useDriver";
import { PassPanel } from "./PassPanel";

type RoomData = NonNullable<FunctionReturnType<typeof api.rooms.get>>;
type Turn = RoomData["turns"][number];

const STAMPS = { fire: "FIRE", sheesh: "SHEESH", again: "RUN IT BACK" } as const;
type Kind = keyof typeof STAMPS;

/** Keeps presence alive and measures how far this clock is from the server's. */
function usePresenceBeat(code: string, joined: boolean) {
  const beat = useMutation(api.rooms.beat);
  const leave = useMutation(api.rooms.leave);
  const offset = useRef(0);
  useEffect(() => {
    if (!joined) return;
    const sessionId = crypto.randomUUID();
    let token: string | null = null;
    const ping = async () => {
      const sent = Date.now();
      try {
        const res = await beat({ code, secret: secret(), sessionId });
        offset.current = res.serverNow - (sent + Date.now()) / 2;
        token = res.sessionToken;
      } catch {
        /* the next beat tries again */
      }
    };
    void ping();
    const id = setInterval(() => void ping(), 10_000);
    const bye = () => {
      if (token) void leave({ sessionToken: token });
    };
    window.addEventListener("pagehide", bye);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", bye);
      bye();
    };
  }, [code, joined, beat, leave]);
  return offset;
}

export function Room({ code, goHome }: { code: string; goHome: () => void }) {
  const room = useQuery(api.rooms.get, { code, secret: secret() });
  const join = useMutation(api.rooms.join);
  const pass = useMutation(api.rooms.pass);
  const react = useMutation(api.reactions.add);
  const removeTake = useMutation(api.recordings.remove);
  const driver = useDriver(code);
  const offset = usePresenceBeat(code, Boolean(room?.me));
  const config = useQuery(api.config.get);

  const [name, setName] = useState(tag);
  const [beatId, setBeatId] = useState<BeatId | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [keepVoice, setKeepVoice] = useState(false);
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const landed = useRef(new Map<string, number>());
  const inkedAt = useRef(new Map<string, number>());
  const openWhenLoaded = useRef(new Set<string>());
  const seenReactions = useRef<Set<string> | null>(null);
  const [stamps, setStamps] = useState<{ id: string; kind: Kind; x: number; y: number; r: number }[]>([]);

  const me = room?.players.find((p) => p.id === room.me) ?? null;
  const latest = room?.turns[0] ?? null;
  const live = driver.live;
  const turn: Turn | null = (viewing !== null && room?.turns.find((t) => t.n === viewing)) || latest;
  const busy = room?.state === "countin" || room?.state === "rapping";
  const holder = room?.players.find((p) => p.id === room.micPlayerId) ?? null;
  const iHold = Boolean(me && holder?.id === me.id);
  const free = !holder || (!holder.online && !iHold);
  // My own turn is over here, but the server has not heard it yet (no connection).
  const cutOff = Boolean(busy && !live && latest?.mine && driver.draft);
  const canRap = Boolean(me && !live && (!busy || cutOff) && (iHold || free));
  const chosenBeat = beatId ?? room?.beatId ?? "subway";

  // Words from a turn that could not finish go back in the box. Never over typed ones.
  useEffect(() => {
    if (!driver.draft) return;
    const { text: kept } = driver.draft;
    setText((typed) => (typed.trim() ? typed : kept));
    setTyping(true);
  }, [driver.draft]);

  // A new turn always takes the wall.
  useEffect(() => setViewing(null), [latest?.id]);

  // Countdown, tap counter and mic meter need their own heartbeat.
  useEffect(() => {
    if (!busy && !live) return;
    const id = setInterval(() => setTick((t) => t + 1), 80);
    return () => clearInterval(id);
  }, [busy, live]);

  // Spectators hear the same beat, lined up on the server clock.
  const spectating = useRef<Transport | null>(null);
  useEffect(() => {
    if (!sound || !latest || latest.state === "inked" || latest.mine) return;
    const b = BEATS[latest.beatId];
    spectating.current = playBeat(b, Date.now() + offset.current - latest.startsAt);
    return () => spectating.current?.stop();
  }, [sound, latest?.id, latest?.state === "inked"]);

  // Stamps only fly for reactions that arrive while you are looking.
  useEffect(() => {
    if (!room) return;
    const all = room.turns.flatMap((t) => t.reactions);
    if (!seenReactions.current) {
      seenReactions.current = new Set(all.map((r) => r.id));
      return;
    }
    const fresh = all.filter((r) => !seenReactions.current!.has(r.id));
    if (!fresh.length) return;
    fresh.forEach((r) => seenReactions.current!.add(r.id));
    const added = fresh.slice(0, 6).map((r) => ({
      id: r.id,
      kind: r.kind,
      x: 12 + Math.random() * 60,
      y: 25 + Math.random() * 55,
      r: Math.random() * 30 - 15,
    }));
    setStamps((s) => [...s.slice(-8), ...added]);
    setTimeout(() => setStamps((s) => s.filter((x) => !added.some((a) => a.id === x.id))), 3200);
  }, [room]);

  const source = live && viewing === null ? live : null;
  // Typed lines are known before they land, so the sheet is set once, up front.
  const script = source ? source.script : (turn?.script ?? null);
  const said: TimedWord[] = useMemo(() => {
    return source?.words ?? turn?.words ?? [];
  }, [source, turn]);
  const words: TimedWord[] = useMemo(() => {
    if (!script) return said;
    const byIndex = new Map(said.map((w) => [w.i, w]));
    return script
      .flatMap((line, bar) => line.map((text) => ({ text, bar })))
      .map((w, i) => ({ i, t: byIndex.get(i)?.t ?? 0, ...w }));
  }, [script, said]);
  const down = new Set(said.map((w) => w.i));

  const key = turn?.id ?? source?.turnId ?? "none";
  const now = performance.now();
  if (turn && turn.state !== "inked") openWhenLoaded.current.add(turn.id);
  const animate = openWhenLoaded.current.has(key);
  const landAt = animate
    ? words.map((w) => {
        // Not said yet: its place is held and nothing is printed there.
        if (script && !down.has(w.i)) return Infinity;
        const k = `${key}:${w.i}`;
        if (!landed.current.has(k)) landed.current.set(k, now);
        return landed.current.get(k)!;
      })
    : undefined;
  if (turn?.state === "inked" && animate && !inkedAt.current.has(key)) inkedAt.current.set(key, now);

  const beat = BEATS[turn && (busy || !canRap) ? turn.beatId : chosenBeat];
  const serverNow = Date.now() + offset.current;
  const untilDrop = live ? -live.transport.now() : latest && busy ? latest.startsAt - serverNow : 0;
  const countdown = (busy || live) && untilDrop > 0 ? Math.min(4, Math.ceil(untilDrop / beatMs(beat))) : null;

  const model: PosterModel = {
    words,
    key,
    landAt,
    reserve: Boolean(script),
    by: turn?.by ?? (iHold ? "Your wall" : (holder?.name ?? "Open mic")),
    turn: turn?.n ?? 1,
    beatName: beat.name,
    bpm: beat.bpm,
    sample: false,
    footer: turn?.state === "inked" && turn.stats ? explain(turn.stats, turn.mode) : null,
    footerAt: inkedAt.current.get(key),
    countdown,
    idle: turn ? undefined : iHold ? "Four|bars.|Go." : "Waiting|on the|mic.",
  };

  if (room === undefined) return <p className="loading">Finding your wall...</p>;
  if (room === null) {
    return (
      <main className="loading">
        <p>That wall is gone or the link is wrong.</p>
        <button className="strip strip-white" onClick={goHome}>Back to the start</button>
      </main>
    );
  }

  const act = async (work: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(errorText(e));
    }
  };

  const getOn = () =>
    act(async () => {
      audio();
      setSound(true);
      saveTag(name);
      await join({ code, secret: secret(), name });
    });

  const bars = toBars(text).filter((b) => b.length);
  const typedWords = bars.reduce((n, b) => n + b.length, 0);

  const rap = (mode: "mic" | "tap" | "auto") => {
    audio();
    setViewing(null);
    if (mode === "mic") void driver.start(chosenBeat, { mode, keep: keepVoice });
    else if (typedWords) {
      const plan = { mode, bars: bars.map((b) => b.map((w) => w.slice(0, LIMITS.maxWordLength))) };
      // The lines leave the box only once their turn is really running.
      void driver.start(chosenBeat, plan).then((started) => {
        if (!started) return;
        setTyping(false);
        setText("");
      });
    }
  };

  const save = () =>
    act(async () => {
      const blob = await exportPoster(model);
      const file = new File([blob], `bars-on-the-wall-turn-${model.turn}.png`, { type: "image/png" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch(() => {});
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    });

  const micOff = config?.micReady === false;
  const showTyped = typing || driver.micBlocked || micOff;
  const nextTap = live?.mode === "tap" ? live.toTap[live.tapped] : undefined;
  const error = problem ?? driver.problem;

  return (
    <main className="room" data-state={room.state}>
      <aside className="rail rail-left">
        <a className="mini-mast" href="/" onClick={(e) => { e.preventDefault(); goHome(); }}>
          Bars <em>on the</em> wall
        </a>

        <ul className="crew" aria-label="On this wall">
          {room.players.map((p) => (
            <li key={p.id} className={p.online ? "" : "away"} data-testid="player">
              <span>{p.name}{p.id === room.me ? " (you)" : ""}</span>
              <small>{p.id === room.micPlayerId ? "has the mic" : p.online ? "here" : "away"}</small>
            </li>
          ))}
        </ul>

        <section className="controls" aria-live="polite">
          {/* First, or it sits below the fold when the typing box is open. */}
          {error && <p className="problem" role="alert">{error}</p>}
          {!room.me && (
            <form onSubmit={(e) => { e.preventDefault(); void getOn(); }}>
              <label htmlFor="tag">Your name on the wall</label>
              <input id="tag" value={name} maxLength={LIMITS.maxNameLength} onChange={(e) => setName(e.target.value)} />
              <button className="strip strip-hot">Get on the wall</button>
            </form>
          )}

          {live && (
            <div className="live">
              <p className="status">
                {live.ending ? "Pasting it up..." : countdown !== null ? "Count in..." : live.mode === "mic" ? "Rap. We are listening." : live.mode === "tap" ? "Tap each word on the beat." : "Pasting your bars."}
              </p>
              {live.mode === "mic" && (
                <div className="meter" aria-hidden="true"><i style={{ width: `${Math.round(driver.level() * 100)}%` }} /></div>
              )}
              {live.mode === "tap" && (
                <button className="tap" onPointerDown={driver.tap} onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); driver.tap(); } }} autoFocus>
                  {nextTap ?? "Done"}
                </button>
              )}
              {!live.ending && <button className="strip strip-ghost strip-sm" onClick={driver.stop}>End my turn</button>}
            </div>
          )}

          {!live && busy && !cutOff && <p className="status">{latest?.by} is rapping. Words land as they are said.</p>}

          {!live && latest?.state === "inked" && (
            <div className="after">
              {iHold && room.state === "inked" && (
                <button className="strip strip-yellow" onClick={() => act(() => pass({ code, secret: secret() }))}>Pass the mic</button>
              )}
              <button className="strip strip-white strip-sm" onClick={() => void save()}>Save the poster</button>
              {driver.take && driver.take.turnId === latest.id && (
                <button className="strip strip-ghost strip-sm" onClick={() => void driver.keepTake()}>Keep my voice on the wall, 30 days</button>
              )}
            </div>
          )}

          {turn?.audioUrl && (
            <div className="take">
              <audio controls preload="none" src={turn.audioUrl} />
              {turn.mine && (
                <button className="strip strip-ghost strip-sm" onClick={() => act(() => removeTake({ turnId: turn.id, secret: secret() }))}>Delete my voice</button>
              )}
            </div>
          )}

          {canRap && (
            <div className="my-turn">
              <p className="status">{latest ? "Your turn. Answer that." : "You have the mic."}</p>
              <div className="beats" role="radiogroup" aria-label="Pick a beat">
                {BEAT_IDS.map((id) => (
                  <button key={id} role="radio" aria-checked={id === chosenBeat} className="beat-pick" onClick={() => setBeatId(id)}>
                    <b>{BEATS[id].name}</b>
                    <small>{BEATS[id].bpm} BPM, {BEATS[id].feel}</small>
                  </button>
                ))}
              </div>
              {!showTyped && (
                <>
                  <button className="mic" onClick={() => rap("mic")}><span>Rap it</span></button>
                  <p className="note">
                    Your voice goes to AssemblyAI to be turned into words. On our free plan they may keep it and use it to
                    improve their models. Typing sends no audio.
                  </p>
                  <label className="check">
                    <input type="checkbox" checked={keepVoice} onChange={(e) => setKeepVoice(e.target.checked)} />
                    Record my take so I can choose to save it
                  </label>
                  <button className="strip strip-ghost strip-sm" onClick={() => setTyping(true)}>No mic? Type it</button>
                </>
              )}
              {showTyped && (
                <form onSubmit={(e) => { e.preventDefault(); rap("auto"); }}>
                  {micOff && <p className="note">Live transcription is not switched on for this wall yet, so type your bars.</p>}
                  <label htmlFor="bars">Four bars, one per line</label>
                  <textarea id="bars" rows={4} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} placeholder={"Line one\nLine two\nLine three\nLine four"} />
                  <button className="strip strip-hot strip-sm" disabled={!typedWords}>Drop it on the beat</button>
                  <button type="button" className="strip strip-white strip-sm" disabled={!typedWords} onClick={() => rap("tap")}>Tap it in</button>
                  {!micOff && (
                    <button type="button" className="strip strip-ghost strip-sm" onClick={() => { driver.allowMic(); setTyping(false); }}>
                      {driver.micBlocked ? "Try the mic again" : "Use the mic"}
                    </button>
                  )}
                </form>
              )}
            </div>
          )}

          {!live && !busy && me && !canRap && (
            <p className="status">{holder?.name} has the mic. Stay put, you will see it land.</p>
          )}
        </section>
      </aside>

      <section className="stage">
        <div className="sheet-wrap">
          <PosterCanvas model={model} clock={() => performance.now()} />
          {stamps.map((s) => (
            <span key={s.id} className={`stamp stamp-${s.kind}`} style={{ left: `${s.x}%`, top: `${s.y}%`, rotate: `${s.r}deg` }} data-testid="stamp">
              {STAMPS[s.kind]}
            </span>
          ))}
        </div>
      </section>

      <aside className="rail rail-right">
        {room.me && turn && (
          <div className="reactions">
            {(Object.keys(STAMPS) as Kind[]).map((kind) => (
              <button key={kind} className={`react react-${kind}`} onClick={() => act(() => react({ turnId: turn.id, secret: secret(), kind }))}>
                {STAMPS[kind]}
                <small>{turn.reactions.filter((r) => r.kind === kind).length || ""}</small>
              </button>
            ))}
          </div>
        )}
        <PassPanel code={code} />
        {!sound && !live && (
          <button className="strip strip-ghost strip-sm" onClick={() => { audio(); setSound(true); }}>Hear the beat</button>
        )}
        {room.turns.length > 1 && (
          <nav className="past" aria-label="Earlier turns">
            <h2>On this wall</h2>
            {room.turns.map((t) => (
              <button key={t.id} aria-current={t.id === turn?.id} onClick={() => setViewing(t.n)}>
                Turn {t.n}, {t.by}
              </button>
            ))}
          </nav>
        )}
      </aside>
    </main>
  );
}
