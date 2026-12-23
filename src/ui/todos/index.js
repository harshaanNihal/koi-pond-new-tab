import { toggleTodo, addTodo, editTodo, editFits, removeTodo, clearDone, restoreRemoved, moveTodoTo, todosFit, filterTodos, FILTER } from '../../state/model.js';
import { KEYS, LIMITS, UI } from '../../config.js';
import { trackPress } from '../dom.js';
import { createDrag } from './drag.js';
import { render, KINDS, kindOf } from './render.js';
import { bindFilter } from './filter.js';

const LIST_FULL_MESSAGE = 'Your list is full for Chrome sync. Clear done tasks to add more.';

// The add field: Enter adds a task and Escape in an empty field just leaves it.
// The key badge says "/" at rest and "Enter" once there is text.
function bindAddField(root, addInput, { add, setStatus }) {
  const key = root.querySelector('.todos__key');
  const syncKey = () => {
    const has = addInput.value.trim() !== '';
    key.textContent = has ? 'Enter' : KEYS.add;
    key.classList.toggle('todos__key--enter', has);
  };
  // preventDefault marks the Escape handled, so it does not also end focus mode.
  addInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing || addInput.value !== '') return;
    e.preventDefault();
    addInput.blur();
  });
  ['input', 'blur', 'focus'].forEach((t) => addInput.addEventListener(t, syncKey));

  root.querySelector('.todos__form').addEventListener('submit', (e) => {
    e.preventDefault();
    const task = addInput.value.trim();
    if (!task) return;
    if (!add(task)) return setStatus(LIST_FULL_MESSAGE);
    addInput.value = '';
    syncKey();
  });
  syncKey();
}

// Keys on a row's controls: arrows move focus between rows (with Alt, move the row), `e` edits, Delete removes, Escape leaves the control.
function bindListKeys(list, { move, startEdit, removeOne }) {
  list.addEventListener('keydown', (e) => {
    const kind = kindOf(e.target);
    const li = e.target.closest('.todo');
    if (!kind || !li || e.metaKey || e.ctrlKey) return; // not a row control (e.g. the edit field)
    const id = li.dataset.id;
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      const other = k === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling;
      if (!e.altKey) return other?.querySelector(KINDS[kind])?.focus();
      if (other?.classList.contains('todo')) move(id, other.dataset.id, k === 'ArrowUp' ? 'Moved up' : 'Moved down');
    } else if (e.altKey) {
      return;
    } else if (k === KEYS.edit || KEYS.delete.includes(k)) {
      e.preventDefault();
      if (e.repeat) return; // a held key must not chew through the list
      if (k === KEYS.edit) startEdit(id); else removeOne(id);
    } else if (k === 'Escape') {
      e.target.blur();
    }
  });
}

// panel is what the list shows beyond the stored state: the removals still to undo, and the row being edited.
// Changes to the todos go through commit(), which clears the old undo and status message first. The two removals are the exception: they write the store themselves because they add to the undo instead of clearing it.
export function mountTodos(root, store) {
  const doc = root.ownerDocument;
  const footer = root.querySelector('.todos__footer');
  const count = root.querySelector('.todos__open');
  const list = root.querySelector('.todos__list');
  const clearBtn = root.querySelector('.todos__clear');
  const addInput = root.querySelector('.todos__form input');
  addInput.maxLength = LIMITS.taskChars;
  const [rowTpl, undoTpl, emptyTpl] = ['todo-item', 'undo-row', 'empty-row'].map((id) => doc.getElementById(id));
  rowTpl.content.querySelector('.todo__edit').maxLength = LIMITS.taskChars;

  // This status line is ours alone: storage errors live in main.js's separate alert line and are never cleared here.
  const status = root.querySelector('[role="status"]');
  const setStatus = (msg = '') => { status.textContent = msg; };
  const announce = root.querySelector('.todos__announce'); // the undo row is not live, so its message is read from here

  const panel = { pending: null, editing: null };
  let undoTimer;
  const els = { doc, root, list, footer, count, clearBtn, addInput, rowTpl, undoTpl, emptyTpl };
  const drag = createDrag({ list, onDrop: drop });
  const handlers = { finishEdit, restore, showAll: () => store.update({ filter: FILTER.all }), afterPress: trackPress(doc) };
  const paint = () => {
    drag.cancel(); // the rows it was moving are about to be replaced
    const state = store.getState();
    if (!filterTodos(state.todos, state.filter).some((t) => t.id === panel.editing)) panel.editing = null; // the edited row is gone or filtered out
    render(els, state, panel, handlers);
  };

  function commit(todos, extra) {
    panel.pending = null;
    clearTimeout(undoTimer);
    announce.textContent = '';
    setStatus();
    store.update({ todos, ...extra });
  }

  function add(task) {
    const { todos, filter } = store.getState();
    const next = addTodo(todos, task);
    if (!todosFit(next)) return false;
    commit(next, filter === FILTER.done && { filter: FILTER.all }); // a new task would vanish under Done
    return true;
  }

  const toggle = (id) => commit(toggleTodo(store.getState().todos, id));

  function move(id, toId, said) {
    const { todos } = store.getState();
    const next = moveTodoTo(todos, id, todos.findIndex((t) => t.id === toId));
    if (next === todos) return;
    commit(next);
    announce.textContent = said;
  }

  function drop(id, refId, after) {
    const { todos } = store.getState();
    const rest = todos.filter((t) => t.id !== id);
    const next = moveTodoTo(todos, id, rest.findIndex((t) => t.id === refId) + (after ? 1 : 0));
    if (next === todos) return false;
    commit(next);
    announce.textContent = 'Moved';
    return true;
  }

  function finishEdit(id, value, save, refocus = true) {
    const task = value.trim();
    const { todos } = store.getState();
    const changed = save && task && task !== todos.find((t) => t.id === id)?.task;
    const next = changed ? editTodo(todos, id, task) : null; // unchanged text writes nothing, so a pending undo survives
    if (next && !editFits(todos, next)) return setStatus(LIST_FULL_MESSAGE); // stay in the field with the typed text
    if (panel.editing === id) panel.editing = null; // another row may have been opened since
    if (next) commit(next);
    paint();
    if (refocus) list.querySelector(`.todo[data-id="${id}"] ${KINDS.edit}`)?.focus();
  }

  // While an undo is pending every further removal is kept too, so Undo brings all of them back.
  function rememberRemoval(removals, label, task) {
    const removed = [...(panel.pending?.removed ?? []), removals];
    const one = removed.length === 1;
    panel.pending = { removed, label: one ? label : `Removed ${removed.flat().length}.`, task: one ? task : undefined, at: removals[0].index, start: Date.now() };
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { panel.pending = null; paint(); }, UI.undoMs);
    announce.textContent = `${panel.pending.task ? `Deleted “${panel.pending.task}”.` : panel.pending.label} Press Command or Control Z to undo.`;
  }

  function removeOne(id) {
    const { todos } = store.getState();
    const index = todos.findIndex((t) => t.id === id);
    if (index < 0) return;
    rememberRemoval([{ todo: todos[index], index }], 'Deleted.', todos[index].task);
    store.update({ todos: removeTodo(todos, id) });
  }

  function removeDone() {
    const { todos } = store.getState();
    const removals = todos.map((todo, index) => ({ todo, index })).filter((r) => r.todo.done);
    rememberRemoval(removals, `Cleared ${removals.length}.`);
    store.update({ todos: clearDone(todos) });
  }

  function restore() {
    if (!panel.pending) return;
    const { removed } = panel.pending;
    commit(restoreRemoved(store.getState().todos, removed));
    paint(); // the label must go even if the todos were already back
  }

  bindFilter(root, store);

  bindAddField(root, addInput, { add, setStatus });
  bindListKeys(list, { move, startEdit, removeOne });

  function startEdit(id) {
    panel.editing = id;
    paint();
  }

  list.addEventListener('change', (e) => {
    if (e.target.classList.contains('todo__check')) toggle(e.target.closest('.todo').dataset.id);
  });
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.closest('.todo').dataset.id;
    if (btn.dataset.action === 'delete') removeOne(id);
    else startEdit(id);
  });
  clearBtn.addEventListener('click', removeDone);

  store.subscribe(paint);
  paint();

  return {
    cancelDrag: drag.cancel,
    focusAdd: () => addInput.focus(),
    canUndo: () => panel.pending !== null,
    undo: restore,
  };
}
