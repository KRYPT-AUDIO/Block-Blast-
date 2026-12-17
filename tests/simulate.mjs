// Difficulty simulator. Usage: node tests/simulate.mjs [games=300]
// Plays seeded games with a greedy bot (the same evaluator as the Hint button)
// and a random-placement bot, then prints survival statistics.
import { Game } from '../src/game.js';
import { findBestMove } from '../src/hint.js';
import { createRng } from '../src/rng.js';

const GAMES = Number(process.argv[2]) || 300;
const MOVE_CAP = 2000;

function playGreedy(seed) {
  const g = new Game({ rng: createRng(seed) });
  while (g.status === 'playing' && g.moves < MOVE_CAP) {
    const opts = g.tray.map((piece, slot) => (piece ? { slot, piece } : null)).filter(Boolean);
    const m = findBestMove(g.board, opts);
    if (!m) break;
    g.place(m.slot, m.row, m.col);
  }
  return g;
}

function playRandom(seed) {
  const rng = createRng('r' + seed);
  const g = new Game({ rng: createRng(seed) });
  while (g.status === 'playing' && g.moves < MOVE_CAP) {
    const spots = [];
    g.tray.forEach((p, slot) => {
      if (!p) return;
      for (let r = 0; r + p.height <= 10; r++) for (let c = 0; c + p.width <= 10; c++) if (g.board.canPlace(p.cells, r, c)) spots.push([slot, r, c]);
    });
    const [slot, r, c] = spots[Math.floor(rng() * spots.length)];
    g.place(slot, r, c);
  }
  return g;
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
function report(name, play) {
  const runs = [];
  for (let i = 0; i < GAMES; i++) runs.push(play(`sim-${i}`));
  const moves = runs.map((g) => g.moves);
  const scores = runs.map((g) => g.score);
  const early = moves.filter((m) => m < 15).length;
  const capped = runs.filter((g) => g.status === 'playing').length;
  console.log(
    `${name.padEnd(7)} games=${GAMES}  moves avg ${(moves.reduce((a, b) => a + b, 0) / GAMES).toFixed(1)} median ${median(moves)}` +
      `  score avg ${Math.round(scores.reduce((a, b) => a + b, 0) / GAMES)} median ${median(scores)}` +
      `  ended<15 moves ${((early / GAMES) * 100).toFixed(1)}%  hit cap ${capped}`,
  );
}
report('random', playRandom);
report('greedy', playGreedy);
