/** Flat riso inks, all light enough for black type to stay readable on top. */
export const INKS = ["#ff4b3e", "#3f6dff", "#00c25a", "#ffe100", "#a574ff"] as const;
export const PAPER = "#ffffff";
export const BLACK = "#050505";
export const HOT = "#ff2a1a";

export const inkFor = (family: number) => INKS[family % INKS.length]!;

export const DISPLAY = '"Big Shoulders Display"';
export const TYPED = '"Courier Prime"';

/** Small seeded generator so tears and paste marks stay put between frames. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function fontsReady() {
  await Promise.all([
    document.fonts.load(`900 100px ${DISPLAY}`),
    document.fonts.load(`800 100px ${DISPLAY}`),
    document.fonts.load(`400 20px ${TYPED}`),
    document.fonts.load(`700 20px ${TYPED}`),
  ]);
}
