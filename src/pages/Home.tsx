import { PosterCanvas } from "../poster/PosterCanvas";
import { useSampleTurn } from "./Watch";

export function Home({ onStart, starting, error }: { onStart: () => void; starting: boolean; error: string | null }) {
  const sample = useSampleTurn();
  return (
    <main className="home">
      <section className="rail">
        <h1 className="masthead">
          <span>Bars</span> <span>on the</span> <span>wall</span>
        </h1>
        <p className="lede">
          Rap four bars. Every word gets pasted up as you say it. Then pass the mic.
        </p>
        <div className="actions">
          <button className="strip strip-white" onClick={(e) => {
              if (sample.phase === "playing") return sample.stop();
              sample.play();
              const stage = e.currentTarget.closest("main")?.querySelector(".stage");
              if (window.innerWidth <= 860) stage?.scrollIntoView({ behavior: "smooth" });
            }}>
            {sample.phase === "playing" ? "Stop" : "Watch a turn"}
          </button>
          <button className="strip strip-hot" onClick={onStart} disabled={starting}>
            {starting ? "Pasting up a wall..." : "Take the wall"}
          </button>
        </div>
        {error && <p className="problem" role="alert">{error}</p>}
        <ul className="small">
          <li>No sign-in. No mic needed to watch.</li>
          <li>Your wall is private to whoever has the link.</li>
          <li>Sound starts when you press.</li>
        </ul>
      </section>
      <section className="stage">
        <PosterCanvas model={sample.model} clock={sample.clock} />
      </section>
    </main>
  );
}
