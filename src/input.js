/**
 * input.js — pointer (mouse/touch/pen) and keyboard interaction.
 *
 * Ways to place a piece:
 *  1. Drag a tray piece onto the board and release.
 *  2. Select a piece (tap/click it), then click the board (mouse) or tap the
 *     board to preview and tap the preview again to confirm (touch/pen).
 *  3. Keyboard: 1/2/3 (or Enter on a tray button) selects, arrows move,
 *     Enter/Space places, Esc cancels.
 */
const DRAG_THRESHOLD = 7;

export class Input {
  /**
   * @param {object} o
   * @param {import('./game.js').Game} o.game
   * @param {import('./render.js').Renderer} o.renderer
   * @param {HTMLElement} o.boardEl
   * @param {HTMLElement[]} o.slotEls
   * @param {{change:Function, place:Function, pick:Function, say:Function,
   *          togglePause:Function, toggleSound:Function, undo:Function, hint:Function,
   *          hasOpenDialog:Function}} o.actions
   */
  constructor({ game, renderer, boardEl, slotEls, actions }) {
    this.game = game;
    this.renderer = renderer;
    this.boardEl = boardEl;
    this.slotEls = slotEls;
    this.actions = actions;
    this.selected = null;
    this.hover = null; // {row, col, valid, lines, piece, source}
    this.dragging = null; // slot index while a drag is active
    this.drag = null;
    this.kbd = null;

    slotEls.forEach((el, i) => this._bindSlot(el, i));
    this._bindBoard();
    document.addEventListener('keydown', (e) => this._onDocKey(e));
  }

  reset() {
    this._endDrag();
    this.selected = null;
    this.hover = null;
    this.kbd = null;
    this.actions.change();
  }

  /** Call after the game state changed (e.g. a piece was used). */
  sync() {
    if (this.selected !== null && !this.game.tray[this.selected]) this.selected = null;
    if (this.game.status !== 'playing') {
      this._endDrag();
      this.hover = null;
    }
    if (this.selected === null) this.hover = null;
  }

  /** Preview a suggested move (Hint button): selects the piece and shows where it fits. */
  showHint(slot, row, col) {
    if (this.game.status !== 'playing' || !this.game.tray[slot]) return;
    this.selected = slot;
    this.kbd = { row, col };
    this._setHover(row, col, 'hint');
    this.actions.change();
  }

  /* ------------------------- selection helpers ---------------------- */

  select(slot, { keyboard = false } = {}) {
    if (this.game.status !== 'playing') return;
    const piece = this.game.tray[slot];
    if (!piece) return;
    this.selected = slot;
    this.hover = null;
    this.actions.pick();
    if (keyboard) {
      this.kbd = {
        row: Math.floor((this.game.board.size - piece.height) / 2),
        col: Math.floor((this.game.board.size - piece.width) / 2),
      };
      this._setHover(this.kbd.row, this.kbd.col, 'kbd');
      this.actions.say(
        `Piece ${slot + 1} selected, ${piece.label}. Use the arrow keys to move it, Enter to place, Escape to cancel.`,
      );
      this.boardEl.focus({ preventScroll: true });
    }
    this.actions.change();
  }

  deselect() {
    if (this.selected === null) return;
    this.selected = null;
    this.hover = null;
    this.actions.change();
  }

  _setHover(row, col, source) {
    const piece = this.selected !== null ? this.game.tray[this.selected] : null;
    if (!piece || row === null) {
      this.hover = null;
      return;
    }
    const ev = this.game.evaluate(this.selected, row, col);
    this.hover = { row, col, valid: ev.valid, lines: ev.lines, piece, source };
  }

  _tryPlace(row, col) {
    const slot = this.selected;
    if (slot === null) return false;
    const ok = this.actions.place(slot, row, col);
    if (ok) {
      this.selected = null;
      this.hover = null;
      this.kbd = null;
    } else {
      // Illegal move: keep the piece selected so the player can try another spot.
      this._setHover(row, col, this.hover ? this.hover.source : 'pointer');
    }
    this.sync();
    this.actions.change();
    return ok;
  }

  /** Anchor so the piece is centred on a fractional board position, clamped inside the board. */
  _anchorCentered(cellRow, cellCol, piece) {
    const n = this.game.board.size;
    if (cellRow < -0.001 || cellCol < -0.001 || cellRow > n + 0.001 || cellCol > n + 0.001) return null;
    return this._clampAnchor(Math.round(cellRow - piece.height / 2), Math.round(cellCol - piece.width / 2), piece);
  }

  _clampAnchor(row, col, piece) {
    const n = this.game.board.size;
    return {
      row: Math.max(0, Math.min(n - piece.height, row)),
      col: Math.max(0, Math.min(n - piece.width, col)),
    };
  }

  /* ------------------------------- tray ----------------------------- */

  _bindSlot(el, slot) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button > 0) return;
      if (this.game.status !== 'playing' || this.actions.hasOpenDialog()) return;
      const piece = this.game.tray[slot];
      if (!piece || this.drag) return;
      this.drag = {
        slot,
        pointerId: e.pointerId,
        type: e.pointerType || 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        wasSelected: this.selected === slot,
        size: null,
      };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
      if (!this.drag.wasSelected) this.select(slot);
    });

    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.pointerId !== e.pointerId) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
        d.active = true;
        this.dragging = d.slot;
        this.selected = d.slot;
        d.size = this.renderer.showGhost(this.game.tray[d.slot]);
        this.actions.change();
      }
      e.preventDefault();
      this._dragTo(e.clientX, e.clientY);
    });

    const finish = (e, cancelled) => {
      const d = this.drag;
      if (!d || d.pointerId !== e.pointerId) return;
      const hover = this.hover;
      const wasActive = d.active;
      const wasSelected = d.wasSelected;
      this._endDrag();
      if (cancelled) {
        this.hover = null;
        this.actions.change();
        return;
      }
      if (wasActive) {
        if (hover && hover.source === 'drag') this._tryPlace(hover.row, hover.col);
        else this.deselect(); // dropped away from the board: just return the piece
        this.actions.change();
      } else if (wasSelected) {
        this.deselect(); // tapping the selected piece again toggles it off
      }
    };
    el.addEventListener('pointerup', (e) => finish(e, false));
    el.addEventListener('pointercancel', (e) => finish(e, true));
    el.addEventListener('lostpointercapture', (e) => {
      if (this.drag && this.drag.pointerId === e.pointerId && this.drag.active) finish(e, true);
    });

    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.selected === slot && this.kbd) this.deselect();
        else this.select(slot, { keyboard: true });
      }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _dragTo(x, y) {
    const d = this.drag;
    const piece = this.game.tray[d.slot];
    if (!piece) return;
    const m = this.renderer.boardMetrics();
    const w = piece.width * m.cell;
    const h = piece.height * m.cell;
    const left = x - w / 2;
    // touch/pen: lift the piece above the fingertip so it stays visible
    const top = d.type === 'mouse' ? y - h / 2 : y - h - m.cell * 1.1;
    this.renderer.moveGhost(left, top);

    // Piece centre decides whether we are "over the board" (half a cell of slack).
    const cx = left + w / 2;
    const cy = top + h / 2;
    const slack = m.cell * 0.5;
    const over = cx >= m.left - slack && cx <= m.left + m.width + slack && cy >= m.top - slack && cy <= m.top + m.height + slack;
    if (!over) {
      this.hover = null;
    } else {
      const a = this._clampAnchor(
        Math.round((top - m.top) / m.cell),
        Math.round((left - m.left) / m.cell),
        piece,
      );
      this._setHover(a.row, a.col, 'drag');
    }
    this.actions.change();
  }

  _endDrag() {
    if (this.drag) {
      const el = this.slotEls[this.drag.slot];
      try {
        el.releasePointerCapture(this.drag.pointerId);
      } catch {
        /* already released */
      }
    }
    this.drag = null;
    this.dragging = null;
    this.renderer.hideGhost();
  }

  /* ------------------------------- board ---------------------------- */

  _bindBoard() {
    const el = this.boardEl;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.drag || this.selected === null) return;
      if (this.game.status !== 'playing') return;
      const piece = this.game.tray[this.selected];
      const p = this.renderer.clientToCell(e.clientX, e.clientY);
      const a = piece && this._anchorCentered(p.row, p.col, piece);
      if (a) this._setHover(a.row, a.col, 'pointer');
      else this.hover = null;
      this.actions.change();
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && this.hover && this.hover.source === 'pointer') {
        this.hover = null;
        this.actions.change();
      }
    });
    el.addEventListener('pointerup', (e) => {
      if (e.button !== undefined && e.button > 0) return;
      if (this.drag || this.game.status !== 'playing' || this.actions.hasOpenDialog()) return;
      if (this.selected === null) {
        this.actions.say('Select a piece from the tray first.', { visual: true });
        return;
      }
      const piece = this.game.tray[this.selected];
      const p = this.renderer.clientToCell(e.clientX, e.clientY);
      const a = this._anchorCentered(p.row, p.col, piece);
      if (!a) return;
      if (e.pointerType === 'mouse') {
        this._tryPlace(a.row, a.col);
        return;
      }
      // touch / pen: tap inside an existing valid preview to confirm, otherwise move the preview
      const h = this.hover;
      const inside =
        h && h.valid && (h.source === 'tap' || h.source === 'hint') &&
        piece.cells.some(([dr, dc]) => h.row + dr === Math.floor(p.row) && h.col + dc === Math.floor(p.col));
      if (inside) {
        this._tryPlace(h.row, h.col);
      } else {
        this._setHover(a.row, a.col, 'tap');
        this.actions.change();
      }
    });
    el.addEventListener('keydown', (e) => this._onBoardKey(e));
    el.addEventListener('blur', () => {
      if (this.hover && this.hover.source === 'kbd') {
        this.hover = null;
        this.actions.change();
      }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _onBoardKey(e) {
    if (this.game.status !== 'playing') return;
    const dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (dirs[e.key]) {
      e.preventDefault();
      if (this.selected === null) {
        this.actions.say('Select a piece first: press 1, 2 or 3.', { visual: true });
        return;
      }
      const piece = this.game.tray[this.selected];
      const base = this.hover || this.kbd || { row: 0, col: 0 };
      const [dr, dc] = dirs[e.key];
      this.kbd = this._clampAnchor(base.row + dr, base.col + dc, piece);
      this._setHover(this.kbd.row, this.kbd.col, 'kbd');
      const h = this.hover;
      const n = h.lines.rows.length + h.lines.cols.length;
      this.actions.say(
        `Row ${h.row + 1}, column ${h.col + 1}: ${h.valid ? 'fits' : 'blocked'}${n ? `, clears ${n} line${n > 1 ? 's' : ''}` : ''}.`,
      );
      this.actions.change();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (this.selected === null) {
        this.actions.say('Select a piece first: press 1, 2 or 3.', { visual: true });
        return;
      }
      const base = this.hover || this.kbd;
      if (base) this._tryPlace(base.row, base.col);
    } else if (e.key === 'Escape' && this.selected !== null) {
      e.preventDefault();
      this.deselect();
      this.actions.say('Selection cancelled.');
    }
  }

  _onDocKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.actions.hasOpenDialog()) return;
    if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      this.actions.togglePause();
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      this.actions.toggleSound();
    } else if (e.key === 'z' || e.key === 'Z') {
      e.preventDefault();
      this.actions.undo();
    } else if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      this.actions.hint();
    } else if (e.key >= '1' && e.key <= '3') {
      const slot = Number(e.key) - 1;
      if (slot < this.slotEls.length) {
        e.preventDefault();
        this.select(slot, { keyboard: true });
      }
    }
  }
}
