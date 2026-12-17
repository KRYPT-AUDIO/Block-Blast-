/**
 * storage.js — safe persistence. Falls back to an in-memory store when
 * localStorage is unavailable (private mode, blocked, quota, file://, Node).
 */
const KEYS = {
  best: 'emberline.best.v1',
  sound: 'emberline.sound.v1',
  helpSeen: 'emberline.helpSeen.v1',
  game: 'emberline.game.v1',
  stats: 'emberline.stats.v1',
  theme: 'emberline.theme.v1',
  dailyBest: (date) => `emberline.dailyBest.v1.${date}`,
};
const MAX_SAVE_BYTES = 200000;
const MAX_SCORE = 1e9;

const memory = new Map();

function read(key) {
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      const v = ls.getItem(key);
      if (v !== null) return v;
    }
  } catch {
    /* storage blocked — fall through to memory */
  }
  return memory.has(key) ? memory.get(key) : null;
}

function write(key, value) {
  memory.set(key, value);
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* ignore: value stays in memory for this session */
  }
}

function parseScore(raw) {
  if (typeof raw !== 'string' || !/^\d{1,10}$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 && n <= MAX_SCORE ? n : null;
}

export function loadBest() {
  // Invalid stored data is ignored; fall back to this session's in-memory copy.
  const stored = parseScore(read(KEYS.best));
  if (stored !== null) return stored;
  const mem = parseScore(memory.get(KEYS.best));
  return mem !== null ? mem : 0;
}

export function saveBest(score) {
  if (!Number.isFinite(score) || score < 0) return;
  write(KEYS.best, String(Math.min(Math.floor(score), MAX_SCORE)));
}

export function loadSoundEnabled() {
  return read(KEYS.sound) !== 'off';
}

export function saveSoundEnabled(enabled) {
  write(KEYS.sound, enabled ? 'on' : 'off');
}

export function loadHelpSeen() {
  return read(KEYS.helpSeen) === '1';
}

export function saveHelpSeen() {
  write(KEYS.helpSeen, '1');
}

export function saveDailyBest(date, score) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(score) || score < 0) return;
  write(KEYS.dailyBest(date), String(Math.min(Math.floor(score), MAX_SCORE)));
}

export function loadDailyBest(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return 0;
  const n = parseScore(read(KEYS.dailyBest(date)));
  return n === null ? 0 : n;
}

/** In-progress game (validated by Game.restore, so any parse failure just means "no saved game"). */
export function saveGame(data) {
  try {
    const json = JSON.stringify(data);
    if (json.length <= MAX_SAVE_BYTES) write(KEYS.game, json);
  } catch {
    /* ignore */
  }
}

export function loadGame() {
  const raw = read(KEYS.game);
  if (typeof raw !== 'string' || raw.length > MAX_SAVE_BYTES) return null;
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export function clearGame() {
  memory.delete(KEYS.game);
  try {
    globalThis.localStorage?.removeItem(KEYS.game);
  } catch {
    /* ignore */
  }
}

const STAT_FIELDS = ['played', 'dailyPlayed', 'totalScore', 'lines', 'moves', 'maxStreak'];

export function loadStats() {
  const stats = Object.fromEntries(STAT_FIELDS.map((f) => [f, 0]));
  try {
    const data = JSON.parse(read(KEYS.stats) || 'null');
    if (data && typeof data === 'object') {
      for (const f of STAT_FIELDS) if (Number.isSafeInteger(data[f]) && data[f] >= 0 && data[f] <= 1e12) stats[f] = data[f];
    }
  } catch {
    /* corrupt → zeros */
  }
  return stats;
}

/** Adds one finished game ({score, lines, moves, maxStreak, daily}) to the lifetime stats. */
export function recordGame({ score, lines, moves, maxStreak, daily }) {
  const s = loadStats();
  const n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  s.played += 1;
  if (daily) s.dailyPlayed += 1;
  s.totalScore += n(score);
  s.lines += n(lines);
  s.moves += n(moves);
  s.maxStreak = Math.max(s.maxStreak, n(maxStreak));
  write(KEYS.stats, JSON.stringify(s));
  return s;
}

export function loadTheme() {
  const t = read(KEYS.theme);
  return t === 'light' || t === 'dark' ? t : 'auto';
}

export function saveTheme(theme) {
  write(KEYS.theme, theme === 'light' || theme === 'dark' ? theme : 'auto');
}
