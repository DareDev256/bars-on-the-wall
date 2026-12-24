const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window: the id lasts until reload */
  }
};

let memory: string | null = null;

/** An anonymous key for this browser. The server only ever stores its hash. */
export function secret(): string {
  if (memory) return memory;
  let s = get("botw.secret");
  if (!s || !/^[0-9a-f]{64}$/.test(s)) {
    s = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    set("botw.secret", s);
  }
  return (memory = s);
}

const FIRST = ["Loud", "Night", "Paste", "Static", "Corner", "Chalk", "Neon", "Rush", "Back Lane", "Low End"];
const LAST = ["Fox", "Pigeon", "Raccoon", "Marker", "Echo", "Tape", "Comet", "Sparrow", "Brick", "Heron"];
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]!;

export function tag(): string {
  let t = get("botw.tag");
  if (!t) {
    t = `${pick(FIRST)} ${pick(LAST)}`;
    set("botw.tag", t);
  }
  return t;
}
export const saveTag = (t: string) => set("botw.tag", t);

export const errorText = (e: unknown) => {
  const data = (e as { data?: { message?: unknown } } | null)?.data;
  return typeof data?.message === "string" ? data.message : "That did not go through. Try again.";
};
