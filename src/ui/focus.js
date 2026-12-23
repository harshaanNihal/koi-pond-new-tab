import { reducedMotion } from './dom.js';
import { KEYS, UI } from '../config.js';

// Focus mode hides everything but the pond, the add field and the first open task. Memory only; each tab starts normal.
// The keys that toggle and leave it are bound in shortcuts.js.
// The rows and panel chrome are hidden by CSS (body[data-focus]) so list rebuilds can't undo it; the hero pieces (marked data-focus-fade) fade in CSS and are made inert here.
export function mountFocus(doc) {
  const body = doc.body;
  const hero = doc.querySelectorAll('[data-focus-fade]');
  const announcer = doc.querySelector('.focus__live');
  const panel = doc.querySelector('.todos');
  let on = false, hintEl = null, hintFadeTimer, hintRemoveTimer;

  // Measure, flip the state, then ease the panel height and slide the form and list with it. `.glass` stays on the panel so the resize observer in main.js tracks it.
  function morph(flip) {
    const parts = [panel, panel.querySelector('.todos__form'), panel.querySelector('.todos__list')];
    const still = reducedMotion();
    const before = still ? [] : parts.map((el) => el.getBoundingClientRect());
    flip();
    if (still) return;
    const after = parts.map((el) => el.getBoundingClientRect()), opt = { duration: UI.fadeMs, easing: UI.ease };
    if (Math.abs(before[0].height - after[0].height) < 1) return;
    panel.animate([{ height: before[0].height + 'px', overflow: 'hidden' }, { height: after[0].height + 'px', overflow: 'hidden' }], opt);
    parts.slice(1).forEach((el, i) => el.animate([{ translate: `0 ${before[i + 1].y - after[i + 1].y}px` }, { translate: '0 0' }], opt));
  }

  // Absolutely placed, so nothing shifts.
  function dropHint() { clearTimeout(hintFadeTimer); clearTimeout(hintRemoveTimer); hintEl?.remove(); hintEl = null; }
  function showHint() {
    dropHint();
    hintEl = doc.createElement('p');
    hintEl.className = 'todos__leave';
    hintEl.setAttribute('aria-hidden', 'true');
    hintEl.textContent = `${KEYS.focus} or Esc to leave`;
    panel.append(hintEl);
    const el = hintEl;
    hintFadeTimer = setTimeout(() => { el.className = 'todos__leave todos__leave--out'; hintRemoveTimer = setTimeout(dropHint, UI.fadeMs); }, UI.focusHintMs);
  }

  function set(next) {
    on = next;
    if (on) showHint(); else dropHint();
    morph(() => body.toggleAttribute('data-focus', on));
    for (const el of hero) {
      el.toggleAttribute('inert', on);
      if (on) { el.setAttribute('aria-hidden', 'true'); if (el.contains(doc.activeElement)) doc.activeElement.blur(); } else el.removeAttribute('aria-hidden');
    }
    announcer.textContent = on ? `Focus mode on. Press ${KEYS.focus} or Escape to leave.` : 'Focus mode off.';
  }

  return { isOn: () => on, toggle: () => set(!on), exit: () => { if (on) set(false); } };
}
