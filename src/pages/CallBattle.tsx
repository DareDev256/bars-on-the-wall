import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { BEATS, type BeatId } from "../../shared/beats";
import { LIMITS } from "../../shared/limits";
import { audio } from "../audio/beat";
import { LABEL, TINT } from "../battle/corners";
import { errorText, saveTag, secret, tag } from "../id";
import { PosterCanvas } from "../poster/PosterCanvas";
import { BeatPicker } from "../turn/BeatPicker";

const still = () => 1e12;

/** Name and beat first: both are printed on the posters. */
export function CallBattle({ go }: { go: (to: string) => void }) {
  const create = useMutation(api.battles.create);
  const [name, setName] = useState(tag);
  const [beatId, setBeatId] = useState<BeatId>("subway");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const call = async () => {
    audio();
    setBusy(true);
    setProblem(null);
    try {
      saveTag(name);
      const { code } = await create({ secret: secret(), name, beatId });
      go(`/b/${code}`);
    } catch (e) {
      setProblem(errorText(e));
      setBusy(false);
    }
  };

  const beat = BEATS[beatId];
  return (
    <main className="calling">
      <form onSubmit={(e) => { e.preventDefault(); void call(); }}>
        <a className="mini-mast" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}>Bars <em>on the</em> wall</a>
        <h1 className="status">Call a battle</h1>
        <p className="note">You get the red corner and go first. Your rival answers on the same beat.</p>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <label htmlFor="tag">Your name on the poster</label>
        <input id="tag" value={name} maxLength={LIMITS.maxNameLength} onChange={(e) => setName(e.target.value)} />
        <BeatPicker chosen={beatId} onPick={setBeatId} />
        <button className="strip strip-hot" disabled={busy}>{busy ? "Pasting it up..." : "Put my name up"}</button>
      </form>
      <PosterCanvas
        clock={still}
        model={{
          words: [],
          reserve: false,
          by: name.trim() || "No Name",
          turn: 1,
          label: LABEL.a,
          tint: TINT.a,
          beatName: beat.name,
          bpm: beat.bpm,
          sample: false,
          footer: null,
          idle: "Who|wants|it?",
        }}
      />
    </main>
  );
}
