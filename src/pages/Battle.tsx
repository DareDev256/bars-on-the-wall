import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { BEATS, beatMs } from "../../shared/beats";
import { LIMITS } from "../../shared/limits";
import { audio, pasteSound, playBeat } from "../audio/beat";
import { LABEL, TINT, other, pasteOver, resultText, type Side } from "../battle/corners";
import { CrowdBar } from "../battle/CrowdBar";
import { BigWords, VoteButtons } from "../battle/CrowdView";
import { Duel } from "../battle/Duel";
import { errorText, saveTag, secret, tag } from "../id";
import { PosterCanvas } from "../poster/PosterCanvas";
import { exportPoster, type PosterModel } from "../poster/render";
import { savePng } from "../poster/save";
import { LivePanel, RapPanel, useBars } from "../turn/RapPanel";
import { useDriver } from "../turn/useDriver";
import { usePresenceBeat } from "../turn/usePresence";
import { useSheet } from "../turn/useSheet";
import { PassPanel } from "./PassPanel";

const clock = () => performance.now();
const keyFromLink = () => /^#rival=([a-z0-9]{8,24})$/.exec(location.hash)?.[1] ?? null;

/** Room for two posters side by side. */
function useWide() {
  const [wide, setWide] = useState(() => matchMedia("(min-width: 981px)").matches);
  useEffect(() => {
    const query = matchMedia("(min-width: 981px)");
    const changed = () => setWide(query.matches);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  return wide;
}

const minutes = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Battle({ code, go }: { code: string; go: (to: string) => void }) {
  const battle = useQuery(api.battles.get, { code });
  const mine = useQuery(api.battles.mine, { code, secret: secret() });
  const config = useQuery(api.config.get);
  const takeCorner = useMutation(api.battles.takeCorner);
  const castVote = useMutation(api.battles.vote);
  const driver = useDriver(code);
  const bars = useBars(driver, battle?.beatId ?? "subway");
  const wide = useWide();

  const me = mine?.side ?? null;
  // The crowd only needs the server's clock. Rappers also show as here or away.
  const offset = usePresenceBeat(code, Boolean(battle && mine), me ? 10_000 : 60_000);
  const [rivalKey] = useState(keyFromLink);
  const [name, setName] = useState(tag);
  const [sound, setSound] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const live = driver.live;
  const sheets = {
    a: useSheet(battle?.a?.verse ?? null, me === "a" ? live : null),
    b: useSheet(battle?.b?.verse ?? null, me === "b" ? live : null),
  };
  const up = battle?.up ?? null;
  const verse = up ? (battle?.[up]?.verse ?? null) : null;
  const running = Boolean(verse && verse.state !== "inked");
  const ticking = Boolean(live || running || (battle && ["first", "second", "voting"].includes(battle.state)));

  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setTick((n) => n + 1), live || running ? 80 : 250);
    return () => clearInterval(id);
  }, [ticking, Boolean(live), running]);

  // Everyone else hears the same beat, lined up on the server clock.
  const hears = sound || Boolean(me);
  const listening = running && up !== me && hears && verse ? verse.id : null;
  useEffect(() => {
    if (!listening || !verse) return;
    const heard = playBeat(BEATS[verse.beatId], Date.now() + offset.current - verse.startsAt);
    return () => heard.stop();
  }, [listening]);

  // The paste-over only moves for people who were here before the result.
  const sawItOpen = useRef(false);
  const pastedAt = useRef<number | undefined>(undefined);
  const decided = battle?.result ?? null;
  if (battle && battle.state !== "done") sawItOpen.current = true;
  if (decided && sawItOpen.current && pastedAt.current === undefined) pastedAt.current = performance.now() + 350;
  useEffect(() => {
    if (!decided || decided === "tie" || pastedAt.current === undefined || !hears) return;
    const id = setTimeout(pasteSound, Math.max(0, pastedAt.current - performance.now()));
    return () => clearTimeout(id);
  }, [decided]);

  if (battle === undefined || mine === undefined) return <p className="loading">Finding the battle...</p>;
  if (battle === null || mine === null || !battle.a) {
    return (
      <main className="loading">
        <p>That battle is gone or the link is wrong.</p>
        <button className="strip strip-white" onClick={() => go("/")}>Back to the start</button>
      </main>
    );
  }

  const beat = BEATS[battle.beatId];
  const names: Record<Side, string> = { a: battle.a.name, b: battle.b?.name ?? "Open corner" };
  const serverNow = Date.now() + offset.current;
  const untilDrop = live ? -live.transport.now() : verse && running ? verse.startsAt - serverNow : 0;
  const countdown = untilDrop > 0 ? Math.min(4, Math.ceil(untilDrop / beatMs(beat))) : null;
  const paste = pasteOver(decided, names, battle.votes, pastedAt.current);
  const voteLeft = battle.voteEndsAt ? Math.max(0, Math.ceil((battle.voteEndsAt - serverNow) / 1000)) : 0;
  const voteOpen = battle.state === "voting" && voteLeft > 0;
  const myVerse = Boolean(me && me === up);
  const canRap = myVerse && !live && !running;
  const canTakeCorner = Boolean(rivalKey && !me && !battle.b);

  const poster = (side: Side): PosterModel => ({
    ...sheets[side],
    by: names[side],
    turn: side === "a" ? 1 : 2,
    label: LABEL[side],
    tint: TINT[side],
    beatName: beat.name,
    bpm: beat.bpm,
    sample: false,
    countdown: side === up ? countdown : null,
    idle: side === "b" && !battle.b ? "Who|wants|it?" : side === up ? "Up|now." : side === "a" ? "First|up." : "Next|up.",
    over: paste?.loser === side ? paste.over : undefined,
  });
  const models = { a: poster("a"), b: poster("b") };

  const act = async (work: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(errorText(e));
    }
  };
  const vote = (side: Side) => act(() => castVote({ code, secret: secret(), side }));
  const save = () => act(async () => savePng(await exportPoster(models.a, models.b), "battle-night.png"));
  const enter = () =>
    act(async () => {
      audio();
      saveTag(name);
      await takeCorner({ code, secret: secret(), name, key: rivalKey ?? "" });
      // The key has done its job. Keep it out of screenshots and shared links.
      history.replaceState(null, "", `/b/${code}`);
    });

  const story =
    battle.state === "waiting"
      ? `${names.a} is in the red corner. Waiting for a rival.`
      : battle.state === "off"
        ? "Nobody took the mic in time. The battle is off."
        : battle.state === "voting"
          ? voteOpen ? `Who took it? ${voteLeft} seconds left to vote.` : "Counting the votes..."
          : battle.state === "done"
            ? resultText(decided ?? "tie", names, battle.votes)
            : running || live
              ? `${names[up!]} is on the mic.`
              : `${names[up!]} is up. ${minutes((battle.startBy ?? serverNow) - serverNow)} to start.`;

  const error = problem ?? driver.problem;
  const mast = (
    <a className="mini-mast" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}>Battle <em>night</em></a>
  );
  const listen = !hears && battle.state !== "done" && battle.state !== "off" && (
    <button className="strip strip-ghost strip-sm" onClick={() => { audio(); setSound(true); }}>Hear the beat</button>
  );
  const after = (
    <div className="after">
      {battle.state === "done" && <button className="strip strip-white strip-sm" onClick={() => void save()}>Save the poster</button>}
      <button className="strip strip-ghost strip-sm" onClick={() => go("/battle")}>Start another battle</button>
    </div>
  );
  const over = battle.state === "done" || battle.state === "off";

  if (!me && !wide && !canTakeCorner) {
    const loser = paste?.loser;
    return (
      <main className="crowd" data-state={battle.state}>
        <header className="crowd-head">{mast}{listen}</header>
        {error && <p className="problem" role="alert">{error}</p>}
        {!over && (
          <>
            {up && running && verse ? (
              <BigWords words={verse.words} by={names[up]} side={up} countdown={countdown} />
            ) : (
              <section className="big big-note"><p className="status" role="status">{story}</p></section>
            )}
            {voteOpen && mine.vote && <p className="note">You can change your vote until the time is up.</p>}
            {!voteOpen && battle.state !== "voting" && <p className="note">Voting opens when both verses are on the wall.</p>}
            <VoteButtons names={names} open={voteOpen} picked={mine.vote} onVote={(side) => void vote(side)} />
          </>
        )}
        {over && (
          <>
            <p className="status" role="status">{story}</p>
            {battle.state === "done" && (loser ? (
              <PosterCanvas model={models[loser]} clock={clock} />
            ) : (
              <Duel models={models} clock={clock} />
            ))}
            {after}
          </>
        )}
      </main>
    );
  }

  return (
    <main className="ring" data-state={battle.state}>
      <header className="ring-head">
        {mast}
        <p className="crew-line">{beat.name}, {beat.bpm} BPM</p>
      </header>
      <Duel models={models} clock={clock} lead={up ?? paste?.loser}>
        {error && <p className="problem" role="alert">{error}</p>}
        {canTakeCorner && (
          <form className="corner-form" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
            <p className="status">{names.a} called you out.</p>
            <label htmlFor="tag">Your name on the poster</label>
            <input id="tag" value={name} maxLength={LIMITS.maxNameLength} onChange={(e) => setName(e.target.value)} />
            <button className="strip strip-hot">Take the blue corner</button>
          </form>
        )}
        {me === "a" && battle.state === "waiting" && mine.rivalKey && (
          <PassPanel
            url={`${location.origin}/b/${code}#rival=${mine.rivalKey}`}
            title="1. Send your rival this"
            what="the blue corner"
            testId="rival-link"
            note="Whoever opens it first gets the blue corner."
          />
        )}
        {live && <LivePanel driver={driver} live={live} counting={countdown !== null} />}
        {canRap && (
          <RapPanel
            driver={driver}
            bars={bars}
            micOff={config?.micReady === false}
            status={mine.goes ? "One more go." : up === "a" ? "You go first." : `Answer ${names.a}.`}
          >
            <p className="note">{minutes((battle.startBy ?? serverNow) - serverNow)} left to start.</p>
          </RapPanel>
        )}
        {me && !live && !canRap && !over && battle.state !== "waiting" && (
          <p className="status">
            {battle.state === "voting" ? "Out of your hands. The crowd is voting." : `${names[other(me)]} has the mic.`}
          </p>
        )}
        {over ? after : (!me || !(live || canRap)) && !canTakeCorner && (
          <PassPanel
            url={`${location.origin}/b/${code}`}
            title={me === "a" && battle.state === "waiting" ? "2. Show the crowd this" : "Scan to watch and vote"}
            what="the crowd view"
            testId="crowd-link"
            note="Anyone with this link can watch and vote. It does not open a corner."
          />
        )}
        {listen}
      </Duel>
      <CrowdBar
        names={names}
        votes={battle.votes}
        picked={mine.vote}
        onVote={!me && voteOpen ? (side) => void vote(side) : undefined}
      >
        {story}
      </CrowdBar>
    </main>
  );
}
