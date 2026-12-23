import { countActive, filterTodos, ageLabel, ageSince, dayNumber, FILTER } from '../../state/model.js';
import { UI } from '../../config.js';

export const KINDS = { check: '.todo__check', edit: '[data-action="edit"]', delete: '[data-action="delete"]' };
export const kindOf = (el) => (el.classList.contains('todo__check') ? 'check' : el.dataset.action);

const EMPTY = { [FILTER.done]: 'Nothing done yet', [FILTER.active]: 'Nothing left' };
const transient = (el) => el.closest('.todos__empty') || el.closest('.todo-undo'); // rows that vanish with their own button focused

const cloneOf = (tpl) => tpl.content.firstElementChild.cloneNode(true);

// Visible "3d" is hidden from assistive tech; a spoken "added 3 days ago" hangs off the checkbox instead.
function ageNodes(doc, todo, today) {
  const age = ageSince(todo.added, today);
  if (!age || todo.done) return [];
  const visible = doc.createElement('span');
  visible.className = 'todo__age';
  visible.setAttribute('aria-hidden', 'true');
  visible.textContent = ageLabel(age);
  const spoken = doc.createElement('span');
  spoken.className = 'sr-only';
  spoken.id = `todo-age-${todo.id}`;
  spoken.textContent = `added ${age.count} ${age.unit}${age.count === 1 ? '' : 's'} ago`;
  return [visible, spoken];
}

function attachEdit(els, handlers, li, id, value) {
  const input = li.querySelector('.todo__edit');
  li.classList.add('todo--editing');
  input.hidden = false;
  input.value = value;
  let settled = false; // Enter or Escape already ended this edit
  const finish = (save) => { settled = true; handlers.finishEdit(id, input.value, save); };
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); } // handled here: it must not also end focus mode
  });
  // Blur from a click or Tab means save. Decide now whether this input is still the live one (a rebuild detaches it later), and finish only after the press and its click are over, so the rebuild can't swallow the control being clicked.
  input.addEventListener('blur', () => {
    if (settled || !els.list.contains(input)) return;
    handlers.afterPress(() => handlers.finishEdit(id, input.value, true, false));
  });
}

function row(els, panel, handlers, todo, typed, today) {
  const li = cloneOf(els.rowTpl);
  const check = li.querySelector('.todo__check');
  const label = li.querySelector('.todo__text');
  li.dataset.id = todo.id;
  li.classList.toggle('todo--done', todo.done);
  check.id = `todo-${todo.id}`;
  check.checked = todo.done;
  label.htmlFor = check.id;
  label.textContent = todo.task;
  const age = ageNodes(els.doc, todo, today);
  if (age.length) {
    label.after(...age);
    li.classList.add('todo--aged');
    check.setAttribute('aria-describedby', age[1].id);
  }
  li.querySelector(KINDS.edit).setAttribute('aria-label', `Edit “${todo.task}”`);
  li.querySelector(KINDS.delete).setAttribute('aria-label', `Delete “${todo.task}”`);
  if (panel.editing === todo.id) attachEdit(els, handlers, li, todo.id, typed ?? todo.task);
  return li;
}

function undoRow(els, handlers, pending, todos, visible) {
  const li = cloneOf(els.undoTpl);
  const msg = li.querySelector('.todo-undo__msg');
  if (pending.task) msg.querySelector('q').textContent = pending.task; else msg.textContent = pending.label;
  li.querySelector('.link-btn').addEventListener('click', handlers.restore);
  const hair = li.querySelector('.todo-undo__hair');
  hair.style.setProperty('animation-duration', `${UI.undoMs}ms`);
  hair.style.setProperty('animation-delay', `${-(Date.now() - pending.start)}ms`); // a re-render must not restart the drain
  const at = new Map(todos.map((t, i) => [t.id, i]));
  return { li, pos: visible.filter((t) => at.get(t.id) < pending.at).length };
}

function emptyRow(els, handlers, filter) {
  const li = cloneOf(els.emptyTpl);
  li.querySelector('.todos__count').textContent = EMPTY[filter];
  li.querySelector('.link-btn').addEventListener('click', handlers.showAll);
  return li;
}

function buildRows(els, state, panel, handlers, visible, typed) {
  const { todos, filter } = state;
  const today = dayNumber();
  const rows = visible.map((t) => row(els, panel, handlers, t, panel.editing === t.id ? typed : undefined, today));
  if (panel.pending) {
    const undo = undoRow(els, handlers, panel.pending, todos, visible);
    rows.splice(undo.pos, 0, undo.li);
  } else if (todos.length && !visible.length) rows.push(emptyRow(els, handlers, filter));
  return rows;
}

// What the user was doing in the list before it is rebuilt: the open edit field, the focused control, the rows to fall back to.
function captureFocus({ doc, list, clearBtn }, panel) {
  const oldInput = list.querySelector('.todo__edit:not([hidden])');
  const sameRow = Boolean(oldInput && oldInput.closest('.todo').dataset.id === panel.editing);
  const active = doc.activeElement;
  const focusRow = active && active !== oldInput && list.contains(active) ? active.closest('.todo') : null;
  const fallbackIds = []; // next rows first, then previous
  if (focusRow) {
    for (let r = focusRow; r; r = r.nextElementSibling) fallbackIds.push(r.dataset.id);
    for (let r = focusRow.previousElementSibling; r; r = r.previousElementSibling) fallbackIds.push(r.dataset.id);
  }
  return {
    sameRow,
    hadFocus: sameRow && oldInput === active,
    typed: sameRow ? oldInput.value : undefined,
    footerFocus: Boolean(active && (active === clearBtn || transient(active))),
    kind: focusRow && kindOf(active),
    fallbackIds,
  };
}

function restoreFocus({ list, addInput }, { sameRow, hadFocus, kind, fallbackIds }, visible) {
  const input = list.querySelector('.todo__edit:not([hidden])');
  if (input && (hadFocus || !sameRow)) { input.focus(); if (!sameRow) input.select(); }
  else if (kind && KINDS[kind]) {
    const id = fallbackIds.find((i) => visible.some((t) => t.id === i));
    const target = id ? list.querySelector(`.todo[data-id="${id}"] ${KINDS[kind]}`) : addInput;
    target.focus();
  }
}

// Paints the panel from state plus the transient panel model ({ pending undo, editing id }), carrying focus and the open edit across the rebuild.
export function render(els, state, panel, handlers) {
  const { doc, root, list, footer, count, clearBtn, addInput } = els;
  const { todos, filter } = state;
  const visible = filterTodos(todos, filter);
  const before = captureFocus(els, panel);

  list.replaceChildren(...buildRows(els, state, panel, handlers, visible, before.typed));
  restoreFocus(els, before, visible);

  footer.hidden = todos.length === 0;
  const open = countActive(todos);
  count.textContent = !todos.length ? '' : open === 0 ? 'All done' : `${open} open`;
  clearBtn.hidden = !todos.some((t) => t.done);
  const now = doc.activeElement;
  if (before.footerFocus && (!now || !root.contains(now) || (now === clearBtn && clearBtn.hidden))) addInput.focus(); // Undo/Clear done just vanished
}
