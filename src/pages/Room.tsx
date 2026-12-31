import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { BEATS, beatMs, type BeatId } from "../../shared/beats";
import { LIMITS } from "../../shared/limits";
import { playBeat, audio, type Transport } from "../audio/beat";
import { errorText, saveTag, secret, tag } from "../id";
import { PosterCanvas } from "../poster/PosterCanvas";
import { exportPoster, type PosterModel } from "../poster/render";
import { savePng } from "../poster/save";
import { BeatPicker } from "../turn/BeatPicker";
import { LivePanel, RapPanel, useBars } from "../turn/RapPanel";
import { useDriver } from "../turn/useDriver";
import { usePresenceBeat } from "../turn/usePresence";
import { useSheet } from "../turn/useSheet";
import { PassPanel } from "./PassPanel";

type RoomData = NonNullable<FunctionReturnType<typeof api.rooms.get>>;
type Turn = RoomData["turns"][number];

const STAMPS = { fire: "FIRE", sheesh: "SHEESH", again: "RUN IT BACK" } as const;
type Kind = keyof typeof STAMPS;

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
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [, setTick] = useState(0);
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
  const bars = useBars(driver, chosenBeat);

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
  const sheet = useSheet(turn, source);

  const beat = BEATS[turn && (busy || !canRap) ? turn.beatId : chosenBeat];
  const serverNow = Date.now() + offset.current;
  const untilDrop = live ? -live.transport.now() : latest && busy ? latest.startsAt - serverNow : 0;
  const countdown = (busy || live) && untilDrop > 0 ? Math.min(4, Math.ceil(untilDrop / beatMs(beat))) : null;

  const model: PosterModel = {
    ...sheet,
    by: turn?.by ?? (iHold ? "Your wall" : (holder?.name ?? "Open mic")),
    turn: turn?.n ?? 1,
    beatName: beat.name,
    bpm: beat.bpm,
    sample: false,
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

  const save = () =>
    act(async () => {
      const blob = await exportPoster(model);
      await savePng(blob, `bars-on-the-wall-turn-${model.turn}.png`);
    });

  const micOff = config?.micReady === false;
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

          {live && <LivePanel driver={driver} live={live} counting={countdown !== null} />}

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
            <RapPanel driver={driver} bars={bars} micOff={micOff} takes status={latest ? "Your turn. Answer that." : "You have the mic."} onRap={() => setViewing(null)}>
              <BeatPicker chosen={chosenBeat} onPick={setBeatId} />
            </RapPanel>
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
        <PassPanel url={`${location.origin}/r/${code}`} title="Bring someone in" what="this wall" note="Anyone with the link can see this wall and rap on it." />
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
