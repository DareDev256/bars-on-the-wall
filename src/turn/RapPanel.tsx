/** The rapper's controls: mic, typed bars or taps, then what shows while the turn runs. */
import { useEffect, useState, type ReactNode } from "react";
import type { BeatId } from "../../shared/beats";
import { LIMITS } from "../../shared/limits";
import { toBars } from "../../shared/verse";
import { audio } from "../audio/beat";
import type { Live, useDriver } from "./useDriver";

type Driver = ReturnType<typeof useDriver>;

/** The typing box. It lives above the panel so lines outlast the panel itself. */
export function useBars(driver: Driver, beatId: BeatId) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [keepVoice, setKeepVoice] = useState(false);

  // Words from a turn that could not finish go back in the box. Never over typed ones.
  useEffect(() => {
    if (!driver.draft) return;
    const { text: kept } = driver.draft;
    setText((typed) => (typed.trim() ? typed : kept));
    setTyping(true);
  }, [driver.draft]);

  const bars = toBars(text).filter((b) => b.length);
  const typedWords = bars.reduce((n, b) => n + b.length, 0);

  const rap = (mode: "mic" | "tap" | "auto") => {
    audio();
    if (mode === "mic") void driver.start(beatId, { mode, keep: keepVoice });
    else if (typedWords) {
      const plan = { mode, bars: bars.map((b) => b.map((w) => w.slice(0, LIMITS.maxWordLength))) };
      // The lines leave the box only once their turn is really running.
      void driver.start(beatId, plan).then((started) => {
        if (!started) return;
        setTyping(false);
        setText("");
      });
    }
  };

  return { typing, setTyping, text, setText, keepVoice, setKeepVoice, typedWords, rap };
}

interface PanelProps {
  driver: Driver;
  bars: ReturnType<typeof useBars>;
  /** Live transcription has no key on this deployment. */
  micOff: boolean;
  status: string;
  /** Offer to record the take for saving. */
  takes?: boolean;
  onRap?: () => void;
  children?: ReactNode;
}

export function RapPanel({ driver, bars, micOff, status, takes = false, onRap, children }: PanelProps) {
  const showTyped = bars.typing || driver.micBlocked || micOff;
  const rap = (mode: "mic" | "tap" | "auto") => {
    onRap?.();
    bars.rap(mode);
  };
  return (
    <div className="my-turn">
      <p className="status">{status}</p>
      {children}
      {!showTyped && (
        <>
          <button className="mic" onClick={() => rap("mic")}><span>Rap it</span></button>
          <p className="note">
            Your voice goes to AssemblyAI to be turned into words. On our free plan they may keep it and use it to
            improve their models. Typing sends no audio.
          </p>
          {takes && (
            <label className="check">
              <input type="checkbox" checked={bars.keepVoice} onChange={(e) => bars.setKeepVoice(e.target.checked)} />
              Record my take so I can choose to save it
            </label>
          )}
          <button className="strip strip-ghost strip-sm" onClick={() => bars.setTyping(true)}>No mic? Type it</button>
        </>
      )}
      {showTyped && (
        <form onSubmit={(e) => { e.preventDefault(); rap("auto"); }}>
          {micOff && <p className="note">Live transcription is not switched on for this wall yet, so type your bars.</p>}
          <label htmlFor="bars">Four bars, one per line</label>
          <textarea id="bars" rows={4} value={bars.text} maxLength={600} onChange={(e) => bars.setText(e.target.value)} placeholder={"Line one\nLine two\nLine three\nLine four"} />
          <button className="strip strip-hot strip-sm" disabled={!bars.typedWords}>Drop it on the beat</button>
          <button type="button" className="strip strip-white strip-sm" disabled={!bars.typedWords} onClick={() => rap("tap")}>Tap it in</button>
          {!micOff && (
            <button type="button" className="strip strip-ghost strip-sm" onClick={() => { driver.allowMic(); bars.setTyping(false); }}>
              {driver.micBlocked ? "Try the mic again" : "Use the mic"}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

export function LivePanel({ driver, live, counting }: { driver: Driver; live: Live; counting: boolean }) {
  const nextTap = live.mode === "tap" ? live.toTap[live.tapped] : undefined;
  return (
    <div className="live">
      <p className="status">
        {live.ending ? "Pasting it up..." : counting ? "Count in..." : live.mode === "mic" ? "Rap. We are listening." : live.mode === "tap" ? "Tap each word on the beat." : "Pasting your bars."}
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
  );
}
