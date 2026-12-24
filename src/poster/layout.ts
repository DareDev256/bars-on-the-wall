export interface Box {
  x: number;
  /** Baseline. */
  y: number;
  size: number;
  width: number;
}

export interface LayoutWord {
  text: string;
  bar: number;
  inked?: boolean;
}

/** Gap between two neighbours, as a share of the type size. */
export const gapShare = (left: LayoutWord, right: LayoutWord) =>
  SPACE + (left.inked ? AFTER_INK : 0) + (right.inked ? BEFORE_INK : 0);

/** Cap height of the display face as a share of its size. */
export const CAP = 0.8;
const LINE = 1.01;
const BAR_GAP = 40;
const SPACE = 0.2;
/** Extra room after an inked word (ink edge and letter tag) and before one. */
const AFTER_INK = 0.16;
const BEFORE_INK = 0.07;

/**
 * Letterpress layout: the biggest type that fits, each line then stretched
 * toward the full measure.
 */
export function layout(
  words: LayoutWord[],
  measure: (text: string) => number,
  box: { x: number; y: number; w: number; h: number },
): Box[] {
  const widths = words.map((w) => measure(w.text.toUpperCase()));
  const bars: number[][] = [];
  words.forEach((w, i) => (bars[w.bar] ??= []).push(i));
  const rows = bars.filter(Boolean);

  const gap = (a: number, b: number) => gapShare(words[a]!, words[b]!);
  const wrap = (size: number) =>
    rows.map((bar) => {
      const lines: number[][] = [[]];
      let used = 0;
      for (const i of bar) {
        const width = (widths[i]! / 100) * size;
        const line = lines[lines.length - 1]!;
        const space = line.length ? size * gap(line[line.length - 1]!, i) : 0;
        if (line.length && used + space + width > box.w) {
          lines.push([i]);
          used = width;
        } else {
          used += space + width;
          line.push(i);
        }
      }
      return lines;
    });

  const heightOf = (sizes: number[][]) =>
    sizes.reduce((h, bar) => h + bar.reduce((a, s) => a + s * LINE, 0), 0) + BAR_GAP * Math.max(0, sizes.length - 1);

  const natural = (line: number[], size: number) =>
    line.reduce((a, i, k) => a + (widths[i]! / 100 + (k ? gap(line[k - 1]!, i) : 0)) * size, 0);

  let size = 230;
  let wrapped = wrap(size);
  let sizes: number[][] = [];
  for (; size > 24; size -= 3) {
    wrapped = wrap(size);
    sizes = wrapped.map((bar) =>
      bar.map((line) => {
        const tail = words[line[line.length - 1]!]!.inked ? size * BEFORE_INK : 0;
        return Math.min(size * 1.3, (box.w / (natural(line, size) + tail)) * size);
      }),
    );
    if (heightOf(sizes) <= box.h) break;
  }

  const out: Box[] = [];
  const slack = Math.max(0, box.h - heightOf(sizes));
  const extra = rows.length > 1 ? Math.min(60, slack / (rows.length - 1)) : 0;
  let y = box.y;
  wrapped.forEach((bar, b) => {
    bar.forEach((line, l) => {
      const s = sizes[b]![l]!;
      y += s * LINE;
      let x = box.x;
      line.forEach((i, k) => {
        if (k) x += s * gap(line[k - 1]!, i);
        const width = (widths[i]! / 100) * s;
        out[i] = { x, y: y - s * (LINE - CAP) * 0.5, size: s, width };
        x += width;
      });
    });
    y += BAR_GAP + extra;
  });
  return out;
}
