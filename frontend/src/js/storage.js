const HISTORY_KEY = 'spamshield_history_v1';
const THEME_KEY = 'spamshield_theme_v1';
const TOUR_KEY = 'spamshield_tour_v1';
const MAX_HISTORY_ITEMS = 100;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage quota or privacy-mode errors */
  }
}

export function getHistory() {
  const items = readJson(HISTORY_KEY, []);
  return Array.isArray(items) ? items : [];
}

export function addHistoryEntry(entry) {
  const items = getHistory();
  const next = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    },
    ...items,
  ].slice(0, MAX_HISTORY_ITEMS);
  writeJson(HISTORY_KEY, next);
  window.dispatchEvent(new CustomEvent('spamshield:history-change', { detail: next }));
  return next;
}

export function removeHistoryEntry(id) {
  const next = getHistory().filter((item) => item.id !== id);
  writeJson(HISTORY_KEY, next);
  window.dispatchEvent(new CustomEvent('spamshield:history-change', { detail: next }));
  return next;
}

export function clearHistory() {
  writeJson(HISTORY_KEY, []);
  window.dispatchEvent(new CustomEvent('spamshield:history-change', { detail: [] }));
  return [];
}

export function getSavedTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === 'dark' || val === 'light' ? val : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
}

export function isTourCompleted() {
  try {
    return localStorage.getItem(TOUR_KEY) === 'done';
  } catch {
    return true;
  }
}

export function markTourCompleted() {
  try {
    localStorage.setItem(TOUR_KEY, 'done');
  } catch {
    /* ignore */
  }
}
