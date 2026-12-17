/**
 * rng.js — small seedable PRNG (mulberry32) with readable/writable state, so
 * a daily game can be saved, resumed and undone deterministically.
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function createRng(seed, state = null) {
  let s = Number.isInteger(state) ? state >>> 0 : hashString(String(seed));
  const rng = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Object.defineProperty(rng, 'state', { get: () => s, set: (v) => { s = v >>> 0; } });
  return rng;
}

/** Local calendar date as YYYY-MM-DD (the daily challenge key). */
export function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
