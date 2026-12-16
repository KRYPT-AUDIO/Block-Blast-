/**
 * game.js — game state and turn flow (score, tray, game over).
 * Pure logic: no DOM access.
 */
import { Board } from './board.js';
import { generateTray } from './pieces.js';

export const TRAY_SIZE = 3;
export const CLEAN_SWEEP_BONUS = 100;

/** 1 line = 10, 2 = 30, 3 = 60, 4 = 100 ... (10 × n(n+1)/2). */
export function lineScore(lineCount) {
  return (10 * lineCount * (lineCount + 1)) / 2;
}

/** Streak 1 = ×1, 2 = ×1.5, 3 = ×2 ... capped at ×3. */
export function streakMultiplier(streak) {
  return 1 + 0.5 * (Math.min(Math.max(streak, 1), 5) - 1);
}

const NO_LINES = Object.freeze({ rows: [], cols: [] });

export class Game {
  constructor({ rng = Math.random, bestScore = 0, onBestChange = () => {} } = {}) {
    this.rng = rng;
    this.best = Number.isFinite(bestScore) && bestScore > 0 ? Math.floor(bestScore) : 0;
    this.onBestChange = onBestChange;
    this.board = new Board();
    this.newGame();
  }

  newGame() {
    this.board.reset();
    this.score = 0;
    this.streak = 0;
    this.moves = 0;
    this.linesCleared = 0;
    this.status = 'playing'; // 'playing' | 'paused' | 'over'
    this.bestAtStart = this.best;
    this.tray = this._refill();
  }

  get newBest() {
    return this.score > 0 && this.best > this.bestAtStart;
  }

  _refill() {
    return generateTray(this.rng, {
      count: TRAY_SIZE,
      fill: this.board.fillRatio(),
      canFit: (p) => this.board.canPlaceAnywhere(p.cells),
    });
  }

  pause() {
    if (this.status === 'playing') this.status = 'paused';
  }

  resume() {
    if (this.status === 'paused') this.status = 'playing';
  }

  /** Can the piece in this tray slot be placed anywhere? */
  slotFits(slot) {
    const piece = this.tray[slot];
    return !!piece && this.board.canPlaceAnywhere(piece.cells);
  }

  hasMoves() {
    return this.tray.some((_, i) => this.slotFits(i));
  }

  /** Validity + lines that would clear, without changing any state. */
  evaluate(slot, row, col) {
    const piece = this.tray[slot];
    if (!piece || this.status !== 'playing') return { valid: false, lines: NO_LINES };
    if (!this.board.canPlace(piece.cells, row, col)) return { valid: false, lines: NO_LINES };
    return { valid: true, lines: this.board.linesCompletedBy(piece.cells, row, col) };
  }

  /**
   * Attempts to place the piece in `slot` with its top-left at (row, col).
   * Returns a result object, or null if the move is illegal (state untouched).
   */
  place(slot, row, col) {
    if (this.status !== 'playing') return null;
    const piece = this.tray[slot];
    if (!piece || !this.board.canPlace(piece.cells, row, col)) return null;

    this.board.place(piece.cells, row, col, piece.color);
    const full = this.board.findCompleteLines();
    const lineCount = full.rows.length + full.cols.length;
    const cleared = lineCount ? this.board.clearLines(full) : [];

    this.moves++;
    this.streak = lineCount ? this.streak + 1 : 0;
    const multiplier = lineCount ? streakMultiplier(this.streak) : 1;
    const placementPoints = piece.size;
    const linePoints = lineCount ? Math.round(lineScore(lineCount) * multiplier) : 0;
    const boardCleared = lineCount > 0 && this.board.isEmpty();
    const sweepPoints = boardCleared ? CLEAN_SWEEP_BONUS : 0;
    const gained = placementPoints + linePoints + sweepPoints;
    this.score += gained;
    this.linesCleared += lineCount;

    let newBestNow = false;
    if (this.score > this.best) {
      this.best = this.score;
      newBestNow = true;
      this.onBestChange(this.best);
    }

    this.tray[slot] = null;
    let refilled = false;
    if (this.tray.every((p) => p === null)) {
      this.tray = this._refill();
      refilled = true;
    }

    const gameOver = !this.hasMoves();
    if (gameOver) this.status = 'over';

    return {
      slot,
      piece,
      row,
      col,
      lines: full,
      lineCount,
      cleared,
      streak: this.streak,
      multiplier,
      placementPoints,
      linePoints,
      sweepPoints,
      gained,
      boardCleared,
      refilled,
      gameOver,
      newBest: newBestNow,
    };
  }
}
