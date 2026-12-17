/**
 * game.js — game state and turn flow (score, tray, undo, save/restore, game over).
 * Pure logic: no DOM access.
 */
import { Board } from './board.js';
import { generateTray, pieceFromData, pieceToData } from './pieces.js';
import { createRng } from './rng.js';

export const TRAY_SIZE = 3;
export const MAX_UNDOS = 3;
export const CLEAN_SWEEP_BONUS = 100;
const MAX_HISTORY = MAX_UNDOS;

/** 1 line = 10, 2 = 30, 3 = 60, 4 = 100 ... (10 × n(n+1)/2). */
export function lineScore(lineCount) {
  return (10 * lineCount * (lineCount + 1)) / 2;
}

/** Streak 1 = ×1, 2 = ×1.5, 3 = ×2 ... capped at ×3. */
export function streakMultiplier(streak) {
  return 1 + 0.5 * (Math.min(Math.max(streak, 1), 5) - 1);
}

const NO_LINES = Object.freeze({ rows: [], cols: [] });
const isCount = (n) => Number.isSafeInteger(n) && n >= 0 && n < 1e9;

export class Game {
  constructor({ rng = Math.random, bestScore = 0, onBestChange = () => {} } = {}) {
    this.baseRng = rng;
    this.best = Number.isFinite(bestScore) && bestScore > 0 ? Math.floor(bestScore) : 0;
    this.onBestChange = onBestChange;
    this.board = new Board();
    this.newGame();
  }

  /**
   * @param {{mode?: 'classic'|'daily', seed?: string|null, best?: number}} opts
   * Daily games use a PRNG seeded from the date so everyone gets the same pieces.
   */
  newGame({ mode = 'classic', seed = null, best } = {}) {
    this.mode = mode;
    this.seed = mode === 'daily' ? seed : null;
    this.rng = mode === 'daily' ? createRng(`emberline-daily-${seed}`) : this.baseRng;
    if (Number.isFinite(best)) this.best = Math.max(0, Math.floor(best));
    this.board.reset();
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.moves = 0;
    this.linesCleared = 0;
    this.undosLeft = MAX_UNDOS;
    this.history = [];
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

  /* ------------------------- snapshots / undo ------------------------ */

  _rngState() {
    return typeof this.rng.state === 'number' ? this.rng.state : null;
  }

  _snapshot() {
    return {
      board: Array.from(this.board.cells),
      tray: this.tray.map((p) => (p ? pieceToData(p) : null)),
      score: this.score,
      streak: this.streak,
      maxStreak: this.maxStreak,
      moves: this.moves,
      linesCleared: this.linesCleared,
      rngState: this._rngState(),
    };
  }

  /** Validates and applies a snapshot. Returns false (leaving state untouched) if it is malformed. */
  _applySnapshot(s) {
    if (!s || !Array.isArray(s.board) || s.board.length !== this.board.cells.length) return false;
    if (!s.board.every((v) => Number.isInteger(v) && v >= 0 && v <= 7)) return false;
    if (!Array.isArray(s.tray) || s.tray.length !== TRAY_SIZE) return false;
    const tray = s.tray.map((d) => (d === null ? null : pieceFromData(d)));
    if (tray.some((p, i) => p === null && s.tray[i] !== null)) return false;
    if (![s.score, s.streak, s.maxStreak, s.moves, s.linesCleared].every(isCount)) return false;
    this.board.cells.set(s.board);
    this.tray = tray;
    this.score = s.score;
    this.streak = s.streak;
    this.maxStreak = s.maxStreak;
    this.moves = s.moves;
    this.linesCleared = s.linesCleared;
    if (s.rngState !== null && s.rngState !== undefined && typeof this.rng.state === 'number') {
      this.rng.state = s.rngState;
    }
    return true;
  }

  canUndo() {
    return this.undosLeft > 0 && this.history.length > 0 && this.status !== 'paused';
  }

  /** Reverts the last move (also works right after game over). Limited to MAX_UNDOS per game. */
  undo() {
    if (!this.canUndo()) return false;
    const snap = this.history[this.history.length - 1];
    if (!this._applySnapshot(snap)) return false;
    this.history.pop();
    this.undosLeft--;
    this.status = 'playing';
    return true;
  }

  /* --------------------------- save / restore ------------------------ */

  toJSON() {
    return {
      v: 1,
      mode: this.mode,
      seed: this.seed,
      bestAtStart: this.bestAtStart,
      undosLeft: this.undosLeft,
      over: this.status === 'over',
      ...this._snapshot(),
      history: this.history,
    };
  }

  /** Restores a saved game. Returns false (state untouched) if the data is invalid. */
  restore(data) {
    try {
      if (!data || data.v !== 1) return false;
      if (data.mode !== 'classic' && data.mode !== 'daily') return false;
      if (data.mode === 'daily' && !/^\d{4}-\d{2}-\d{2}$/.test(String(data.seed))) return false;
      if (!isCount(data.undosLeft) || data.undosLeft > MAX_UNDOS || !isCount(data.bestAtStart)) return false;
      const history = Array.isArray(data.history) ? data.history.slice(-MAX_HISTORY) : [];
      const probe = new Game({ rng: this.baseRng });
      probe.mode = data.mode;
      probe.rng = data.mode === 'daily' ? createRng(`emberline-daily-${data.seed}`, data.rngState) : this.baseRng;
      if (!probe._applySnapshot(data)) return false;
      if (!history.every((h) => probe._applySnapshot(h))) return false;
      // all valid → commit
      this.mode = data.mode;
      this.seed = data.mode === 'daily' ? data.seed : null;
      this.rng = data.mode === 'daily' ? createRng(`emberline-daily-${data.seed}`, data.rngState) : this.baseRng;
      this._applySnapshot(data);
      this.history = history;
      this.undosLeft = data.undosLeft;
      this.bestAtStart = data.bestAtStart;
      this.best = Math.max(this.best, this.score);
      this.status = this.hasMoves() ? 'playing' : 'over';
      return true;
    } catch {
      return false;
    }
  }

  /* -------------------------------- moves ---------------------------- */

  /**
   * Attempts to place the piece in `slot` with its top-left at (row, col).
   * Returns a result object, or null if the move is illegal (state untouched).
   */
  place(slot, row, col) {
    if (this.status !== 'playing') return null;
    const piece = this.tray[slot];
    if (!piece || !this.board.canPlace(piece.cells, row, col)) return null;

    this.history.push(this._snapshot());
    if (this.history.length > MAX_HISTORY) this.history.shift();

    this.board.place(piece.cells, row, col, piece.color);
    const full = this.board.findCompleteLines();
    const lineCount = full.rows.length + full.cols.length;
    const cleared = lineCount ? this.board.clearLines(full) : [];

    this.moves++;
    this.streak = lineCount ? this.streak + 1 : 0;
    this.maxStreak = Math.max(this.maxStreak, this.streak);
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
