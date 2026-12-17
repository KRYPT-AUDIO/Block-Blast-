// Run with: node tests/logic.test.mjs   (no dependencies)
import assert from 'node:assert/strict';
import { Board } from '../src/board.js';
import { allShapes, generateTray, randomPiece } from '../src/pieces.js';
import { Game, lineScore, streakMultiplier } from '../src/game.js';
import { loadBest, saveBest, saveGame, loadGame, clearGame, recordGame, loadStats, loadDailyBest, saveDailyBest } from '../src/storage.js';
import { createRng, dateKey } from '../src/rng.js';
import { findBestMove } from '../src/hint.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

t('canPlace rejects out-of-bounds and overlap', () => {
  const b = new Board();
  const sq = [[0, 0], [0, 1], [1, 0], [1, 1]];
  assert.equal(b.canPlace(sq, 0, 0), true);
  assert.equal(b.canPlace(sq, 9, 9), false);
  assert.equal(b.canPlace(sq, -1, 0), false);
  assert.equal(b.canPlace(sq, 8, 8), true);
  b.place(sq, 4, 4, 2);
  assert.equal(b.canPlace([[0, 0]], 5, 5), false);
  assert.equal(b.canPlace([[0, 0]], 6, 6), true);
});

t('row + column cleared together, no stale cells', () => {
  const b = new Board();
  for (let c = 0; c < 10; c++) if (c !== 3) b.place([[0, 0]], 2, c, 1);
  for (let r = 0; r < 10; r++) if (r !== 2) b.place([[0, 0]], r, 3, 4);
  const pred = b.linesCompletedBy([[0, 0]], 2, 3);
  assert.deepEqual(pred, { rows: [2], cols: [3] });
  b.place([[0, 0]], 2, 3, 0);
  const cleared = b.clearLines(b.findCompleteLines());
  assert.equal(cleared.length, 19);
  assert.equal(b.filledCount(), 0);
});

t('piece shapes are valid and normalized', () => {
  const shapes = allShapes();
  assert.ok(shapes.length === 37);
  for (const s of shapes) {
    assert.ok(Math.min(...s.cells.map((c) => c[0])) === 0);
    assert.ok(Math.min(...s.cells.map((c) => c[1])) === 0);
    assert.ok(s.cells.every(([r, c]) => r < 5 && c < 5));
  }
  const ids = new Set(allShapes().map((s) => s.family));
  for (const f of ['dot', 'line5', 'square3', 'corner3', 'step', 'tee', 'ell']) assert.ok(ids.has(f), f);
});

t('tray has 3 pieces, never all identical', () => {
  const rng = seeded(7);
  for (let i = 0; i < 300; i++) {
    const tray = generateTray(rng);
    assert.equal(tray.length, 3);
    assert.ok(!tray.every((p) => p.key === tray[0].key));
  }
});

t('scoring formulas', () => {
  assert.deepEqual([1, 2, 3, 4].map(lineScore), [10, 30, 60, 100]);
  assert.deepEqual([1, 2, 3, 5, 9].map(streakMultiplier), [1, 1.5, 2, 3, 3]);
});

t('game: place, score, refill after 3rd piece, illegal move rejected', () => {
  const g = new Game({ rng: seeded(3) });
  const startKeys = g.tray.map((p) => p.id);
  let placed = 0;
  outer: for (let slot = 0; slot < 3; slot++) {
    for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) {
      if (g.board.canPlace(g.tray[slot].cells, r, c)) {
        const size = g.tray[slot].size;
        const before = g.score;
        const res = g.place(slot, r, c);
        assert.ok(res);
        assert.ok(g.score >= before + size);
        placed++;
        if (slot < 2) assert.equal(res.refilled, false);
        continue outer;
      }
    }
  }
  assert.equal(placed, 3);
  assert.notDeepEqual(g.tray.map((p) => p && p.id), startKeys);
  assert.ok(g.tray.every(Boolean));
  assert.equal(g.place(0, -5, -5), null);
});

t('game over when no remaining piece fits; checks every piece', () => {
  const g = new Game({ rng: seeded(11) });
  // Fill everything except isolated single cells via checkerboard so only a dot could fit.
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if ((r + c) % 2 === 0) g.board.place([[0, 0]], r, c, 0);
  g.tray = [randomPieceOfSize(2), randomPieceOfSize(3), randomPieceOfSize(4)];
  assert.equal(g.hasMoves(), false);
  // Now give a dot as the last piece: the game is not over.
  g.tray = [randomPieceOfSize(2), null, randomPieceOfSize(1)];
  assert.equal(g.hasMoves(), true);
  const res = g.place(2, 0, 1);
  assert.ok(res.gameOver);
  assert.equal(g.status, 'over');
  assert.equal(g.place(0, 0, 0), null);
});

function randomPieceOfSize(size) {
  const rng = seeded(size * 13);
  for (let i = 0; i < 5000; i++) {
    const p = randomPiece(rng);
    if (p.size === size) return p;
  }
  throw new Error('no piece');
}

t('best score tracked and storage tolerates bad data', () => {
  let saved = -1;
  const g = new Game({ rng: seeded(5), bestScore: 5, onBestChange: (b) => (saved = b) });
  const spot = (() => { for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (g.board.canPlace(g.tray[0].cells, r, c)) return [r, c]; })();
  g.place(0, ...spot);
  assert.equal(g.best, Math.max(5, g.score));
  if (g.score > 5) assert.equal(saved, g.score);
  assert.equal(loadBest(), 0); // Node has no localStorage → memory fallback, nothing saved yet
  saveBest(42);
  assert.equal(loadBest(), 42);
  globalThis.localStorage = { getItem: () => 'garbage', setItem() { throw new Error('quota'); } };
  saveBest(7); // must not throw
  assert.equal(loadBest(), 7);
  globalThis.localStorage = { getItem: () => '-5', setItem() {} };
  saveBest(0);
  globalThis.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(loadBest(), 0);
  delete globalThis.localStorage;
});

const firstSpot = (g, slot) => { const p = g.tray[slot]; for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (g.board.canPlace(p.cells, r, c)) return [r, c]; };
const playOne = (g) => { for (let s = 0; s < 3; s++) if (g.tray[s]) return g.place(s, ...firstSpot(g, s)); };

t('undo restores board, tray, score and is limited to 3', () => {
  const g = new Game({ rng: seeded(21) });
  const before = JSON.stringify(g._snapshot());
  playOne(g);
  assert.notEqual(JSON.stringify(g._snapshot()), before);
  assert.equal(g.undo(), true);
  assert.equal(JSON.stringify(g._snapshot()), before);
  assert.equal(g.undosLeft, 2);
  for (let i = 0; i < 5; i++) playOne(g);
  let ok = 0;
  while (g.undo()) ok++;
  assert.equal(ok, 2); // 2 left of 3
  assert.equal(g.undosLeft, 0);
  assert.equal(g.canUndo(), false);
});

t('undo after game over resumes play', () => {
  const g = new Game({ rng: seeded(11) });
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if ((r + c) % 2 === 0) g.board.place([[0, 0]], r, c, 0);
  g.tray = [randomPieceOfSize(2), null, randomPieceOfSize(1)];
  g.place(2, 0, 1);
  assert.equal(g.status, 'over');
  assert.equal(g.undo(), true);
  assert.equal(g.status, 'playing');
  assert.equal(g.board.isFilled(0, 1), false);
});

t('save → restore round-trips; invalid data rejected without side effects', () => {
  const g = new Game({ rng: seeded(33) });
  for (let i = 0; i < 7; i++) playOne(g);
  const data = JSON.parse(JSON.stringify(g.toJSON()));
  const h = new Game({ rng: seeded(99) });
  assert.equal(h.restore(data), true);
  assert.equal(h.score, g.score);
  assert.deepEqual(Array.from(h.board.cells), Array.from(g.board.cells));
  assert.deepEqual(h.tray.map((p) => p && p.key), g.tray.map((p) => p && p.key));
  assert.equal(h.undosLeft, g.undosLeft);
  assert.equal(h.history.length, g.history.length);
  assert.equal(h.undo(), true);
  const snapshot = JSON.stringify(h.toJSON());
  const bad = [null, {}, { ...data, v: 2 }, { ...data, board: [1, 2] }, { ...data, tray: [null, null] },
    { ...data, score: -3 }, { ...data, tray: [{ f: 'dot', c: [[0, 0], [5, 5]] }, null, null] },
    { ...data, board: data.board.map(() => 99) }, { ...data, mode: 'x' }, { ...data, history: [{ board: [] }] }];
  for (const b of bad) assert.equal(h.restore(b), false);
  assert.equal(JSON.stringify(h.toJSON()), snapshot);
});

t('daily mode is deterministic, and survives save/restore + undo', () => {
  const run = () => { const g = new Game(); g.newGame({ mode: 'daily', seed: '2030-01-02' }); const keys = []; for (let i = 0; i < 12; i++) { keys.push(g.tray.map((p) => p && p.key).join()); playOne(g); } return keys; };
  assert.deepEqual(run(), run());
  const g = new Game(); g.newGame({ mode: 'daily', seed: '2030-01-02' });
  for (let i = 0; i < 4; i++) playOne(g);
  const h = new Game(); assert.equal(h.restore(JSON.parse(JSON.stringify(g.toJSON()))), true);
  assert.equal(h.mode, 'daily');
  for (let i = 0; i < 6; i++) { playOne(g); playOne(h); }
  assert.deepEqual(h.tray.map((p) => p && p.key), g.tray.map((p) => p && p.key));
  assert.equal(h.score, g.score);
  assert.notEqual(createRng('a')(), createRng('b')());
  assert.match(dateKey(), /^\d{4}-\d{2}-\d{2}$/);
});

t('hint returns a legal move; stats + daily best + saved game storage', () => {
  const g = new Game({ rng: seeded(8) });
  const best = findBestMove(g.board, g.tray.map((piece, slot) => ({ slot, piece })));
  assert.ok(best && g.evaluate(best.slot, best.row, best.col).valid);
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if ((r + c) % 2 === 0) g.board.place([[0, 0]], r, c, 0);
  assert.equal(findBestMove(g.board, [{ slot: 0, piece: randomPieceOfSize(4) }]), null);
  recordGame({ score: 100, lines: 4, moves: 20, maxStreak: 2, daily: true });
  recordGame({ score: 50, lines: 1, moves: 9, maxStreak: 5, daily: false });
  assert.deepEqual(loadStats(), { played: 2, dailyPlayed: 1, totalScore: 150, lines: 5, moves: 29, maxStreak: 5 });
  saveDailyBest('2030-01-02', 321);
  assert.equal(loadDailyBest('2030-01-02'), 321);
  assert.equal(loadDailyBest('nope'), 0);
  saveGame({ hello: 1 });
  assert.deepEqual(loadGame(), { hello: 1 });
  clearGame();
  assert.equal(loadGame(), null);
});

console.log(`\n${n} tests passed`);
