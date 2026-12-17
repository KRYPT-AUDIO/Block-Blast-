/**
 * pieces.js — piece shapes and balanced random generation.
 * Pure logic: no DOM access.
 */

/**
 * Each family is a base shape (as '#' rows). Rotations (and mirrors where
 * noted) are expanded into distinct variants at load time.
 * `color` indexes the render palette; every family in a group shares a
 * color + glyph so the shape category is readable without color alone.
 */
const FAMILIES = [
  { id: 'dot', label: 'single block', weight: 2, color: 0, base: ['#'] },
  { id: 'line2', label: 'line of 2', weight: 5, color: 1, base: ['##'], rotate: true },
  { id: 'line3', label: 'line of 3', weight: 6, color: 1, base: ['###'], rotate: true },
  { id: 'line4', label: 'line of 4', weight: 4, color: 1, base: ['####'], rotate: true },
  { id: 'line5', label: 'line of 5', weight: 2, color: 1, base: ['#####'], rotate: true },
  { id: 'square2', label: '2 by 2 square', weight: 6, color: 2, base: ['##', '##'] },
  { id: 'square3', label: '3 by 3 square', weight: 2, color: 2, base: ['###', '###', '###'] },
  { id: 'rect', label: '2 by 3 rectangle', weight: 4, color: 2, base: ['###', '###'], rotate: true },
  { id: 'corner2', label: 'small corner', weight: 6, color: 3, base: ['#.', '##'], rotate: true },
  { id: 'corner3', label: 'big corner', weight: 3, color: 3, base: ['#..', '#..', '###'], rotate: true },
  { id: 'ell', label: 'L shape', weight: 6, color: 4, base: ['#.', '#.', '##'], rotate: true, mirror: true },
  { id: 'tee', label: 'T shape', weight: 4, color: 5, base: ['###', '.#.'], rotate: true },
  { id: 'step', label: 'step shape', weight: 5, color: 6, base: ['.##', '##.'], rotate: true, mirror: true },
];

export const COLOR_COUNT = 7;

function parse(rows) {
  const cells = [];
  rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  return cells;
}

function normalize(cells) {
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => [r - minR, c - minC])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

const rotate = (cells) => normalize(cells.map(([r, c]) => [c, -r]));
const mirror = (cells) => normalize(cells.map(([r, c]) => [r, -c]));
const keyOf = (cells) => cells.map(([r, c]) => `${r}.${c}`).join('|');

function buildVariants(family) {
  let starts = [normalize(parse(family.base))];
  if (family.mirror) starts.push(mirror(starts[0]));
  const seen = new Map();
  for (const start of starts) {
    let cur = start;
    const turns = family.rotate ? 4 : 1;
    for (let i = 0; i < turns; i++) {
      const k = keyOf(cur);
      if (!seen.has(k)) seen.set(k, cur);
      cur = rotate(cur);
    }
  }
  return [...seen.values()];
}

const CATALOG = FAMILIES.map((family) => ({ ...family, variants: buildVariants(family) }));

/** Every distinct piece shape (for tests and inspection). */
export function allShapes() {
  return CATALOG.flatMap((f) => f.variants.map((cells) => ({ family: f.id, cells })));
}

let serial = 0;

function makePiece(family, cells) {
  let width = 0;
  let height = 0;
  for (const [r, c] of cells) {
    height = Math.max(height, r + 1);
    width = Math.max(width, c + 1);
  }
  return Object.freeze({
    id: ++serial,
    family: family.id,
    label: family.label,
    key: `${family.id}:${keyOf(cells)}`,
    cells,
    width,
    height,
    size: cells.length,
    color: family.color,
  });
}

/** Weighted random piece. `fill` (0..1) tilts toward smaller pieces on crowded boards. */
export function randomPiece(rng = Math.random, fill = 0) {
  const weights = CATALOG.map((f) => {
    const n = f.variants[0].length;
    let w = f.weight;
    if (fill > 0.55) {
      if (n <= 3) w *= 1 + (fill - 0.55) * 5;
      else if (n >= 5) w *= Math.max(0.25, 1 - (fill - 0.55) * 2.5);
    }
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  let idx = 0;
  for (; idx < weights.length - 1; idx++) {
    roll -= weights[idx];
    if (roll < 0) break;
  }
  const family = CATALOG[idx];
  const cells = family.variants[Math.floor(rng() * family.variants.length) % family.variants.length];
  return makePiece(family, cells);
}

/**
 * A tray of `count` pieces. Avoids three identical pieces and, where
 * possible, guarantees at least one piece fits on the current board
 * (`canFit` is supplied by the game).
 */
export function generateTray(rng = Math.random, { count = 3, fill = 0, canFit = () => true } = {}) {
  let fallback = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const set = [];
    for (let i = 0; i < count; i++) set.push(randomPiece(rng, fill));
    if (count > 1 && set.every((p) => p.key === set[0].key)) continue;
    if (set.some(canFit)) return set;
    fallback = fallback || set;
  }
  if (fallback) return fallback;
  const set = [];
  for (let i = 0; i < count; i++) set.push(randomPiece(rng, fill));
  return set;
}

/** Rebuilds a piece from saved data ({f: family id, c: cells}); null if it is not a known shape. */
export function pieceFromData(data) {
  if (!data || typeof data.f !== 'string' || !Array.isArray(data.c)) return null;
  const family = CATALOG.find((f) => f.id === data.f);
  if (!family) return null;
  const valid = data.c.every((c) => Array.isArray(c) && c.length === 2 && Number.isInteger(c[0]) && Number.isInteger(c[1]));
  if (!valid) return null;
  const key = keyOf(data.c);
  const cells = family.variants.find((v) => keyOf(v) === key);
  return cells ? makePiece(family, cells) : null;
}

export const pieceToData = (piece) => ({ f: piece.family, c: piece.cells.map((c) => [c[0], c[1]]) });
