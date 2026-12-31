import { analyse, type Analysis } from "../../shared/rhyme";
import { mask } from "../../shared/mask";
import type { TimedWord } from "../../shared/verse";
import { drawOver, type PasteOver } from "./over";
import { torn } from "./torn";
import { BLACK, DISPLAY, HOT, INKS, PAPER, TYPED, inkFor, rng } from "./ink";
import { CAP, layout, type Box } from "./layout";

export const W = 1000;
export const H = 1414;
const M = 62;
const BODY = { x: M, y: 262, w: W - M * 2, h: 878 };
const PAD = 40;

export interface PosterModel {
  words: TimedWord[];
  /** Which sheet this is, so a new one is not eased from the old. */
  key?: string;
  /** Clock time, ms, at which each word lands. Missing means already down. */
  landAt?: number[];
  /** Lay out every word from the start (replays) or only those that landed. */
  reserve: boolean;
  by: string;
  turn: number;
  beatName: string;
  bpm: number;
  sample: boolean;
  /** Footer lines, shown once the turn is inked. */
  footer: string[] | null;
  footerAt?: number;
  countdown?: number | null;
  idle?: string;
  /** The shadow ink behind the name: a battle gives each corner its own. */
  tint?: string;
  /** What the top line says after the name of the app. "TURN 3" if missing. */
  label?: string;
  /** The winner's sheet, pasted over this one. */
  over?: PasteOver;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

/** Paper grain, paste creases and print dots: drawn once, laid over each frame. */
let texture: HTMLCanvasElement | null = null;
function paperTexture() {
  if (texture) return texture;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const r = rng(7);
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.07})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  // Wrinkles where the paste pushed the sheet up: short, wandering, lit from above.
  for (let i = 0; i < 26; i++) {
    let x = r() * W;
    let y = i % 3 === 0 ? r() * 140 : r() * H;
    let a = -1.2 + r() * 2.4;
    const pts: [number, number][] = [[x, y]];
    for (let k = 0; k < 9; k++) {
      a += (r() - 0.5) * 0.5;
      x += Math.cos(a) * (10 + r() * 22);
      y += Math.sin(a) * (10 + r() * 22);
      pts.push([x, y]);
    }
    const stroke = (dy: number, style: string, width: number) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      pts.forEach(([px, py]) => g.lineTo(px, py + dy));
      g.stroke();
    };
    g.filter = "blur(3px)";
    stroke(3, "rgba(0,0,0,0.11)", 6);
    stroke(-2, "rgba(255,255,255,0.75)", 4);
    g.filter = "none";
  }
  texture = c;
  return c;
}

function halftone(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string) {
  ctx.fillStyle = color;
  const step = 17;
  for (let y = -radius; y <= radius; y += step) {
    for (let x = -radius; x <= radius; x += step) {
      const ox = (Math.round(y / step) % 2) * (step / 2);
      const d = Math.hypot(x + ox, y) / radius;
      if (d >= 1) continue;
      ctx.beginPath();
      ctx.arc(cx + x + ox, cy + y, (1 - d * d) * step * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, max: number) {
  ctx.font = `900 100px ${DISPLAY}`;
  const size = Math.min(max, (width / ctx.measureText(text).width) * 100);
  ctx.font = `900 ${size}px ${DISPLAY}`;
  ctx.fillText(text, x, y);
  return size;
}

export class Poster {
  private shown: (Box | undefined)[] = [];
  private cache: { key: string; analysis: Analysis } | null = null;
  private sheet: string | undefined;
  private last = 0;

  analysis(words: TimedWord[]): Analysis {
    const key = words.map((w) => `${w.bar}:${w.text}`).join(" ");
    if (this.cache?.key !== key) this.cache = { key, analysis: analyse(words) };
    return this.cache.analysis;
  }

  /** Returns true while something is still moving. */
  draw(ctx: CanvasRenderingContext2D, model: PosterModel, now: number, reduced: boolean): boolean {
    let moving = false;
    const landed = model.words.filter((_, i) => (model.landAt?.[i] ?? -Infinity) <= now);
    const laid = model.reserve ? model.words : landed;
    const a = this.analysis(laid);
    // A new sheet starts clean: words should not fly in from the last one.
    if (model.key !== this.sheet) {
      this.sheet = model.key;
      this.shown = [];
    }
    // Lines that re-break glide to their new places over about a third of a second.
    const real = performance.now();
    const glide = 1 - Math.exp(-Math.min(64, real - this.last) / 110);
    this.last = real;

    ctx.clearRect(0, 0, W + PAD * 2, H + PAD * 2);
    ctx.save();
    ctx.translate(PAD, PAD);

    // Sheet, with a hard drop shadow onto the wall.
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    torn(ctx, 0, 0, W, H, 41, 7);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.restore();
    torn(ctx, 0, 0, W, H, 41, 7);
    ctx.clip();

    // Under-printing: a halftone sun and one flat slab, as a second drum would lay them.
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.5;
    halftone(ctx, W - 80, 150, 250, model.tint ?? INKS[0]);
    ctx.globalAlpha = 1;

    // The headline is whoever is on the mic, like the top of a show poster.
    ctx.globalCompositeOperation = "multiply";
    ctx.textBaseline = "alphabetic";
    ctx.font = `700 25px ${TYPED}`;
    ctx.fillStyle = BLACK;
    ctx.fillText(`BARS ON THE WALL / ${model.label ?? `TURN ${model.turn}`}`, M, 58);
    ctx.textAlign = "right";
    ctx.fillText(`${model.beatName.toUpperCase()} ${model.bpm} BPM`, W - M, 58);
    ctx.textAlign = "left";
    ctx.fillRect(M, 72, W - M * 2, 8);
    const headline = mask(model.by).toUpperCase();
    ctx.font = `900 100px ${DISPLAY}`;
    const head = Math.min(166, ((W - M * 2) / ctx.measureText(headline).width) * 100);
    ctx.font = `900 ${head}px ${DISPLAY}`;
    ctx.fillStyle = model.tint ?? HOT;
    ctx.fillText(headline, M + 6, 232 + 4);
    ctx.fillStyle = BLACK;
    ctx.fillText(headline, M, 232);

    // Words.
    ctx.font = `900 100px ${DISPLAY}`;
    const masked = laid.map((w, i) => ({ bar: w.bar, text: mask(w.text), inked: (a.familyOf[i] ?? -1) >= 0 }));
    const boxes = layout(masked, (t) => ctx.measureText(t).width, BODY);

    const landTime = (i: number) => model.landAt?.[i] ?? -1e9;
    masked.forEach((word, i) => {
      const target = boxes[i]!;
      const prev = this.shown[i];
      let box = target;
      if (prev && !reduced) {
        const k = glide;
        box = {
          x: prev.x + (target.x - prev.x) * k,
          y: prev.y + (target.y - prev.y) * k,
          size: prev.size + (target.size - prev.size) * k,
          width: prev.width + (target.width - prev.width) * k,
        };
        if (Math.abs(box.x - target.x) > 0.4 || Math.abs(box.size - target.size) > 0.4) moving = true;
      }
      this.shown[i] = box;

      const age = now - landTime(i);
      if (age < 0) {
        if (Number.isFinite(age)) moving = true;
        return;
      }
      const slap = reduced ? 1 : clamp(age / 220);
      if (slap < 1) moving = true;
      const tilt = (rng(i + 3)() - 0.5) * 0.028;
      const family = a.familyOf[i]!;
      const cx = box.x + box.width / 2;
      const cy = box.y - (box.size * CAP) / 2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt + (1 - easeOut(slap)) * -0.09);
      const scale = 1 + (1 - back(slap)) * 0.55;
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      if (family >= 0) {
        const second = a.families[family]!.members[1]!;
        const inkAt = Math.max(landTime(i), landTime(second));
        const flood = reduced ? (now >= inkAt ? 1 : 0) : clamp((now - inkAt) / 380);
        if (flood < 1 && inkAt > -1e8) moving = true;
        if (flood > 0) {
          const pad = box.size * 0.07;
          const top = box.y - box.size * CAP - pad * 0.7;
          const height = box.size * CAP + pad * 1.5;
          ctx.fillStyle = inkFor(family);
          torn(ctx, box.x - pad + 5, top + 4, (box.width + pad * 2) * easeOut(flood), height, 100 + i, 6);
          ctx.fill();
          // Letter tag, so colour is never the only signal.
          if (flood >= 1) {
            const t = Math.max(18, Math.min(27, box.size * 0.19));
            const tx = box.x + box.width + pad - t * 0.55;
            const ty = top + height - t * 0.55;
            ctx.globalCompositeOperation = "source-over";
            ctx.fillStyle = BLACK;
            ctx.fillRect(tx, ty, t, t);
            ctx.fillStyle = PAPER;
            ctx.font = `700 ${t * 0.85}px ${TYPED}`;
            ctx.textAlign = "center";
            ctx.fillText(a.families[family]!.tag, tx + t / 2, ty + t * 0.78);
            ctx.textAlign = "left";
            ctx.globalCompositeOperation = "multiply";
          }
        }
      }

      ctx.font = `900 ${box.size}px ${DISPLAY}`;
      ctx.fillStyle = BLACK;
      ctx.fillText(word.text.toUpperCase(), box.x, box.y);
      ctx.restore();

      // Wet paste spits out from under the slap.
      if (!reduced && age < 420 && landTime(i) > -1e8) {
        moving = true;
        const t = age / 420;
        const r = rng(i * 17 + 5);
        ctx.fillStyle = `rgba(0,0,0,${0.3 * (1 - t)})`;
        for (let k = 0; k < 16; k++) {
          const ang = r() * Math.PI * 2;
          const reach = 0.95 + easeOut(t) * (0.2 + r() * 0.3);
          ctx.beginPath();
          ctx.arc(
            cx + Math.cos(ang) * (box.width / 2 + 8) * reach,
            cy + Math.sin(ang) * ((box.size * CAP) / 2 + 8) * reach,
            (1 - t) * (2 + r() * 6),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    });
    this.shown.length = masked.length;

    if (!landed.length && model.idle && model.countdown == null) {
      ctx.fillStyle = BLACK;
      const lines = model.idle.toUpperCase().split("|");
      let y = 530;
      for (const line of lines) {
        const size = fitText(ctx, line, M, y, W - M * 2, 300);
        y += size * 0.95 + 20;
      }
    }

    if (model.countdown != null) {
      moving = true;
      ctx.fillStyle = model.tint ?? HOT;
      ctx.textAlign = "center";
      ctx.font = `900 640px ${DISPLAY}`;
      ctx.fillText(String(model.countdown), W / 2, 930);
      ctx.textAlign = "left";
    }

    // Footer: what the ink found, in plain words.
    const footerTop = 1170;
    ctx.fillStyle = BLACK;
    ctx.fillRect(M, footerTop, W - M * 2, 8);
    if (model.footer) {
      const since = model.footerAt == null ? 1e9 : now - model.footerAt;
      const t = reduced ? 1 : clamp(since / 400);
      if (t < 1) moving = true;
      if (since >= 0) {
        ctx.save();
        ctx.globalAlpha = t;
        ctx.translate(0, (1 - easeOut(t)) * 30);
        const [head, ...rest] = model.footer;
        fitText(ctx, (head ?? "").toUpperCase(), M, footerTop + 82, W - M * 2, 76);
        ctx.font = `400 23px ${TYPED}`;
        rest.slice(0, 4).forEach((line, i) => ctx.fillText(line, M, footerTop + 122 + i * 29));
        ctx.restore();
      }
    } else {
      ctx.font = `700 25px ${TYPED}`;
      ctx.fillText("Rhymes that answer each other share an ink.", M, footerTop + 50);
    }
    // Press marks: the drums used on this sheet.
    INKS.forEach((ink, i) => {
      ctx.fillStyle = ink;
      ctx.fillRect(W - M - (INKS.length - i) * 34, H - 40, 30, 18);
    });
    if (model.sample) {
      ctx.fillStyle = BLACK;
      ctx.font = `700 23px ${TYPED}`;
      ctx.fillText("SAMPLE VERSE, written for this app", M, H - 24);
    }

    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(paperTexture(), 0, 0);
    ctx.restore();
    if (model.over) {
      ctx.save();
      ctx.translate(PAD, PAD);
      if (drawOver(ctx, model.over, now, reduced, paperTexture())) moving = true;
      ctx.restore();
    }
    return moving;
  }
}

export const CANVAS_W = W + PAD * 2;
export const CANVAS_H = H + PAD * 2;

/** Finished posters as one print-ready PNG, side by side on the black wall. */
export function exportPoster(...models: PosterModel[]): Promise<Blob> {
  // Two sheets at full size would pass the canvas limit on some phones.
  const scale = models.length > 1 ? 1.5 : 2;
  const out = document.createElement("canvas");
  out.width = CANVAS_W * scale * models.length;
  out.height = CANVAS_H * scale;
  const o = out.getContext("2d")!;
  o.fillStyle = BLACK;
  o.fillRect(0, 0, out.width, out.height);
  models.forEach((model, i) => {
    const sheet = document.createElement("canvas");
    sheet.width = CANVAS_W * scale;
    sheet.height = CANVAS_H * scale;
    const g = sheet.getContext("2d")!;
    g.scale(scale, scale);
    const still = { ...model, landAt: undefined, footerAt: undefined, countdown: null, over: model.over && { ...model.over, at: undefined } };
    new Poster().draw(g, still, 1e12, true);
    o.drawImage(sheet, i * sheet.width, 0);
  });
  return new Promise((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("export failed"))), "image/png"),
  );
}
