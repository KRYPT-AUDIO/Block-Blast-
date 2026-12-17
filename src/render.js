/**
 * render.js — canvas drawing, effects and coordinate mapping.
 * Draws the board, tray pieces and the drag ghost. Cell size is derived from
 * the canvas' CSS size every time, so mapping stays correct at any viewport
 * size and devicePixelRatio.
 */
import { BOARD_SIZE } from './board.js';

export const PALETTE = [
  { base: '#ee7b4d', light: '#ffb287', dark: '#9c3d1b' }, // ember
  { base: '#2fb5a5', light: '#7fe3d4', dark: '#12665c' }, // teal
  { base: '#e9b93a', light: '#ffe08a', dark: '#946e0c' }, // saffron
  { base: '#a56bd0', light: '#d3a7f2', dark: '#5f2f87' }, // plum
  { base: '#7fb54a', light: '#b8e386', dark: '#41691b' }, // moss
  { base: '#4a8fe0', light: '#93c2fb', dark: '#1f4f8d' }, // azure
  { base: '#e0587e', light: '#ff9cb8', dark: '#8f2347' }, // rose
];

const THEME = { gold: '#ffd27a', danger: '#ff6b5e' };

const BOARD_THEMES = {
  dark: { boardBg: '#1d1512', cellA: '#2b211d', cellB: '#271e1a', cellEdge: 'rgba(255,255,255,0.04)', dash: 'rgba(243,230,216,0.25)' },
  light: { boardBg: '#d9c3a8', cellA: '#ead9c1', cellB: '#e4d1b7', cellEdge: 'rgba(60,30,10,0.10)', dash: 'rgba(60,30,10,0.3)' },
};

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Each color family has its own glyph, so tiles differ by more than hue. */
function drawGlyph(ctx, idx, cx, cy, s) {
  ctx.save();
  ctx.strokeStyle = 'rgba(40,16,8,0.4)';
  ctx.fillStyle = 'rgba(40,16,8,0.4)';
  ctx.lineWidth = Math.max(1.2, s * 0.07);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const u = s * 0.14;
  ctx.beginPath();
  switch (idx) {
    case 0: // dot
      ctx.arc(cx, cy, u * 0.85, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 1: // bars
      for (const dy of [-1, 0, 1]) {
        ctx.moveTo(cx - u * 1.1, cy + dy * u * 0.95);
        ctx.lineTo(cx + u * 1.1, cy + dy * u * 0.95);
      }
      ctx.stroke();
      break;
    case 2: // ring square
      roundRect(ctx, cx - u, cy - u, u * 2, u * 2, u * 0.35);
      ctx.stroke();
      break;
    case 3: // triangle
      ctx.moveTo(cx, cy - u * 1.1);
      ctx.lineTo(cx + u * 1.1, cy + u * 0.85);
      ctx.lineTo(cx - u * 1.1, cy + u * 0.85);
      ctx.closePath();
      ctx.stroke();
      break;
    case 4: // diamond
      ctx.moveTo(cx, cy - u * 1.2);
      ctx.lineTo(cx + u * 1.2, cy);
      ctx.lineTo(cx, cy + u * 1.2);
      ctx.lineTo(cx - u * 1.2, cy);
      ctx.closePath();
      ctx.stroke();
      break;
    case 5: // plus
      ctx.moveTo(cx - u * 1.1, cy);
      ctx.lineTo(cx + u * 1.1, cy);
      ctx.moveTo(cx, cy - u * 1.1);
      ctx.lineTo(cx, cy + u * 1.1);
      ctx.stroke();
      break;
    default: // zigzag
      ctx.moveTo(cx - u * 1.3, cy + u * 0.6);
      ctx.lineTo(cx - u * 0.45, cy - u * 0.6);
      ctx.lineTo(cx + u * 0.45, cy + u * 0.6);
      ctx.lineTo(cx + u * 1.3, cy - u * 0.6);
      ctx.stroke();
  }
  ctx.restore();
}

export function drawTile(ctx, x, y, s, colorIdx, alpha = 1) {
  const p = PALETTE[colorIdx % PALETTE.length];
  const pad = s * 0.05;
  const w = s - pad * 2;
  const r = s * 0.2;
  ctx.save();
  ctx.globalAlpha *= alpha;
  roundRect(ctx, x + pad, y + pad + s * 0.05, w, w - s * 0.05, r);
  ctx.fillStyle = p.dark;
  ctx.fill();
  const g = ctx.createLinearGradient(0, y + pad, 0, y + pad + w);
  g.addColorStop(0, p.light);
  g.addColorStop(1, p.base);
  roundRect(ctx, x + pad, y + pad, w, w - s * 0.07, r);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.035);
  roundRect(ctx, x + pad + s * 0.03, y + pad + s * 0.03, w - s * 0.06, w - s * 0.13, r * 0.8);
  ctx.stroke();
  drawGlyph(ctx, colorIdx, x + s / 2, y + s / 2 - s * 0.02, s);
  ctx.restore();
}

function drawCheck(ctx, cx, cy, s) {
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.17, cy);
  ctx.lineTo(cx - s * 0.04, cy + s * 0.13);
  ctx.lineTo(cx + s * 0.2, cy - s * 0.14);
  ctx.stroke();
  ctx.restore();
}

function drawCross(ctx, cx, cy, s, color = '#fff') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.17, cy - s * 0.17);
  ctx.lineTo(cx + s * 0.17, cy + s * 0.17);
  ctx.moveTo(cx + s * 0.17, cy - s * 0.17);
  ctx.lineTo(cx - s * 0.17, cy + s * 0.17);
  ctx.stroke();
  ctx.restore();
}

function prepareCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  return { cssW: rect.width, cssH: rect.height, dpr };
}

export class Renderer {
  /**
   * @param {{boardCanvas:HTMLCanvasElement, slotCanvases:HTMLCanvasElement[],
   *          ghostCanvas:HTMLCanvasElement, getView:()=>object}} opts
   */
  constructor({ boardCanvas, slotCanvases, ghostCanvas, getView }) {
    this.canvas = boardCanvas;
    this.ctx = boardCanvas.getContext('2d');
    this.slotCanvases = slotCanvases;
    this.ghostCanvas = ghostCanvas;
    this.getView = getView;
    this.size = BOARD_SIZE;
    this.reducedMotion = false;
    this.bd = BOARD_THEMES.dark;
    this.dpr = 0;
    this.cssW = 0;
    this.cssH = 0;
    this.raf = 0;
    this.last = 0;
    this.clears = [];
    this.pops = [];
    this.popups = [];
    this.particles = [];
    this.slotState = slotCanvases.map(() => null);
    this.ghostSize = { w: 0, h: 0 };

    this._onFrame = this._onFrame.bind(this);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(boardCanvas);
      slotCanvases.forEach((c) => this.ro.observe(c));
    }
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setTheme(name) {
    this.bd = BOARD_THEMES[name] || BOARD_THEMES.dark;
    this.slotCanvases.forEach((_, i) => this._paintSlot(i));
    this.requestDraw();
  }

  setReducedMotion(on) {
    this.reducedMotion = !!on;
  }

  resize() {
    const m = prepareCanvas(this.canvas);
    this.cssW = m.cssW;
    this.cssH = m.cssH;
    this.dpr = m.dpr;
    this.slotCanvases.forEach((_, i) => this._paintSlot(i));
    this.requestDraw();
  }

  /** Board position/cell size in viewport CSS pixels (fresh on every call). */
  boardMetrics() {
    const rect = this.canvas.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, cell: rect.width / this.size };
  }

  /** Viewport point → fractional board cell coordinates (may be outside 0..size). */
  clientToCell(x, y) {
    const m = this.boardMetrics();
    return { col: (x - m.left) / m.cell, row: (y - m.top) / m.cell };
  }

  /* ---------------------------- effects ---------------------------- */

  clearEffects() {
    this.clears = [];
    this.pops = [];
    this.popups = [];
    this.particles = [];
    this.requestDraw();
  }

  addPlacePop(cells) {
    if (this.reducedMotion) return;
    this.pops.push({ cells, t0: performance.now(), dur: 220 });
    this.requestDraw();
  }

  addClear(cleared, origin) {
    const now = performance.now();
    const cell = this.cssW / this.size || 40;
    const cells = cleared.map((c) => {
      const dist = Math.abs(c.row - origin.row) + Math.abs(c.col - origin.col);
      return { ...c, delay: this.reducedMotion ? 0 : Math.min(dist * 22, 260) };
    });
    this.clears.push({ cells, t0: now, dur: this.reducedMotion ? 260 : 420 });
    if (!this.reducedMotion) {
      for (const c of cells) {
        const cx = (c.col + 0.5) * cell;
        const cy = (c.row + 0.5) * cell;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = cell * (1.2 + Math.random() * 2.2);
          this.particles.push({
            x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - cell * 0.6,
            life: 0, max: 450 + Math.random() * 350, color: c.color, size: cell * (0.09 + Math.random() * 0.09),
            delay: c.delay,
          });
        }
      }
    }
    this.requestDraw();
  }

  /** Floating text at a fractional board position (row/col in cells). */
  addPopup(text, row, col, { big = false, color = '#fff6e5' } = {}) {
    this.popups.push({ text, row, col, big, color, t0: performance.now(), dur: this.reducedMotion ? 1100 : 950 });
    this.requestDraw();
  }

  _animating() {
    return this.clears.length || this.pops.length || this.popups.length || this.particles.length;
  }

  /* ----------------------------- loop ------------------------------ */

  requestDraw() {
    if (!this.raf) this.raf = requestAnimationFrame(this._onFrame);
  }

  _onFrame(now) {
    this.raf = 0;
    const dt = this.last ? Math.min(50, now - this.last) : 16;
    this.last = now;
    if ((window.devicePixelRatio || 1) !== this.dpr) this.resize();
    this._step(dt, performance.now());
    this._draw(performance.now());
    if (this._animating()) this.requestDraw();
    else this.last = 0;
  }

  _step(dt, now) {
    this.clears = this.clears.filter((e) => now - e.t0 < e.dur + 300);
    this.pops = this.pops.filter((e) => now - e.t0 < e.dur);
    this.popups = this.popups.filter((e) => now - e.t0 < e.dur);
    for (const p of this.particles) {
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      p.life += dt;
      p.x += (p.vx * dt) / 1000;
      p.y += (p.vy * dt) / 1000;
      p.vy += (this.cssW / this.size) * 9 * (dt / 1000);
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
  }

  /* ----------------------------- board ----------------------------- */

  _draw(now) {
    const { ctx } = this;
    const view = this.getView();
    const n = this.size;
    const W = this.cssW;
    const H = this.cssH;
    const cell = W / n;
    const sx = this.canvas.width / W;
    const sy = this.canvas.height / H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = this.bd.boardBg;
    ctx.fillRect(0, 0, W, H);

    const board = view.board;
    // empty + filled cells
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const x = c * cell;
        const y = r * cell;
        const color = board.colorAt(r, c);
        if (color < 0) {
          roundRect(ctx, x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.16);
          ctx.fillStyle = (r + c) % 2 ? this.bd.cellA : this.bd.cellB;
          ctx.fill();
          ctx.strokeStyle = this.bd.cellEdge;
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          drawTile(ctx, x, y, cell, color, view.status === 'over' ? 0.55 : 1);
        }
      }
    }

    // hover preview
    const hv = view.hover;
    if (hv && view.status === 'playing') this._drawPreview(ctx, board, hv, cell, now);

    // placement flash
    for (const e of this.pops) {
      const p = Math.min(1, (now - e.t0) / e.dur);
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.7;
      ctx.fillStyle = '#fff';
      for (const c of e.cells) {
        roundRect(ctx, c.col * cell + cell * 0.08, c.row * cell + cell * 0.08, cell * 0.84, cell * 0.84, cell * 0.18);
        ctx.fill();
      }
      ctx.restore();
    }

    // clearing tiles
    for (const e of this.clears) {
      for (const c of e.cells) {
        const p = Math.max(0, Math.min(1, (now - e.t0 - c.delay) / e.dur));
        if (p >= 1) continue;
        const reduced = this.reducedMotion;
        const scale = reduced ? 1 : 1 - p * p * 0.85;
        const alpha = 1 - p;
        const cx = (c.col + 0.5) * cell;
        const cy = (c.row + 0.5) * cell;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        drawTile(ctx, -cell / 2, -cell / 2, cell, c.color, alpha);
        ctx.globalAlpha = Math.max(0, (1 - p * 2.2)) * 0.85;
        ctx.fillStyle = '#fff';
        roundRect(ctx, -cell * 0.42, -cell * 0.42, cell * 0.84, cell * 0.84, cell * 0.18);
        ctx.fill();
        ctx.restore();
      }
    }

    // particles
    for (const p of this.particles) {
      if (p.delay > 0) continue;
      const a = 1 - p.life / p.max;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = PALETTE[p.color % PALETTE.length].light;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }

    // score popups
    for (const p of this.popups) {
      const t = Math.min(1, (now - p.t0) / p.dur);
      const rise = this.reducedMotion ? 0 : t * cell * 1.1;
      const fs = cell * (p.big ? 0.62 : 0.5);
      ctx.save();
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = `800 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const x = Math.max(cell, Math.min(W - cell, p.col * cell));
      const y = Math.max(cell * 0.6, p.row * cell - rise);
      ctx.lineWidth = fs * 0.22;
      ctx.strokeStyle = 'rgba(20,10,6,0.9)';
      ctx.lineJoin = 'round';
      ctx.strokeText(p.text, x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, x, y);
      ctx.restore();
    }
  }

  _drawPreview(ctx, board, hv, cell, now) {
    const { piece, row, col, valid, lines } = hv;
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 160);

    if (valid && (lines.rows.length || lines.cols.length)) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,210,122,0.16)';
      ctx.strokeStyle = THEME.gold;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([cell * 0.2, cell * 0.12]);
      for (const r of lines.rows) {
        ctx.fillRect(0, r * cell, cell * this.size, cell);
        roundRect(ctx, 2, r * cell + 2, cell * this.size - 4, cell - 4, cell * 0.2);
        ctx.stroke();
      }
      for (const c of lines.cols) {
        ctx.fillRect(c * cell, 0, cell, cell * this.size);
        roundRect(ctx, c * cell + 2, 2, cell - 4, cell * this.size - 4, cell * 0.2);
        ctx.stroke();
      }
      ctx.restore();
      if (!this.reducedMotion) this.requestDraw();
    }

    for (const [dr, dc] of piece.cells) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || c < 0 || r >= this.size || c >= this.size) continue;
      const x = c * cell;
      const y = r * cell;
      if (valid) {
        drawTile(ctx, x, y, cell, piece.color, 0.62 + pulse * 0.1);
        ctx.save();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        roundRect(ctx, x + cell * 0.07, y + cell * 0.07, cell * 0.86, cell * 0.86, cell * 0.18);
        ctx.stroke();
        ctx.restore();
        drawCheck(ctx, x + cell / 2, y + cell / 2, cell);
      } else {
        ctx.save();
        roundRect(ctx, x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.18);
        ctx.fillStyle = 'rgba(120,20,16,0.78)';
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,140,128,0.55)';
        ctx.lineWidth = Math.max(2, cell * 0.08);
        ctx.beginPath();
        for (let k = -cell; k < cell * 2; k += cell * 0.3) {
          ctx.moveTo(x + k, y + cell);
          ctx.lineTo(x + k + cell, y);
        }
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.setLineDash([cell * 0.14, cell * 0.1]);
        ctx.strokeStyle = THEME.danger;
        ctx.lineWidth = 2;
        roundRect(ctx, x + cell * 0.07, y + cell * 0.07, cell * 0.86, cell * 0.86, cell * 0.18);
        ctx.stroke();
        ctx.restore();
        drawCross(ctx, x + cell / 2, y + cell / 2, cell);
      }
    }
  }

  /* ------------------------------ tray ----------------------------- */

  /** state: {selected, dragging, fits}. Remembers args so resize can repaint. */
  drawSlot(i, piece, state = {}) {
    this.slotState[i] = { piece, state };
    this._paintSlot(i);
  }

  _paintSlot(i) {
    const canvas = this.slotCanvases[i];
    const saved = this.slotState[i];
    const { cssW, cssH, dpr } = prepareCanvas(canvas);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / cssW, 0, 0, canvas.height / cssH, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (!saved || !saved.piece) {
      ctx.save();
      ctx.strokeStyle = this.bd.dash;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      roundRect(ctx, cssW * 0.3, cssH * 0.3, cssW * 0.4, cssH * 0.4, 8);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const { piece, state } = saved;
    const cell = (Math.min(cssW, cssH) * 0.82) / 5;
    const ox = (cssW - piece.width * cell) / 2;
    const oy = (cssH - piece.height * cell) / 2;
    const alpha = state.dragging ? 0.25 : state.fits === false ? 0.4 : 1;
    for (const [r, c] of piece.cells) drawTile(ctx, ox + c * cell, oy + r * cell, cell, piece.color, alpha);
    if (state.fits === false && !state.dragging) {
      const s = Math.min(cssW, cssH) * 0.22;
      const cx = cssW - s * 0.8;
      const cy = s * 0.8;
      ctx.save();
      ctx.fillStyle = 'rgba(120,20,16,0.95)';
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawCross(ctx, cx, cy, s * 1.3);
    }
    void dpr;
  }

  /* ------------------------------ ghost ---------------------------- */

  /** Shows the dragged piece at the board's current cell size. Returns {w,h} in CSS px. */
  showGhost(piece) {
    const { cell } = this.boardMetrics();
    const w = piece.width * cell;
    const h = piece.height * cell;
    const g = this.ghostCanvas;
    g.style.width = `${w}px`;
    g.style.height = `${h}px`;
    g.hidden = false;
    const { cssW, cssH } = prepareCanvas(g);
    const ctx = g.getContext('2d');
    ctx.setTransform(g.width / cssW, 0, 0, g.height / cssH, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    for (const [r, c] of piece.cells) drawTile(ctx, c * cell, r * cell, cell, piece.color, 0.95);
    this.ghostSize = { w, h };
    return this.ghostSize;
  }

  moveGhost(left, top) {
    this.ghostCanvas.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  hideGhost() {
    this.ghostCanvas.hidden = true;
  }
}
