/**
 * board.js — grid state, placement validation and line clearing.
 * Pure logic: no DOM access, so it can be unit-tested in Node.
 */
export const BOARD_SIZE = 10;

export class Board {
  constructor(size = BOARD_SIZE) {
    this.size = size;
    /** 0 = empty, otherwise (colorIndex + 1). Stored row-major. */
    this.cells = new Uint8Array(size * size);
  }

  reset() {
    this.cells.fill(0);
  }

  clone() {
    const b = new Board(this.size);
    b.cells.set(this.cells);
    return b;
  }

  inBounds(row, col) {
    return row >= 0 && col >= 0 && row < this.size && col < this.size;
  }

  isFilled(row, col) {
    return this.cells[row * this.size + col] !== 0;
  }

  /** Color index of a filled cell, or -1 when empty. */
  colorAt(row, col) {
    return this.cells[row * this.size + col] - 1;
  }

  /** True only if every piece cell is inside the board and on an empty cell. */
  canPlace(cells, row, col) {
    if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
    for (const [dr, dc] of cells) {
      const r = row + dr;
      const c = col + dc;
      if (!this.inBounds(r, c) || this.isFilled(r, c)) return false;
    }
    return true;
  }

  /** Writes the piece onto the grid. Caller must have validated with canPlace. */
  place(cells, row, col, colorIndex) {
    for (const [dr, dc] of cells) {
      this.cells[(row + dr) * this.size + (col + dc)] = colorIndex + 1;
    }
  }

  /** Rows/columns that would be complete if the piece were placed (no mutation). */
  linesCompletedBy(cells, row, col) {
    const placed = new Set(cells.map(([dr, dc]) => (row + dr) * this.size + (col + dc)));
    const rows = new Set(cells.map(([dr]) => row + dr));
    const cols = new Set(cells.map(([, dc]) => col + dc));
    const full = (r, c) => this.cells[r * this.size + c] !== 0 || placed.has(r * this.size + c);
    const fullRows = [];
    const fullCols = [];
    for (const r of rows) {
      let ok = true;
      for (let c = 0; c < this.size && ok; c++) ok = full(r, c);
      if (ok) fullRows.push(r);
    }
    for (const c of cols) {
      let ok = true;
      for (let r = 0; r < this.size && ok; r++) ok = full(r, c);
      if (ok) fullCols.push(c);
    }
    fullRows.sort((a, b) => a - b);
    fullCols.sort((a, b) => a - b);
    return { rows: fullRows, cols: fullCols };
  }

  /** All currently complete rows and columns. */
  findCompleteLines() {
    const rows = [];
    const cols = [];
    for (let r = 0; r < this.size; r++) {
      let ok = true;
      for (let c = 0; c < this.size && ok; c++) ok = this.isFilled(r, c);
      if (ok) rows.push(r);
    }
    for (let c = 0; c < this.size; c++) {
      let ok = true;
      for (let r = 0; r < this.size && ok; r++) ok = this.isFilled(r, c);
      if (ok) cols.push(c);
    }
    return { rows, cols };
  }

  /**
   * Clears the given lines simultaneously (so crossing lines all vanish together).
   * Returns the distinct cleared cells with their colors.
   */
  clearLines({ rows, cols }) {
    const seen = new Set();
    const cleared = [];
    const collect = (r, c) => {
      const idx = r * this.size + c;
      if (seen.has(idx) || this.cells[idx] === 0) return;
      seen.add(idx);
      cleared.push({ row: r, col: c, color: this.cells[idx] - 1 });
    };
    for (const r of rows) for (let c = 0; c < this.size; c++) collect(r, c);
    for (const c of cols) for (let r = 0; r < this.size; r++) collect(r, c);
    for (const { row, col } of cleared) this.cells[row * this.size + col] = 0;
    return cleared;
  }

  /** True if the piece fits at any position on the board. */
  canPlaceAnywhere(cells) {
    let h = 0;
    let w = 0;
    for (const [dr, dc] of cells) {
      h = Math.max(h, dr + 1);
      w = Math.max(w, dc + 1);
    }
    for (let r = 0; r + h <= this.size; r++) {
      for (let c = 0; c + w <= this.size; c++) {
        if (this.canPlace(cells, r, c)) return true;
      }
    }
    return false;
  }

  filledCount() {
    let n = 0;
    for (const v of this.cells) if (v) n++;
    return n;
  }

  fillRatio() {
    return this.filledCount() / this.cells.length;
  }

  isEmpty() {
    return this.filledCount() === 0;
  }
}
