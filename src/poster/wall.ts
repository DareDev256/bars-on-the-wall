import { DISPLAY, INKS, rng } from "./ink";

/** The black wall: old paste strokes and the torn remains of earlier posters. */
export function paintWall(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d")!;
  g.scale(dpr, dpr);
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  const r = rng(1234);

  // Brush strokes of dried paste catching the light.
  for (let i = 0; i < 34; i++) {
    g.save();
    g.translate(r() * w, r() * h);
    g.rotate(-0.7 + r() * 0.5);
    const len = 120 + r() * 420;
    for (let b = 0; b < 26; b++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.028})`;
      g.fillRect(-len / 2 + r() * 40, b * 3.4 + r() * 3, len * (0.5 + r() * 0.5), 1 + r() * 2.4);
    }
    g.restore();
  }

  const scrap = (x: number, y: number, sw: number, sh: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    const pts = 46;
    for (let i = 0; i < pts; i++) {
      const t = (i / pts) * 4;
      const side = Math.floor(t);
      const f = t - side;
      const j = () => (r() - 0.5) * (r() > 0.85 ? 34 : 9);
      const p = [
        [x + sw * f, y],
        [x + sw, y + sh * f],
        [x + sw * (1 - f), y + sh],
        [x, y + sh * (1 - f)],
      ][side]!;
      g.lineTo(p[0]! + j(), p[1]! + j());
    }
    g.closePath();
    g.fill();
  };

  // Older layers, mostly around the edges, dimmed so the live sheet owns the eye.
  const spots: [number, number][] = [
    [-0.06, 0.08], [0.86, -0.05], [0.9, 0.55], [-0.13, 0.52], [0.3, 0.95], [0.7, 0.88], [0.18, -0.09],
  ];
  const words = ["LOUD", "TONIGHT", "NEXT UP", "4 BARS", "THE MIC", "WALL", "AGAIN"];
  spots.forEach(([fx, fy], i) => {
    g.save();
    g.translate(fx * w, fy * h);
    g.rotate((r() - 0.5) * 0.22);
    const sw = 170 + r() * 190;
    const sh = 160 + r() * 260;
    scrap(0, 0, sw, sh, i % 3 === 0 ? "#1b1b1b" : "#121212");
    g.globalAlpha = 0.3;
    scrap(sw * 0.1, sh * (0.6 + r() * 0.2), sw * 0.55, 22 + r() * 40, INKS[i % INKS.length]!);
    g.globalAlpha = 1;
    g.fillStyle = "#2a2a2a";
    g.font = `900 ${70 + r() * 60}px ${DISPLAY}`;
    g.fillText(words[i]!, 8, sh * 0.45);
    g.restore();
  });

  for (let i = 0; i < (w * h) / 260; i++) {
    g.fillStyle = `rgba(255,255,255,${r() * 0.09})`;
    g.fillRect(r() * w, r() * h, 1.2, 1.2);
  }
}
