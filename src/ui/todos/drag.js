import { reducedMotion } from '../dom.js';
import { UI } from '../../config.js';

// Drag by the grip, pointer events only. The row follows the pointer and the rows between slide a step to open the gap it will land in.
export function createDrag({ list, onDrop }) {
  let drag = null; // { id, li, startY, rows, from, step, top0, h0, min, max }
  let sortTimer;

  const move = (li, y) => (y ? li.style.setProperty('transform', `translateY(${y}px)`) : li.style.removeProperty('transform'));

  function target(y) { // dragged row's centre against the others' original centres
    const { rows, from, step, h0, top0, min, max } = drag;
    const dy = Math.min(max, Math.max(min, y - drag.startY));
    const mid = top0 + h0 / 2 + dy;
    const n = rows.filter((r, i) => i !== from && r.top + r.h / 2 < mid).length;
    return { dy, n, step, from };
  }

  function place(y) {
    const { dy, n, step, from } = target(y);
    move(drag.li, dy);
    drag.rows.forEach((r, i) => i !== from && move(r.li, n > from && i > from && i <= n ? -step : n < from && i >= n && i < from ? step : 0));
  }

  function end(clearNow = false) {
    if (!drag) return;
    const { rows } = drag;
    drag = null;
    rows.forEach((r) => { r.li.classList.remove('todo--dragging'); move(r.li, 0); });
    clearTimeout(sortTimer);
    const done = () => list.classList.remove('todos__list--sorting');
    if (clearNow) done(); else sortTimer = setTimeout(done, UI.fadeMs); // siblings slide back first
  }

  function drop(y) {
    const { id, rows, top0 } = drag;
    const { dy, n } = target(y);
    const others = rows.filter((r) => r.li.dataset.id !== id);
    end(true);
    const ref = others[Math.min(n, others.length - 1)];
    if (!ref || !onDrop(id, ref.li.dataset.id, n >= others.length)) return;
    const li = list.querySelector(`.todo[data-id="${id}"]`); // FLIP: glide from where it was dropped to its slot
    const d = li && top0 + dy - li.getBoundingClientRect().top;
    if (d && !reducedMotion()) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: UI.fadeMs, easing: UI.ease });
  }

  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.todo__grip');
    const li = grip?.closest('.todo');
    if (!li || e.button !== 0 || li.classList.contains('todo--editing') || drag) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const rows = [...list.querySelectorAll('.todo')].map((r) => { const b = r.getBoundingClientRect(); return { li: r, top: b.top, h: b.height }; });
    const from = rows.findIndex((r) => r.li === li);
    const { top: top0, h: h0 } = rows[from];
    const step = h0 + (rows.length > 1 ? rows[1].top - rows[0].top - rows[0].h : 0); // the dragged row's own height plus the list gap, so wrapped rows still open a gap that fits
    const min = rows[0].top - top0 - h0 / 2, max = rows[rows.length - 1].top + rows[rows.length - 1].h - top0 - h0 / 2;
    clearTimeout(sortTimer);
    list.classList.add('todos__list--sorting');
    drag = { id: li.dataset.id, li, startY: e.clientY, rows, from, step, top0, h0, min, max };
    li.classList.add('todo--dragging');
  });
  list.addEventListener('pointermove', (e) => { if (drag) place(e.clientY); });
  list.addEventListener('pointerup', (e) => { if (drag) drop(e.clientY); });
  list.addEventListener('pointercancel', () => end());

  // Ends a drag without dropping: Escape, or a repaint that has replaced the rows it was moving. Says whether there was one.
  return {
    cancel() {
      if (!drag) return false;
      end();
      return true;
    },
  };
}
