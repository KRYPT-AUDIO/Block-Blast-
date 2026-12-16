/**
 * storage.js — safe persistence. Falls back to an in-memory store when
 * localStorage is unavailable (private mode, blocked, quota, file://, Node).
 */
const KEYS = {
  best: 'emberline.best.v1',
  sound: 'emberline.sound.v1',
  helpSeen: 'emberline.helpSeen.v1',
};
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
