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
}

/** Cap height of the display face as a share of its size. */
export const CAP = 0.8;
const LINE = 1.01;
const BAR_GAP = 40;
const SPACE = 0.2;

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

  const wrap = (size: number) =>
    rows.map((bar) => {
      const lines: number[][] = [[]];
      let used = 0;
      for (const i of bar) {
        const width = (widths[i]! / 100) * size;
        const line = lines[lines.length - 1]!;
        if (line.length && used + size * SPACE + width > box.w) {
          lines.push([i]);
          used = width;
        } else {
          used += (line.length ? size * SPACE : 0) + width;
          line.push(i);
        }
      }
      return lines;
    });

  const heightOf = (sizes: number[][]) =>
    sizes.reduce((h, bar) => h + bar.reduce((a, s) => a + s * LINE, 0), 0) + BAR_GAP * Math.max(0, sizes.length - 1);

  const natural = (line: number[], size: number) =>
    line.reduce((a, i) => a + (widths[i]! / 100) * size, 0) + size * SPACE * (line.length - 1);

  let size = 230;
  let wrapped = wrap(size);
  let sizes: number[][] = [];
  for (; size > 24; size -= 3) {
    wrapped = wrap(size);
    sizes = wrapped.map((bar) =>
      bar.map((line) => Math.min(size * 1.3, (box.w / natural(line, size)) * size)),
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
      for (const i of line) {
        const width = (widths[i]! / 100) * s;
        out[i] = { x, y: y - s * (LINE - CAP) * 0.5, size: s, width };
        x += width + s * SPACE;
      }
    });
    y += BAR_GAP + extra;
  });
  return out;
}
