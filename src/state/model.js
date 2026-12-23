import { UI, LIMITS } from '../config.js';

const DAYS_PER_WEEK = 7;
export const FILTER = { all: 'all', done: 'done', active: 'active' };
export const FILTERS = Object.values(FILTER);

const newId = () => crypto.randomUUID().slice(0, 8);

// Local calendar day as an integer (days since 1970-01-01): compact to sync, DST-safe.
export const dayNumber = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);

// null while young, then whole days, then whole weeks.
export function ageSince(added, today = dayNumber()) {
  const days = today - added;
  const { showAfterDays, weeksAfterDays } = UI.ageBadge;
  if (!(days >= showAfterDays)) return null;
  return days < weeksAfterDays ? { count: days, unit: 'day' } : { count: Math.floor(days / DAYS_PER_WEEK), unit: 'week' };
}

// "" while young, then "3d".."13d", then "2w", "3w", ...
export const ageLabel = (age) => (age ? `${age.count}${age.unit[0]}` : '');

// The whole numbers in a stored list of day numbers; anything else is dropped.
export const validDays = (list) => (Array.isArray(list) ? list.filter(Number.isInteger) : []);

// Days of the ISO week (Monday start) containing `today`, from a list of day numbers: sorted, unique, earlier weeks dropped. 1970-01-01 was a Thursday.
export function weekDoneDays(list, today = dayNumber()) {
  const monday = today - ((today + 3) % 7);
  return [...new Set(validDays(list).filter((d) => d >= monday && d <= today))].sort((a, b) => a - b);
}

// The days of this week on which every todo was done: today joins when the list is non-empty and all done; earlier weeks drop out.
export function nextWeekDone(todos, weekDone, today = dayNumber()) {
  const allDone = todos.length > 0 && todos.every((t) => t.done);
  return weekDoneDays(allDone ? [...weekDone, today] : weekDone, today);
}

// Stored data may be hand-edited, from an older build or corrupt: keep what is usable, never throw.
// Ids end up in selectors and element ids, so they are reduced to [\w-] and made unique; tasks are text, cut to the input's limit and never blank.
export function normaliseTodos(raw, makeId = newId, today = dayNumber()) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const unique = (id) => { let out = id, n = 1; while (!out || seen.has(out)) out = id ? `${id}-${n++}` : makeId(); seen.add(out); return out; };
  return raw
    .filter((t) => t && typeof t === 'object' && (typeof t.task === 'string' || typeof t.task === 'number') && String(t.task).trim() !== '')
    .map((t) => ({
      id: unique(t.id !== undefined && t.id !== null ? String(t.id).replace(/[^\w-]/g, '_') : ''),
      task: String(t.task).slice(0, LIMITS.taskChars),
      done: Boolean(t.done),
      added: Number.isInteger(t.added) && t.added >= 0 ? t.added : today, // legacy todos start counting from today
    }));
}

export const todosEqual = (a, b) =>
  a.length === b.length &&
  a.every((t, i) => t.id === b[i].id && t.task === b[i].task && t.done === b[i].done && t.added === b[i].added);

export function filterTodos(todos, filter) {
  if (filter === FILTER.done) return todos.filter((t) => t.done);
  if (filter === FILTER.active) return todos.filter((t) => !t.done);
  return todos.slice();
}

export const addTodo = (todos, task, makeId = newId, today = dayNumber()) => [...todos, { id: makeId(), task, done: false, added: today }];
export const toggleTodo = (todos, id) => todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
export const editTodo = (todos, id, task) => todos.map((t) => (t.id === id ? { ...t, task } : t));
export const removeTodo = (todos, id) => todos.filter((t) => t.id !== id);
export const clearDone = (todos) => todos.filter((t) => !t.done);

// Put removed todos back by id at their original positions (newest removal first), so todos added elsewhere meanwhile survive. `removed` is a list of batches of { todo, index }.
export function restoreRemoved(todos, removed) {
  const out = todos.slice();
  for (const batch of [...removed].reverse()) {
    for (const { todo, index } of batch) if (!out.some((t) => t.id === todo.id)) out.splice(Math.min(index, out.length), 0, todo);
  }
  return out;
}
export const countActive = (todos) => todos.filter((t) => !t.done).length;

const todosSize = (todos) => new TextEncoder().encode(JSON.stringify(todos)).length;
export const todosFit = (todos) => todosSize(todos) <= LIMITS.syncBytes;
// An edit may shrink or keep the list's size even when it is over budget; it may not grow past it.
export const editFits = (prev, next) => todosFit(next) || todosSize(next) <= todosSize(prev);

// Put one todo at `index` (its final position), clamped. Returns the same array when nothing moves.
export function moveTodoTo(todos, id, index) {
  const from = todos.findIndex((t) => t.id === id);
  if (from < 0) return todos;
  const to = Math.max(0, Math.min(todos.length - 1, index));
  if (to === from) return todos;
  const next = todos.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
