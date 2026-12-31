import { BEATS, BEAT_IDS, type BeatId } from "../../shared/beats";

export function BeatPicker({ chosen, onPick }: { chosen: BeatId; onPick: (id: BeatId) => void }) {
  return (
    <div className="beats" role="radiogroup" aria-label="Pick a beat">
      {BEAT_IDS.map((id) => (
        <button key={id} type="button" role="radio" aria-checked={id === chosen} className="beat-pick" onClick={() => onPick(id)}>
          <b>{BEATS[id].name}</b>
          <small>{BEATS[id].bpm} BPM, {BEATS[id].feel}</small>
        </button>
      ))}
    </div>
  );
}
