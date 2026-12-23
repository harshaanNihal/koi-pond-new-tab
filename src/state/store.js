import { normaliseTodos, todosEqual, validDays, FILTER } from './model.js';
import { LIMITS, STORAGE, UI } from '../config.js';

// storage key -> state field. The filter is per device: it lives in state only, never in storage. `from` reads a stored value (undefined = removed) into state; `same` compares two such values.
const SYNCED = {
  [STORAGE.extName]: { field: 'name', from: (v) => (typeof v === 'string' ? v.slice(0, LIMITS.nameChars) : ''), same: (a, b) => a === b },
  [STORAGE.todos]: { field: 'todos', from: (v) => normaliseTodos(v), same: todosEqual },
  // Local day numbers of this ISO week's days on which every todo was done at some point (main.js keeps it current).
  [STORAGE.weekDone]: { field: 'weekDone', from: validDays, same: (a, b) => a.length === b.length && a.every((d, i) => d === b[i]) },
  // The kept quote is stored whole ({ quote, author }), so it survives edits to the built-in list.
  [STORAGE.keptQuote]: { field: 'kept', from: (v) => (v && typeof v.quote === 'string' && typeof v.author === 'string' && v.quote ? { quote: v.quote, author: v.author } : null), same: (a, b) => a?.quote === b?.quote && a?.author === b?.author },
};

export function memoryStorage() {
  const data = new Map();
  const listeners = [];
  return {
    area: {
      async get(keys) {
        return Object.fromEntries([].concat(keys).filter((k) => data.has(k)).map((k) => [k, data.get(k)]));
      },
      async set(items) {
        const changes = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { newValue: v };
          data.set(k, v);
        }
        listeners.forEach((fn) => fn(changes, 'sync'));
      },
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  };
}

/**
 * A storage area on window.localStorage, for when index.html is opened outside the extension.
 * Keys are prefixed so they never collide with anything else on that origin.
 */
export function webStorage(storage, win) {
  const prefix = STORAGE.webPrefix;
  const listeners = [];
  const read = (key) => {
    const raw = storage.getItem(prefix + key);
    if (raw === null) return undefined;
    try { return JSON.parse(raw); } catch { return undefined; }
  };
  const fire = (changes) => listeners.forEach((fn) => fn(changes, 'sync'));
  // Other tabs on the same file write here too; mirror chrome.storage.onChanged.
  win.addEventListener('storage', (e) => {
    if (!e.key?.startsWith(prefix)) return;
    const key = e.key.slice(prefix.length);
    fire({ [key]: { newValue: e.newValue === null ? undefined : read(key) } });
  });
  return {
    area: {
      async get(keys) {
        return Object.fromEntries([].concat(keys).map((k) => [k, read(k)]).filter(([, v]) => v !== undefined));
      },
      async set(items) {
        const changes = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { newValue: v };
          storage.setItem(prefix + k, JSON.stringify(v));
        }
        fire(changes);
      },
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  };
}

// Chrome's own wording is cryptic; say what happened and what to do. A dead extension context (the extension was reloaded or updated under an open tab) can only be fixed by reloading the page.
export function saveErrorMessage(err) {
  const m = String(err?.message ?? err ?? '');
  if (/context invalidated|receiving end does not exist/i.test(m)) return 'This tab lost its connection to the extension (it was updated or reloaded), so changes are not being saved. Reload the page.';
  if (/MAX_WRITE_OPERATIONS/.test(m)) return "Couldn't save: Chrome sync is rate limiting writes. Wait a minute, then change something again.";
  if (/quota/i.test(m)) return "Couldn't save: Chrome sync is full. Clear completed todos to make room.";
  return `Couldn't save to Chrome sync: ${m || 'unknown error'}.`;
}

export async function createStore(area, onChanged, { onError, delay = UI.saveDelayMs, win = globalThis, doc = globalThis.document }) {
  let loadFailed = false;
  let saveFailed = false;
  let stored = {};
  try {
    stored = (await area.get(Object.keys(SYNCED))) ?? {};
  } catch (e) {
    loadFailed = true;
    console.error('storage get failed', e);
    onError("Couldn't load your data from Chrome sync, so changes won't be saved this session. Open a new tab to retry.");
  }

  // Loading never writes back.
  let state = { filter: FILTER.all };
  for (const [key, { field, from }] of Object.entries(SYNCED)) state[field] = from(stored[key]);

  const subs = new Set();
  const pending = {}; // key -> [{ id, value }] values we wrote whose echo may still arrive
  const inflight = {}; // key -> writes not yet settled
  const newest = {}; // key -> id of the newest write sent
  const lastSaved = { ...state }; // what storage holds, for rollback
  let dirty = {}; // key -> latest value awaiting the debounced write
  let timer = null;
  let seq = 0;
  const notify = () => subs.forEach((fn) => fn(state));

  function update(patch) {
    const next = { ...state };
    let changed = false;
    if (patch.filter && patch.filter !== state.filter) { next.filter = patch.filter; changed = true; }
    for (const [key, { field, same }] of Object.entries(SYNCED)) {
      if (!(field in patch) || same(patch[field], state[field])) continue;
      next[field] = patch[field];
      changed = true;
      if (!loadFailed) dirty[key] = patch[field]; // don't overwrite synced data we failed to read
    }
    if (!changed) return;
    state = next;
    notify();
    if (Object.keys(dirty).length && timer === null) timer = setTimeout(flush, delay);
  }

  // Writes are coalesced: the latest value per key wins.
  async function flush() {
    clearTimeout(timer);
    timer = null;
    const items = {};
    for (const [key, v] of Object.entries(dirty)) {
      if (!inflight[key] && SYNCED[key].same(v, lastSaved[SYNCED[key].field])) continue; // nothing to write
      items[key] = v;
    }
    dirty = {};
    const keys = Object.keys(items);
    if (!keys.length) return;
    const id = ++seq;
    for (const key of keys) {
      (pending[key] ??= []).push({ id, value: items[key] });
      inflight[key] = (inflight[key] ?? 0) + 1;
      newest[key] = id;
    }
    // ponytail: whole list in one sync item: 8 KB cap (~100+ todos), and the last writer wins across stale tabs/devices; upgrade = one key per todo with stable ids
    try {
      await area.set(items);
      for (const key of keys) if (newest[key] === id) lastSaved[SYNCED[key].field] = items[key];
      if (saveFailed) { saveFailed = false; onError(''); } // a good save clears an earlier save error
    } catch (err) {
      let changed = false;
      state = { ...state };
      for (const key of keys) {
        pending[key] = pending[key].filter((p) => p.id !== id); // no echo will come for a failed write
        const { field, same } = SYNCED[key];
        if (newest[key] !== id || key in dirty || same(state[field], lastSaved[field])) continue; // a newer edit wins
        state[field] = lastSaved[field];
        changed = true;
      }
      if (changed) notify();
      saveFailed = true;
      onError(saveErrorMessage(err));
    } finally {
      for (const key of keys) inflight[key]--;
    }
  }

  // Nothing is lost when the tab closes inside the debounce window.
  win.addEventListener('pagehide', flush);
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') flush(); });

  onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;
    const next = { ...state };
    let changed = false;
    for (const [key, { field, from, same }] of Object.entries(SYNCED)) {
      if (!changes[key]) continue;
      const value = from(changes[key].newValue);
      const queue = pending[key] ?? [];
      const echo = queue.findIndex((p) => same(p.value, value));
      if (echo >= 0) { queue.splice(0, echo + 1); continue; }
      if (inflight[key]) continue; // our own write is mid-flight and will overwrite this
      lastSaved[field] = value;
      if (key in dirty || same(value, state[field])) continue; // our unwritten edit wins
      next[field] = value;
      changed = true;
    }
    if (changed) { state = next; notify(); }
  });

  return {
    getState: () => state,
    update,
    flush,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
