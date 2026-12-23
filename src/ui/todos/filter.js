import { FILTERS } from '../../state/model.js';
import { STORAGE } from '../../config.js';

export function bindFilter(root, store) {
  const buttons = [...root.querySelectorAll('[data-filter]')];

  try {
    const f = globalThis.localStorage.getItem(STORAGE.filter);
    if (FILTERS.includes(f)) store.update({ filter: f });
  } catch { /* filter stays in memory */ }
  let persisted = store.getState().filter;

  buttons.forEach((b) => b.addEventListener('click', () => {
    if (FILTERS.includes(b.dataset.filter)) store.update({ filter: b.dataset.filter });
  }));

  const sync = ({ filter }) => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    if (filter === persisted) return;
    persisted = filter;
    try { globalThis.localStorage.setItem(STORAGE.filter, filter); } catch { /* per-device nicety */ }
  };
  store.subscribe(sync);
  sync(store.getState());
}
