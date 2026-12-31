import { rng } from "./ink";

/** Trace a rectangle with torn edges. The same seed always tears the same way. */
export function torn(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, bite = 5) {
  const r = rng(seed);
  ctx.beginPath();
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 14);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const j = (r() - 0.5) * bite * (r() > 0.94 ? 3 : 1);
      ctx.lineTo(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j);
    }
  };
  edge(x, y, x + w, y, 0, 1);
  edge(x + w, y, x + w, y + h, 1, 0);
  edge(x + w, y + h, x, y + h, 0, 1);
  edge(x, y + h, x, y, 1, 0);
  ctx.closePath();
}
