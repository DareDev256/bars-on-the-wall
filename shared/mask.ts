// A small slur list, stored rot13 so the repository does not spell them out.
const ENCODED = ["avttre", "avttn", "snttbg", "snt", "ergneq", "xvxr", "fcvp", "puvax", "tbbx", "genaal", "pbba", "jrgonpx", "qlxr", "cnxv", "ornare"];
const rot13 = (s: string) =>
  s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const BLOCKED = new Set(ENCODED.map((w) => rot13(w.replace(/[^a-z]/g, ""))));

export function mask(word: string): string {
  const bare = word.toLowerCase().replace(/[^a-z]/g, "");
  const hit = BLOCKED.has(bare) || (bare.endsWith("s") && BLOCKED.has(bare.slice(0, -1)));
  if (!hit) return word;
  let seen = false;
  return word.replace(/[A-Za-z]/g, (c) => {
    if (!seen) { seen = true; return c; }
    return "*";
  });
}
