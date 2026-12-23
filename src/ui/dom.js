export const isTyping = (t) => t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && t.type !== 'checkbox'));

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const noModifiers = (e) => !e.metaKey && !e.ctrlKey && !e.altKey;

// Runs fn now and every `ms` while the tab is visible; a tab coming back runs it once straight away.
export function pauseWhileHidden(fn, ms, doc) {
  let timer;
  const sync = () => {
    clearInterval(timer);
    if (doc.hidden) return;
    fn();
    timer = setInterval(fn, ms);
  };
  doc.addEventListener('visibilitychange', sync);
  sync();
}

// Tracks whether a pointer is down; the returned afterPress(fn) runs fn once the current press (if any) and the click it makes are over.
export function trackPress(doc) {
  let pressed = false;
  const press = (down) => () => { pressed = down; };
  doc.addEventListener('pointerdown', press(true), true);
  ['pointerup', 'pointercancel'].forEach((t) => doc.addEventListener(t, press(false), true));
  return (fn) => {
    if (!pressed) return void setTimeout(fn, 0);
    doc.addEventListener('pointerup', () => setTimeout(fn, 0), { once: true, capture: true });
  };
}
