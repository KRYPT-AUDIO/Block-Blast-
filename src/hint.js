/**
 * hint.js — greedy move evaluation shared by the Hint button and the
 * difficulty simulator (tests/simulate.mjs). Pure logic.
 */
import { lineScore } from './game.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Lower is worse: penalises isolated holes and ragged edges. */
function boardPenalty(board) {
  const n = board.size;
  let holes = 0;
  let edges = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const filled = board.isFilled(r, c);
      let open = 0;
      for (const [dr, dc] of DIRS) {
        const rr = r + dr;
        const cc = c + dc;
        if (!board.inBounds(rr, cc)) continue;
        const nf = board.isFilled(rr, cc);
        if (nf !== filled) edges++;
        if (!nf) open++;
      }
      if (!filled && open === 0) holes++;
    }
  }
  return holes * 7 + edges * 0.35;
}

/**
 * @param {import('./board.js').Board} board
 * @param {{slot:number, piece:object}[]} options  pieces that may be played
 * @returns {{slot:number,row:number,col:number,score:number}|null}
 */
export function findBestMove(board, options) {
  let best = null;
  for (const { slot, piece } of options) {
    for (let r = 0; r + piece.height <= board.size; r++) {
      for (let c = 0; c + piece.width <= board.size; c++) {
        if (!board.canPlace(piece.cells, r, c)) continue;
        const lines = board.linesCompletedBy(piece.cells, r, c);
        const n = lines.rows.length + lines.cols.length;
        const trial = board.clone();
        trial.place(piece.cells, r, c, piece.color);
        if (n) trial.clearLines(lines);
        let score = lineScore(n) * 4 - boardPenalty(trial);
        for (const other of options) {
          if (other.slot !== slot && !trial.canPlaceAnywhere(other.piece.cells)) score -= 25;
        }
        if (trial.isEmpty()) score += 60;
        if (!best || score > best.score) best = { slot, row: r, col: c, score };
      }
    }
  }
  return best;
}
