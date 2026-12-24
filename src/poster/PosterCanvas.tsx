import { useEffect, useRef, useState } from "react";
import { CANVAS_H, CANVAS_W, Poster, type PosterModel } from "./render";
import { fontsReady } from "./ink";
import { mask } from "../../shared/mask";

interface Props {
  model: PosterModel;
  /** Milliseconds on the turn clock. */
  clock: () => number;
}

export function PosterCanvas({ model, clock }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ model, clock });
  latest.current = { model, clock };
  const poster = useRef(new Poster());
  const dirty = useRef(true);
  dirty.current = true;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fontsReady().then(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let moving = true;
    let width = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const css = canvas.clientWidth;
      const px = Math.min(2, window.devicePixelRatio || 1) * css;
      if (Math.abs(px - width) > 1 && px > 0) {
        width = px;
        canvas.width = Math.round(px);
        canvas.height = Math.round((px * CANVAS_H) / CANVAS_W);
        dirty.current = true;
      }
      if (!moving && !dirty.current) return;
      dirty.current = false;
      ctx.setTransform(canvas.width / CANVAS_W, 0, 0, canvas.width / CANVAS_W, 0, 0);
      moving = poster.current.draw(ctx, latest.current.model, latest.current.clock(), reduced.matches);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  // Screen readers get the words the canvas paints.
  const spoken = model.words.filter((_, i) => model.landAt?.[i] !== Infinity);
  const bars = [0, 1, 2, 3].map((b) => spoken.filter((w) => w.bar === b).map((w) => mask(w.text)).join(" "));
  return (
    <div className="sheet">
      <canvas ref={ref} className="poster" aria-hidden="true" data-testid="poster" />
      <div className="sr-only" data-testid="poster-text">
        {bars.map((line, i) => (line ? <p key={i}>{line}</p> : null))}
        {model.footer?.map((l) => <p key={l}>{l}</p>)}
      </div>
    </div>
  );
}
