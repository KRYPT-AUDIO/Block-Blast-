/**
 * main.js — wires game logic, rendering, input, audio and the HTML interface.
 */
import { Game, TRAY_SIZE } from './game.js';
import { findBestMove } from './hint.js';
import { dateKey } from './rng.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import {
  loadBest,
  saveBest,
  loadSoundEnabled,
  saveSoundEnabled,
  loadHelpSeen,
  saveHelpSeen,
  loadDailyBest,
  saveDailyBest,
  saveGame,
  loadGame,
  loadStats,
  recordGame,
  loadTheme,
  saveTheme,
} from './storage.js';

const $ = (id) => document.getElementById(id);

const el = {
  app: $('app'),
  board: $('board'),
  boardWrap: $('board-wrap'),
  boardDesc: $('board-desc'),
  ghost: $('ghost'),
  score: $('score'),
  best: $('best'),
  streak: $('streak'),
  status: $('status'),
  live: $('live'),
  btnMenu: $('btn-menu'),
  btnHelp: $('btn-help'),
  btnSound: $('btn-sound'),
  btnNew: $('btn-new'),
  btnUndo: $('btn-undo'),
  btnHint: $('btn-hint'),
  modeTag: $('mode-tag'),
  bestLabel: $('best-label'),
  dlgStats: $('dlg-stats'),
  statsGrid: $('stats-grid'),
  statsClose: $('stats-close'),
  menuDaily: $('menu-daily'),
  menuStats: $('menu-stats'),
  menuTheme: $('menu-theme'),
  overUndo: $('over-undo'),
  dlgHelp: $('dlg-help'),
  dlgMenu: $('dlg-menu'),
  dlgOver: $('dlg-over'),
  dlgConfirm: $('dlg-confirm'),
  menuResume: $('menu-resume'),
  menuNew: $('menu-new'),
  menuHelp: $('menu-help'),
  menuSound: $('menu-sound'),
  helpClose: $('help-close'),
  overAgain: $('over-again'),
  overScore: $('over-score'),
  overBest: $('over-best'),
  overBadge: $('over-badge'),
  confirmYes: $('confirm-yes'),
  confirmNo: $('confirm-no'),
};
const slotEls = [...document.querySelectorAll('.slot')];
const slotCanvases = slotEls.map((s) => s.querySelector('canvas'));

const game = new Game({
  bestScore: loadBest(),
  onBestChange: (b) => (game.mode === 'daily' ? saveDailyBest(game.seed, b) : saveBest(b)),
});
const bestFor = (mode, seed) => (mode === 'daily' ? loadDailyBest(seed) : loadBest());
const audio = new AudioEngine(loadSoundEnabled());
const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

let input = null;
let overTimer = 0;
let liveToggle = false;

const renderer = new Renderer({
  boardCanvas: el.board,
  slotCanvases,
  ghostCanvas: el.ghost,
  getView: () => ({ board: game.board, hover: input ? input.hover : null, status: game.status }),
});
renderer.setReducedMotion(!!(motionQuery && motionQuery.matches));
if (motionQuery) {
  const onMotion = (e) => renderer.setReducedMotion(e.matches);
  if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
  else if (motionQuery.addListener) motionQuery.addListener(onMotion);
}

/* ------------------------- messages & status ------------------------ */

/** Screen-reader announcement (and optional visible hint). */
function say(message, { visual = false } = {}) {
  liveToggle = !liveToggle;
  // alternate a trailing zero-width char so identical messages are re-announced
  el.live.textContent = message + (liveToggle ? '​' : '');
  if (visual) setStatus(message, 'hint');
}

let hintOverride = null;
function setStatus(text, state) {
  el.status.textContent = text;
  el.status.dataset.state = state;
}

function showHint(text, ms = 1600) {
  hintOverride = text;
  setStatus(text, 'invalid');
  clearTimeout(showHint.t);
  showHint.t = setTimeout(() => {
    hintOverride = null;
    updateStatus();
  }, ms);
}

function updateStatus() {
  if (hintOverride) return;
  const hv = input && input.hover;
  if (game.status === 'over') setStatus('Game over — no piece fits. Press New game.', 'over');
  else if (game.status === 'paused') setStatus('Paused', 'hint');
  else if (hv) {
    const n = hv.lines.rows.length + hv.lines.cols.length;
    if (hv.valid) {
      const extra = n ? ` · clears ${n} line${n > 1 ? 's' : ''}` : '';
      const confirm = hv.source === 'tap' || hv.source === 'hint' ? ' · tap the preview again to place' : '';
      const prefix = hv.source === 'hint' ? 'Hint: ' : '';
      setStatus(`${prefix}✓ Fits${extra}${confirm}`, 'valid');
    } else setStatus('✗ Doesn’t fit there', 'invalid');
  } else if (input && input.selected !== null) {
    setStatus('Pick a spot on the board', 'hint');
  } else setStatus('Pick a piece from the tray', 'hint');
}

/* ----------------------------- UI refresh --------------------------- */

function updateSoundUI() {
  const on = audio.enabled;
  el.btnSound.setAttribute('aria-pressed', String(on));
  el.btnSound.textContent = on ? 'Sound: On' : 'Sound: Off';
  el.menuSound.setAttribute('aria-pressed', String(on));
  el.menuSound.textContent = on ? 'Sound: On' : 'Sound: Off';
}

function refreshUI() {
  el.score.textContent = String(game.score);
  el.best.textContent = String(game.best);
  const mult = game.streak > 0 ? 1 + 0.5 * (Math.min(game.streak, 5) - 1) : 0;
  el.streak.textContent = game.streak > 0 ? `×${mult % 1 ? mult.toFixed(1) : mult}` : '—';
  el.app.dataset.status = game.status;
  const daily = game.mode === 'daily';
  el.modeTag.textContent = daily ? `Daily ${game.seed}` : 'Classic';
  el.modeTag.dataset.mode = game.mode;
  el.bestLabel.textContent = daily ? 'Daily best' : 'Best';
  el.btnUndo.textContent = `Undo (${game.undosLeft})`;
  el.btnUndo.disabled = !game.canUndo();
  el.btnHint.disabled = game.status !== 'playing';

  slotEls.forEach((slotEl, i) => {
    const piece = game.tray[i];
    const selected = !!input && input.selected === i && !!piece;
    const dragging = !!input && input.dragging === i;
    const fits = piece ? game.slotFits(i) : true;
    renderer.drawSlot(i, piece, { selected, dragging, fits });
    slotEl.setAttribute('aria-pressed', String(selected));
    slotEl.dataset.fits = String(fits);
    slotEl.dataset.empty = String(!piece);
    slotEl.disabled = !piece || game.status === 'over';
    slotEl.setAttribute(
      'aria-label',
      piece
        ? `Piece ${i + 1}: ${piece.label}, ${piece.size} ${piece.size === 1 ? 'cell' : 'cells'}${fits ? '' : ', cannot be placed anywhere'}`
        : `Piece ${i + 1}: already placed`,
    );
  });

  el.boardDesc.textContent = `${game.board.filledCount()} of ${game.board.cells.length} cells filled. Score ${game.score}.`;
  updateStatus();
  renderer.requestDraw();
}

function bump(node) {
  node.classList.remove('bump');
  void node.offsetWidth; // restart CSS animation
  node.classList.add('bump');
}

function shakeBoard() {
  el.boardWrap.classList.remove('shake');
  void el.boardWrap.offsetWidth;
  el.boardWrap.classList.add('shake');
}

/* ------------------------------ dialogs ----------------------------- */

const dialogs = [el.dlgHelp, el.dlgMenu, el.dlgOver, el.dlgConfirm, el.dlgStats];
const anyDialogOpen = () => dialogs.some((d) => d.open);

function openDialog(dlg) {
  if (game.status === 'playing') game.pause();
  if (!dlg.open) {
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  refreshUI();
}

function closeDialog(dlg) {
  if (!dlg.open) return;
  if (typeof dlg.close === 'function') dlg.close();
  else dlg.removeAttribute('open');
  afterDialogClosed();
}

function afterDialogClosed() {
  if (!anyDialogOpen() && game.status === 'paused') game.resume();
  refreshUI();
}

dialogs.forEach((d) => d.addEventListener('close', () => setTimeout(afterDialogClosed, 0)));

el.dlgHelp.addEventListener('close', () => saveHelpSeen());

function showMenu() {
  openDialog(el.dlgMenu);
}

function togglePause() {
  if (game.status === 'over') return;
  if (el.dlgMenu.open) closeDialog(el.dlgMenu);
  else if (!anyDialogOpen()) showMenu();
}

function toggleSound() {
  audio.setEnabled(!audio.enabled);
  saveSoundEnabled(audio.enabled);
  audio.unlock();
  if (audio.enabled) audio.pick();
  updateSoundUI();
  say(audio.enabled ? 'Sound on.' : 'Sound off.');
}

/** Persist the in-progress game (also keeps a finished game until its stats are recorded). */
function persist() {
  saveGame(game.toJSON());
}

/** Adds the current game to lifetime stats (once, when it is replaced). */
function finalizeGame() {
  if (game.moves > 0) {
    recordGame({
      score: game.score,
      lines: game.linesCleared,
      moves: game.moves,
      maxStreak: game.maxStreak,
      daily: game.mode === 'daily',
    });
  }
}

function startNewGame({ mode = 'classic' } = {}) {
  clearTimeout(overTimer);
  finalizeGame();
  dialogs.forEach((d) => {
    if (d.open) (typeof d.close === 'function' ? d.close() : d.removeAttribute('open'));
  });
  const seed = mode === 'daily' ? dateKey() : null;
  game.newGame({ mode, seed, best: bestFor(mode, seed) });
  input.reset();
  renderer.clearEffects();
  hintOverride = null;
  persist();
  refreshUI();
  say(mode === 'daily' ? `Daily challenge ${seed} started. Score 0.` : 'New game started. Score 0.');
}

let pendingStart = null;
function requestStart(opts = {}) {
  if (game.status === 'over' || game.moves === 0) startNewGame(opts);
  else {
    pendingStart = opts;
    openDialog(el.dlgConfirm);
  }
}

function doUndo() {
  if (!game.canUndo()) {
    say(game.undosLeft === 0 ? 'No undos left this game.' : 'Nothing to undo.');
    return;
  }
  clearTimeout(overTimer);
  if (el.dlgOver.open) closeDialog(el.dlgOver);
  game.undo();
  input.reset();
  renderer.clearEffects();
  hintOverride = null;
  persist();
  refreshUI();
  say(`Move undone. Score ${game.score}. ${game.undosLeft} undo${game.undosLeft === 1 ? '' : 's'} left.`);
}

function doHint() {
  if (game.status !== 'playing' || anyDialogOpen()) return;
  const options = game.tray.map((piece, slot) => (piece ? { slot, piece } : null)).filter(Boolean);
  const best = findBestMove(game.board, options);
  if (!best) {
    say('No moves available.');
    return;
  }
  audio.pick();
  input.showHint(best.slot, best.row, best.col);
  say(`Hint: piece ${best.slot + 1} at row ${best.row + 1}, column ${best.col + 1}.`);
}

function openStats() {
  const s = loadStats();
  const rows = [
    ['Games played', s.played],
    ['Daily games', s.dailyPlayed],
    ['Average score', s.played ? Math.round(s.totalScore / s.played) : 0],
    ['Best score (classic)', loadBest()],
    ['Best score (today’s daily)', loadDailyBest(dateKey())],
    ['Lines cleared', s.lines],
    ['Pieces placed', s.moves],
    ['Longest streak', s.maxStreak],
  ];
  el.statsGrid.replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = String(v);
      return [dt, dd];
    }),
  );
  openDialog(el.dlgStats);
}

/* -------------------------------- theme ------------------------------ */

let themeSetting = loadTheme();
const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
function applyTheme() {
  const resolved = themeSetting === 'auto' ? (lightQuery && lightQuery.matches ? 'light' : 'dark') : themeSetting;
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'light' ? '#f6ede0' : '#17110f';
  renderer.setTheme(resolved);
  el.menuTheme.textContent = `Theme: ${themeSetting[0].toUpperCase()}${themeSetting.slice(1)}`;
}
function cycleTheme() {
  themeSetting = themeSetting === 'auto' ? 'dark' : themeSetting === 'dark' ? 'light' : 'auto';
  saveTheme(themeSetting);
  applyTheme();
  say(`Theme: ${themeSetting}.`);
}
if (lightQuery) {
  const onScheme = () => themeSetting === 'auto' && applyTheme();
  if (lightQuery.addEventListener) lightQuery.addEventListener('change', onScheme);
  else if (lightQuery.addListener) lightQuery.addListener(onScheme);
}

function showGameOver() {
  el.overUndo.hidden = !game.canUndo();
  el.overScore.textContent = String(game.score);
  el.overBest.textContent = String(game.best);
  el.overBadge.hidden = !game.newBest;
  openDialog(el.dlgOver);
}

/* ------------------------------ gameplay ---------------------------- */

function handlePlace(slot, row, col) {
  const res = game.place(slot, row, col);
  if (!res) {
    audio.invalid();
    shakeBoard();
    showHint('✗ Doesn’t fit there', 1400);
    say('That piece does not fit there.');
    return false;
  }

  audio.place();
  const placed = res.piece.cells.map(([dr, dc]) => ({ row: row + dr, col: col + dc }));
  renderer.addPlacePop(placed);
  const cr = row + res.piece.height / 2;
  const cc = col + res.piece.width / 2;

  let msg = `Placed. Score ${game.score}.`;
  if (res.lineCount) {
    renderer.addClear(res.cleared, { row: row + (res.piece.height - 1) / 2, col: col + (res.piece.width - 1) / 2 });
    audio.clear(res.lineCount, res.streak);
    renderer.addPopup(`+${res.gained}`, cr, cc, { big: res.lineCount > 1 });
    if (res.streak > 1) {
      renderer.addPopup(`Streak ×${res.multiplier}`, cr + 0.9, cc, { color: '#ffd27a' });
    }
    if (res.boardCleared) {
      renderer.addPopup(`Clean sweep +${res.sweepPoints}`, game.board.size / 2, game.board.size / 2, { big: true, color: '#9ff0e0' });
    }
    msg = `Cleared ${res.lineCount} line${res.lineCount > 1 ? 's' : ''}${res.streak > 1 ? `, streak ×${res.multiplier}` : ''}${res.boardCleared ? ', clean sweep' : ''}. Plus ${res.gained}. Score ${game.score}.`;
  } else {
    renderer.addPopup(`+${res.gained}`, cr, cc);
  }
  if (res.refilled && !res.gameOver) msg += ' New pieces.';
  bump(el.score);
  if (res.newBest) bump(el.best);

  if (res.gameOver) {
    audio.gameOver();
    msg += ` Game over. Final score ${game.score}.`;
    overTimer = setTimeout(showGameOver, renderer.reducedMotion ? 400 : 900);
  }
  persist();
  say(msg);
  return true;
}

input = new Input({
  game,
  renderer,
  boardEl: el.board,
  slotEls,
  actions: {
    change: refreshUI,
    place: handlePlace,
    pick: () => audio.pick(),
    say,
    togglePause,
    toggleSound,
    undo: doUndo,
    hint: doHint,
    hasOpenDialog: anyDialogOpen,
  },
});

/* ------------------------------ controls ---------------------------- */

el.btnMenu.addEventListener('click', togglePause);
el.btnHelp.addEventListener('click', () => openDialog(el.dlgHelp));
el.btnSound.addEventListener('click', toggleSound);
el.btnNew.addEventListener('click', () => requestStart({ mode: 'classic' }));
el.btnUndo.addEventListener('click', doUndo);
el.btnHint.addEventListener('click', doHint);

el.menuResume.addEventListener('click', () => closeDialog(el.dlgMenu));
el.menuHelp.addEventListener('click', () => {
  openDialog(el.dlgHelp);
});
el.menuSound.addEventListener('click', toggleSound);
el.menuNew.addEventListener('click', () => {
  closeDialog(el.dlgMenu);
  requestStart({ mode: 'classic' });
});
el.menuDaily.addEventListener('click', () => {
  closeDialog(el.dlgMenu);
  requestStart({ mode: 'daily' });
});
el.menuStats.addEventListener('click', () => {
  closeDialog(el.dlgMenu);
  openStats();
});
el.menuTheme.addEventListener('click', cycleTheme);
el.statsClose.addEventListener('click', () => closeDialog(el.dlgStats));
el.overUndo.addEventListener('click', doUndo);
el.helpClose.addEventListener('click', () => closeDialog(el.dlgHelp));
el.overAgain.addEventListener('click', () => startNewGame({ mode: game.mode }));
el.confirmYes.addEventListener('click', () => startNewGame(pendingStart || {}));
el.confirmNo.addEventListener('click', () => closeDialog(el.dlgConfirm));

// Browsers only allow audio after a user gesture.
const unlock = () => audio.unlock();
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);

// Stop the page from scrolling/zooming/selecting while playing (dialogs stay scrollable).
document.addEventListener(
  'touchmove',
  (e) => {
    if (!e.target.closest('dialog')) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener('gesturestart', (e) => e.preventDefault());

applyTheme();
updateSoundUI();

// Resume the saved game, if there is a valid one.
let resumed = false;
const saved = loadGame();
if (saved && game.restore(saved)) {
  game.best = Math.max(game.best, bestFor(game.mode, game.seed));
  if (game.status === 'over') {
    // the previous session ended in game over: count it, then start fresh
    finalizeGame();
    game.newGame({ mode: 'classic', best: loadBest() });
    persist();
  } else resumed = true;
}
refreshUI();
say(resumed ? `Game restored. Score ${game.score}.` : `Welcome. ${TRAY_SIZE} pieces ready. Score 0.`);
if (!loadHelpSeen()) openDialog(el.dlgHelp);

// Offline support (only over http/https; failures are harmless).
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
