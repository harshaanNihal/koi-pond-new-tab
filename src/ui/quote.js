import { reducedMotion } from './dom.js';
import { dayNumber } from '../state/model.js';
import { UI } from '../config.js';

// Same quote all day on every tab: the index comes from the local date. Refresh steps to the next one.
// A kept quote (synced, via connect(store)) shows on every tab every day until let go; refresh is hidden meanwhile.
// Manual changes crossfade each way (instant under reduced motion); load and other tabs' changes never fade.
// The key list is exposed as keysOpen / closeKeys / toggleKeys; shortcuts.js decides which keys use them.

export function mountQuote(root, quotes) {
  const doc = root.ownerDocument;
  const text = root.querySelector('.quote__text');
  const author = root.querySelector('.quote__author');
  const next = root.querySelector('.quote__next');
  const keep = root.querySelector('.quote__keep');
  const announcer = root.querySelector('.quote__live');
  const keys = root.querySelector('.quote__keys');
  const hint = root.querySelector('.quote__hint');
  const back = root.querySelector('.quote__back');
  let showKeys = false;
  const mac = /mac/i.test(navigator.userAgentData?.platform ?? navigator.platform ?? '');
  root.querySelectorAll('[data-mod]').forEach((k) => { k.textContent = mac ? '\u2318' : 'Ctrl'; });
  const today = () => dayNumber() % quotes.length;
  let index = today();
  let kept = null;
  let store = null;
  let shown = quotes[index];

  const target = () => kept ?? quotes[index];
  function show() {
    shown = target();
    text.textContent = shown.quote;
    author.textContent = shown.author;
  }

  let busy = false;
  function crossfade(swap) {
    busy = true;
    root.classList.add('quote--fading');
    setTimeout(() => { swap(); void root.offsetWidth; root.classList.remove('quote--fading'); busy = false; }, UI.fadeMs); // flush so anything just unhidden fades in
  }
  function paint(fade = false) {
    root.classList.toggle('quote--kept', !!kept);
    next.hidden = !!kept || showKeys;
    keep.hidden = showKeys;
    const label = kept ? 'Let this quote go' : 'Keep this quote';
    keep.setAttribute('aria-pressed', String(!!kept));
    keep.setAttribute('aria-label', label);
    keep.title = label;
    const t = target();
    if (busy || (t.quote === shown.quote && t.author === shown.author)) return;
    if (!fade || reducedMotion()) return show();
    crossfade(show);
  }

  next.addEventListener('click', () => {
    if (busy) return;
    index = (index + 1) % quotes.length;
    paint(true);
  });

  keep.addEventListener('click', () => {
    if (!store) return;
    if (kept) index = today();
    kept = kept ? null : { quote: shown.quote, author: shown.author };
    paint(true);
    store.update({ kept });
    announcer.textContent = kept ? 'Quote kept.' : 'Quote let go.';
  });

  // The key list swaps in for the card with the same crossfade.
  function setKeys(on, focusTo) {
    if (busy || on === showKeys) return;
    const swap = () => {
      showKeys = on;
      text.hidden = author.hidden = on;
      keys.hidden = !on;
      hint.hidden = on;
      back.hidden = !on;
      paint();
      announcer.textContent = on ? 'Keyboard shortcuts shown.' : 'Keyboard shortcuts hidden.';
      focusTo?.focus();
    };
    if (reducedMotion()) return swap();
    crossfade(swap);
  }
  hint.addEventListener('click', () => setKeys(true, back));
  back.addEventListener('click', () => setKeys(false, hint));
  doc.addEventListener('click', (e) => { if (showKeys && !root.contains(e.target)) setKeys(false); });

  show();
  return {
    keysOpen: () => showKeys,
    closeKeys: () => setKeys(false),
    toggleKeys: () => setKeys(!showKeys),
    connect(s) {
      store = s;
      kept = s.getState().kept;
      paint();
      s.subscribe((state) => {
        if (kept && !state.kept) index = today(); // let go (here or in another tab): back to today's quote
        kept = state.kept;
        paint();
      });
    },
  };
}
