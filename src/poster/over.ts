/** The paste-over: the winner's sheet unrolls down the wall on top of the loser's. */
import { mask } from "../../shared/mask";
import { BLACK, DISPLAY, PAPER, TYPED } from "./ink";
import { torn } from "./torn";

export interface PasteOver {
  /** Who won, printed as big as the sheet allows. */
  by: string;
  ink: string;
  /** Votes for the winner, then for the loser. */
  score: [number, number];
  /** Made-up votes for the sample battle. The sheet says so. */
  sample?: boolean;
  /** Clock time, ms, at which the roll touches the wall. Missing means already up. */
  at?: number;
}

/** From the roll touching the wall to the sheet lying flat. */
export const PASTE_MS = 1300;
const ROLL_MS = 1000;

// Low enough that the loser's name still shows above it.
const SHEET = { x: 34, y: 262, w: 932, h: 1040 };
const EDGE = 56;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** How far down the roll has gone, 0 to 1: a shove, then a steady drag. */
export function rolled(over: PasteOver, now: number, reduced: boolean): number {
  const age = over.at === undefined ? Infinity : now - over.at;
  if (age < 0) return 0;
  if (reduced) return 1;
  const t = clamp(age / ROLL_MS);
  return 1 - Math.pow(1 - t, 1.8);
}

function print(ctx: CanvasRenderingContext2D, over: PasteOver) {
  const { x, y, w, h } = SHEET;
  ctx.fillStyle = over.ink;
  torn(ctx, x, y, w, h, 77, 8);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.textBaseline = "alphabetic";
  const inner = w - EDGE * 2;
  const name = mask(over.by).toUpperCase().split(" ");
  // Short words share a line, so every line can be set as wide as it goes.
  const lines: string[] = [];
  for (const word of name) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < 8) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const room = 610;
  ctx.font = `900 100px ${DISPLAY}`;
  const sizes = lines.map((line) => Math.min(430, (inner / ctx.measureText(line).width) * 100));
  const tall = sizes.reduce((n, s) => n + s * 0.86, 0);
  const fit = Math.min(1, room / tall);
  let at = y + 34 + (room - tall * fit) / 2;
  ctx.fillStyle = BLACK;
  lines.forEach((line, i) => {
    const size = sizes[i]! * fit;
    at += size * 0.86;
    ctx.font = `900 ${size}px ${DISPLAY}`;
    ctx.fillText(line, x + EDGE, at);
  });

  // A white strip across the sheet, the way a venue adds "SOLD OUT".
  const strip = y + 684;
  ctx.fillStyle = PAPER;
  torn(ctx, x - 20, strip, w + 40, 158, 19, 7);
  ctx.fill();
  ctx.fillStyle = BLACK;
  ctx.font = `900 100px ${DISPLAY}`;
  const say = "TAKES THE WALL";
  const size = Math.min(150, (inner / ctx.measureText(say).width) * 100);
  ctx.font = `900 ${size}px ${DISPLAY}`;
  ctx.fillText(say, x + EDGE, strip + 79 + size * 0.36);

  const [won, lost] = over.score;
  ctx.font = `900 132px ${DISPLAY}`;
  const score = `${won} TO ${lost}`;
  ctx.fillText(score, x + EDGE, y + 976);
  const after = x + EDGE + ctx.measureText(score).width + 30;
  ctx.font = `700 27px ${TYPED}`;
  ctx.fillText(over.sample ? "SAMPLE" : "THE CROWD", after, y + 918);
  ctx.fillText(over.sample ? "VOTES." : "VOTED.", after, y + 950);
  ctx.restore();
}

/** Returns true while the sheet is still going up. */
export function drawOver(
  ctx: CanvasRenderingContext2D,
  over: PasteOver,
  now: number,
  reduced: boolean,
  texture: CanvasImageSource,
): boolean {
  const down = rolled(over, now, reduced);
  const age = over.at === undefined ? Infinity : now - over.at;
  if (down <= 0) return true;
  const { x, y, w, h } = SHEET;
  const reach = h * down;

  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-0.026);
  // The heel of a hand: the whole sheet gives a little once the roll is off.
  const press = reduced ? 1 : clamp((age - ROLL_MS) / (PASTE_MS - ROLL_MS));
  if (press > 0 && press < 1) ctx.scale(1 + Math.sin(press * Math.PI) * 0.018, 1 + Math.sin(press * Math.PI) * 0.018);
  ctx.translate(-x - w / 2, -y - h / 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 60, y - 60, w + 120, reach + 60 + (down >= 1 ? 60 : 0));
  ctx.clip();
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.75)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 7;
  torn(ctx, x, y, w, h, 77, 8);
  ctx.fillStyle = over.ink;
  ctx.fill();
  ctx.restore();
  print(ctx, over);
  torn(ctx, x, y, w, h, 77, 8);
  ctx.clip();
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(texture, 0, 0);
  ctx.restore();

  // The part still on the roll: the back of the paper, in flat bands.
  if (down < 1) {
    const thick = 30 + 74 * (1 - down);
    const top = y + reach - thick * 0.35;
    const wide = w + 26;
    const left = x - 13;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(left + 8, top + 14, wide, thick);
    const bands: [number, number, string][] = [
      [0, 0.16, "#cfcfcf"],
      [0.16, 0.34, "#ffffff"],
      [0.5, 0.26, "#dedede"],
      [0.76, 0.24, "#8f8f8f"],
    ];
    for (const [from, share, fill] of bands) {
      ctx.fillStyle = fill;
      ctx.fillRect(left, top + thick * from, wide, thick * share + 0.6);
    }
    ctx.fillStyle = BLACK;
    ctx.fillRect(left, top - 3, wide, 4);
    ctx.fillRect(left, top + thick - 1, wide, 4);
  }
  ctx.restore();
  return !reduced && age < PASTE_MS;
}
