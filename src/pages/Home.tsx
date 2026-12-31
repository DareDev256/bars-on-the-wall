import { useState } from "react";
import { CrowdBar } from "../battle/CrowdBar";
import { Duel } from "../battle/Duel";
import { useSampleBattle } from "../battle/useSampleBattle";
import { PosterCanvas } from "../poster/PosterCanvas";
import { useSampleTurn } from "./Watch";

interface Props {
  onBattle: () => void;
  onStart: () => void;
  starting: boolean;
  error: string | null;
}

export function Home({ onBattle, onStart, starting, error }: Props) {
  const turn = useSampleTurn();
  const battle = useSampleBattle();
  const [show, setShow] = useState<"posters" | "battle" | "turn">("posters");

  const watchBattle = () => {
    turn.stop();
    battle.play();
    setShow("battle");
    window.scrollTo(0, 0);
  };

  if (show === "battle") {
    return (
      <main className="ring">
        <header className="ring-head">
          <p className="mini-mast">Sample <em>battle</em></p>
          <div className="actions">
            {battle.playing ? (
              <button className="strip strip-white strip-sm" onClick={battle.stop}>Skip to the end</button>
            ) : (
              <>
                <button className="strip strip-hot strip-sm" onClick={onBattle}>Start a battle</button>
                <button className="strip strip-white strip-sm" onClick={battle.play}>Run it back</button>
              </>
            )}
            <button className="strip strip-ghost strip-sm" onClick={() => { battle.stop(); setShow("posters"); }}>Back</button>
          </div>
        </header>
        <Duel models={battle.models} clock={battle.clock} focus={battle.focus} />
        <CrowdBar names={battle.names} votes={battle.votes}>{battle.line} <small>Sample votes.</small></CrowdBar>
      </main>
    );
  }

  return (
    <main className="home">
      <section className="rail">
        <h1 className="masthead">
          <span>Bars</span> <span>on the</span> <span>wall</span>
        </h1>
        <p className="lede">
          Two rappers, one beat, four bars each. The crowd votes by phone. The loser gets pasted over.
        </p>
        <div className="actions">
          <button className="strip strip-white" onClick={watchBattle}>Watch a battle</button>
          <button className="strip strip-hot" onClick={onBattle}>Start a battle</button>
        </div>
        <div className="actions actions-solo">
          <p>No rival? Rap a wall, pass the mic.</p>
          <button className="strip strip-ghost strip-sm" onClick={(e) => {
              if (turn.phase === "playing") return turn.stop();
              setShow("turn");
              turn.play();
              const stage = e.currentTarget.closest("main")?.querySelector(".stage");
              if (window.innerWidth <= 860) stage?.scrollIntoView({ behavior: "smooth" });
            }}>
            {turn.phase === "playing" ? "Stop" : "Watch a turn"}
          </button>
          <button className="strip strip-ghost strip-sm" onClick={onStart} disabled={starting}>
            {starting ? "Pasting up a wall..." : "Take the wall"}
          </button>
        </div>
        {error && <p className="problem" role="alert">{error}</p>}
        <ul className="small">
          <li>No sign-in. No mic needed to watch.</li>
          <li>Private to whoever has the link.</li>
          <li>Sound starts when you press.</li>
        </ul>
      </section>
      <section className={show === "turn" ? "stage" : "stage stage-pair"}>
        {show === "turn" ? (
          <PosterCanvas model={turn.model} clock={turn.clock} />
        ) : (
          <Duel models={battle.models} clock={battle.clock} />
        )}
      </section>
    </main>
  );
}
