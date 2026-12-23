import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../src/state/model.js';
import { createStore, memoryStorage, webStorage } from '../../src/state/store.js';
import { T as todo, quiet, ids } from '../helpers.mjs';

const T = (id, task, done) => todo(id, task, done, 10);

test('normaliseTodos', () => {
  assert.deepEqual(m.normaliseTodos('x'), []);
  assert.deepEqual(m.normaliseTodos(undefined), []);
  const out = m.normaliseTodos([{ task: 5, done: 1 }, { id: 9, done: 'x', task: 'a' }, null, 'junk'], ids(), 50);
  assert.deepEqual(out, [{ id: 'id1', task: '5', done: true, added: 50 }, { id: '9', task: 'a', done: true, added: 50 }]);
  assert.deepEqual(Object.keys(out[0]), ['id', 'task', 'done', 'added']);
  assert.equal(m.normaliseTodos([{ task: 'a' }])[0].id.length, 8);
});

test('todosEqual', () => {
  assert.ok(m.todosEqual([T('a')], [{ done: false, task: 'a', id: 'a', added: 10 }]));
  assert.ok(!m.todosEqual([T('a')], [T('b')]));
  assert.ok(!m.todosEqual([T('a')], [T('a', 'x')]));
  assert.ok(!m.todosEqual([T('a')], [T('a', 'a', true)]));
  assert.ok(!m.todosEqual([T('a')], []));
});

test('todo operations return new arrays', () => {
  const a = [T('a'), T('b', 'b', true)];
  const added = m.addTodo(a, 'c', ids(), 77);
  assert.deepEqual(added[2], { id: 'id1', task: 'c', done: false, added: 77 });
  assert.equal(a.length, 2);
  assert.equal(m.toggleTodo(a, 'a')[0].done, true);
  assert.equal(a[0].done, false);
  assert.equal(m.editTodo(a, 'a', 'z')[0].task, 'z');
  assert.deepEqual(m.removeTodo(a, 'a'), [a[1]]);
  assert.deepEqual(m.clearDone(a), [a[0]]);
  assert.deepEqual(m.filterTodos(a, 'done'), [a[1]]);
  assert.deepEqual(m.filterTodos(a, 'active'), [a[0]]);
  assert.deepEqual(m.filterTodos(a, 'all'), a);
  assert.notEqual(m.filterTodos(a, 'all'), a);
  assert.equal(m.countActive(a), 1);
});

// store helpers
function fakeChanged() {
  const l = [];
  return { onChanged: { addListener: (f) => l.push(f) }, fire: (c, area = 'sync') => l.forEach((f) => f(c, area)) };
}
async function setup(seed = {}, area = memoryStorage().area) {
  await area.set(seed);
  const { onChanged, fire } = fakeChanged();
  const errors = [];
  const sets = [];
  const orig = area.set.bind(area);
  area.set = async (i) => { sets.push(i); return orig(i); };
  const store = await createStore(area, onChanged, { ...quiet, onError: (e) => errors.push(e), delay: 5 });
  sets.length = 0;
  return { store, fire, errors, sets, area };
}

test('store: load writes nothing; defaults', async () => {
  const { store, sets } = await setup();
  assert.deepEqual(store.getState(), { name: '', todos: [], filter: 'all', kept: null, weekDone: [] });
  assert.equal(sets.length, 0);
});

test('store: loads stored values', async () => {
  const { store } = await setup({ extName: 'Ann', toDoListExtension: [{ id: 'a', task: 't', done: true, added: 10 }] });
  assert.deepEqual(store.getState(), { name: 'Ann', filter: 'all', todos: [T('a', 't', true)], kept: null, weekDone: [] });
});

test('store: corrupt values load as defaults', async () => {
  const { store } = await setup({ toDoListExtension: 'x', extName: 5 });
  assert.deepEqual(store.getState(), { name: '', todos: [], filter: 'all', kept: null, weekDone: [] });
});

test('store: update persists only changed mapped keys', async () => {
  const { store, sets } = await setup();
  store.update({ filter: 'done', name: '' });
  await store.flush();
  assert.deepEqual(sets, []); // the filter is per device and never written
  assert.equal(store.getState().filter, 'done');
  store.update({ name: 'Bo', todos: [T('a')] });
  await store.flush();
  assert.deepEqual(sets, [{ extName: 'Bo', toDoListExtension: [T('a')] }]);
  store.update({ name: 'Bo' });
  await store.flush();
  assert.equal(sets.length, 1);
});

test('store: load failure guards writes', async () => {
  const errors = [];
  const sets = [];
  const area = { get: async () => { throw new Error('boom'); }, set: async (i) => { sets.push(i); } };
  const orig = console.error; console.error = () => {};
  const store = await createStore(area, fakeChanged().onChanged, { ...quiet, onError: (e) => errors.push(e) });
  console.error = orig;
  assert.equal(errors.length, 1);
  store.update({ name: 'x' });
  await store.flush();
  assert.equal(store.getState().name, 'x');
  assert.equal(sets.length, 0);
});

test('store: rejected write rolls back to the last saved state and reports', async () => {
  const { store, errors, area } = await setup({ extName: 'Ann' });
  area.set = async () => { throw new Error('quota'); };
  store.update({ name: 'x', todos: [T('a')] });
  assert.equal(store.getState().name, 'x');
  await store.flush();
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Couldn't save: Chrome sync is full\./);
  assert.equal(store.getState().name, 'Ann');
  assert.deepEqual(store.getState().todos, []);
});

test('store: 5 rapid updates coalesce into one write with the latest value', async () => {
  const { store, sets } = await setup();
  for (let i = 1; i <= 5; i++) store.update({ todos: [T('a', `v${i}`)] });
  assert.equal(sets.length, 0);
  await new Promise((r) => setTimeout(r, 30)); // the debounce timer fires on its own
  assert.deepEqual(sets, [{ toDoListExtension: [T('a', 'v5')] }]);
});

test('todosFit refuses lists over the sync item budget', () => {
  assert.ok(m.todosFit([T('a')]));
  const big = Array.from({ length: 200 }, (_, i) => T(`id${i}`, 'x'.repeat(30)));
  assert.ok(!m.todosFit(big));
});

test('store: own echo ignored even after a second quick write', async () => {
  const { store, fire } = await setup();
  const first = [T('a')];
  const second = [T('a'), T('b')];
  store.update({ todos: first });
  await store.flush();
  store.update({ todos: second });
  await store.flush();
  fire({ toDoListExtension: { newValue: first } });
  assert.ok(m.todosEqual(store.getState().todos, second));
  fire({ toDoListExtension: { newValue: second } });
  assert.ok(m.todosEqual(store.getState().todos, second));
});

test('store: remote change merges, removed key resets, other areas ignored', async () => {
  const { store, fire, sets } = await setup({ extName: 'Ann' });
  let calls = 0;
  store.subscribe(() => calls++);
  fire({ extName: { newValue: 'Zed' } }, 'local');
  assert.equal(store.getState().name, 'Ann');
  fire({ extName: { newValue: 'Zed' } });
  assert.deepEqual([store.getState().name, store.getState().filter], ['Zed', 'all']);
  assert.equal(calls, 1);
  fire({ extName: { oldValue: 'Zed' } });
  assert.equal(store.getState().name, '');
  assert.equal(sets.length, 0);
});

test('store: subscribe, unsubscribe, stable getState', async () => {
  const { store } = await setup();
  const s0 = store.getState();
  assert.equal(store.getState(), s0);
  const seen = [];
  const off = store.subscribe((s) => seen.push(s));
  store.update({ name: 'A' });
  assert.notEqual(store.getState(), s0);
  assert.equal(seen.length, 1);
  assert.equal(seen[0], store.getState());
  const s1 = store.getState();
  store.update({ name: 'A' });
  assert.equal(store.getState(), s1);
  off();
  store.update({ name: 'B' });
  assert.equal(seen.length, 1);
});

// --- localStorage fallback (index.html opened outside the extension) ---

function fakeLocalStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), data };
}
function fakeWindow() {
  const handlers = [];
  return { addEventListener: (type, fn) => type === 'storage' && handlers.push(fn), emit: (e) => handlers.forEach((fn) => fn(e)) };
}

test('webStorage round-trips state through prefixed localStorage keys', async () => {
  const ls = fakeLocalStorage();
  const { area, onChanged } = webStorage(ls, fakeWindow());
  const store = await createStore(area, onChanged, { ...quiet, onError: assert.fail });
  store.update({ name: 'Sam Lee', filter: 'done' });
  await store.flush();
  assert.equal(ls.data.get('newtab:extName'), '"Sam Lee"');
  const again = webStorage(ls, fakeWindow());
  const reloaded = await createStore(again.area, again.onChanged, { ...quiet, onError: assert.fail });
  assert.equal(reloaded.getState().name, 'Sam Lee');
  assert.equal(reloaded.getState().filter, 'all');
});

test('webStorage ignores unprefixed and corrupt values', async () => {
  const ls = fakeLocalStorage({ extName: 'old raw value', 'newtab:toDoListExtension': '{not json' });
  const { area, onChanged } = webStorage(ls, fakeWindow());
  const store = await createStore(area, onChanged, { ...quiet, onError: assert.fail });
  assert.equal(store.getState().name, '');
  assert.deepEqual(store.getState().todos, []);
});

test('webStorage picks up writes from another tab', async () => {
  const ls = fakeLocalStorage();
  const win = fakeWindow();
  const { area, onChanged } = webStorage(ls, win);
  const store = await createStore(area, onChanged, { ...quiet, onError: assert.fail });
  ls.setItem('newtab:extName', '"Ada"');
  win.emit({ key: 'newtab:extName', newValue: '"Ada"' });
  win.emit({ key: 'someone-else', newValue: '"x"' });
  assert.equal(store.getState().name, 'Ada');
});

// --- flush triggers, in-flight writes, rollback ---

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function deferredArea(area) {
  const calls = [];
  area.set = (items) => new Promise((resolve, reject) => calls.push({ items, resolve, reject }));
  return calls;
}

test('store: flushes on pagehide and on visibilitychange to hidden', async () => {
  const handlers = {};
  const win = { addEventListener: (t, f) => (handlers[t] = f) };
  const doc = { visibilityState: 'visible', addEventListener: (t, f) => (handlers[t] = f) };
  const area = memoryStorage().area;
  const sets = [];
  const orig = area.set.bind(area);
  area.set = async (i) => { sets.push(i); return orig(i); };
  const store = await createStore(area, fakeChanged().onChanged, { onError: assert.fail, delay: 60000, win, doc });
  store.update({ name: 'A' });
  handlers.pagehide();
  await tick();
  assert.deepEqual(sets, [{ extName: 'A' }]);
  store.update({ name: 'B' });
  handlers.visibilitychange(); // still visible: no write
  await tick();
  assert.equal(sets.length, 1);
  doc.visibilityState = 'hidden';
  handlers.visibilitychange();
  await tick();
  assert.deepEqual(sets[1], { extName: 'B' });
});

test('store: a remote change during a dirty or in-flight write does not override the local edit', async () => {
  const { store, fire, area } = await setup({ extName: 'Ann' });
  store.update({ name: 'Mine' });
  fire({ extName: { newValue: 'Theirs' } }); // dirty
  assert.equal(store.getState().name, 'Mine');
  const calls = deferredArea(area);
  const done = store.flush();
  fire({ extName: { newValue: 'Theirs2' } }); // in flight
  assert.equal(store.getState().name, 'Mine');
  store.update({ name: 'Newest' });
  calls[0].resolve();
  await done;
  assert.equal(store.getState().name, 'Newest');
});

test('store: rollback after a successful write returns to that saved state', async () => {
  const { store, errors, area } = await setup({ extName: 'Ann' });
  store.update({ name: 'Bo' });
  await store.flush();
  area.set = async () => { throw new Error('quota'); };
  store.update({ name: 'Cy' });
  await store.flush();
  assert.equal(errors.length, 1);
  assert.equal(store.getState().name, 'Bo');
});

test('store: a flush with nothing new writes nothing', async () => {
  const { store, sets } = await setup({ extName: 'Ann' });
  store.update({ name: 'Bo' });
  store.update({ name: 'Ann' }); // back to what storage holds
  await store.flush();
  assert.equal(sets.length, 0);
  store.update({ name: 'Bo' });
  await store.flush();
  assert.equal(sets.length, 1);
  store.update({ name: 'Ann' });
  store.update({ name: 'Bo' });
  await store.flush();
  assert.equal(sets.length, 1);
});

test('store: overlapping writes resolve by id, not stack order', async () => {
  const { store, fire, errors, area } = await setup({ extName: 'Ann' });
  const calls = deferredArea(area);
  store.update({ name: 'One' });
  const f1 = store.flush();
  store.update({ name: 'Two' });
  const f2 = store.flush();
  assert.equal(calls.length, 2);
  calls[1].resolve(); // second finishes first
  await f2;
  calls[0].reject(new Error('late failure')); // the older write fails afterwards
  await f1;
  assert.equal(errors.length, 1);
  assert.equal(store.getState().name, 'Two'); // the newer write defines the state; no stale rollback
  fire({ extName: { newValue: 'Two' } });
  assert.equal(store.getState().name, 'Two');
  fire({ extName: { newValue: 'Remote' } });
  assert.equal(store.getState().name, 'Remote'); // settled: remote changes flow again
});

test('moveTodoTo puts a todo at its final index, clamps, and no-ops return the same array', () => {
  const a = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(m.moveTodoTo(a, 'a', 2).map((t) => t.id), ['b', 'c', 'a'])
  assert.deepEqual(m.moveTodoTo(a, 'c', 0).map((t) => t.id), ['c', 'a', 'b'])
  assert.deepEqual(m.moveTodoTo(a, 'b', 9).map((t) => t.id), ['a', 'c', 'b'])
  assert.equal(m.moveTodoTo(a, 'b', 1), a)
  assert.equal(m.moveTodoTo(a, 'zz', 0), a)
})

test('ageLabel', () => {
  const exp = [[0, ''], [2, ''], [3, '3d'], [13, '13d'], [14, '2w'], [30, '4w']];
  for (const [d, l] of exp) assert.equal(m.ageLabel(m.ageSince(100 - d, 100)), l, `${d} days`);
  assert.equal(m.ageLabel(m.ageSince(105, 100)), '');
});

test('added: legacy gets today, valid kept, toggle/edit/move keep it', () => {
  const [a, b, c] = m.normaliseTodos([{ id: 'a', task: 'x' }, { id: 'b', task: 'y', added: 12 }, { id: 'c', task: 'z', added: 1.5 }], undefined, 40);
  assert.deepEqual([a.added, b.added, c.added], [40, 12, 40]);
  assert.equal(m.toggleTodo([b], 'b')[0].added, 12);
  assert.equal(m.editTodo([b], 'b', 'z')[0].added, 12);
  assert.equal(m.moveTodoTo([a, b], 'b', 0)[0].added, 12);
  assert.ok(!m.todosEqual([a], [{ ...a, added: 41 }]));
  assert.equal(m.dayNumber(new Date(2024, 0, 2, 23, 59)) - m.dayNumber(new Date(2024, 0, 1, 0, 0)), 1);
});

test('weekDoneDays keeps this ISO week, drops earlier weeks, resets on Monday', () => {
  const mon = 20000 - ((20000 + 3) % 7), sun = mon + 6; // a Monday and the Sunday after it
  assert.deepEqual(m.weekDoneDays([mon + 2, mon, mon + 2, mon - 1, 'x', 1.5], mon + 2), [mon, mon + 2], 'same week kept, Sunday before dropped, deduped, sorted');
  assert.deepEqual(m.weekDoneDays([mon - 3, mon - 1], mon), [], 'Monday starts a fresh week');
  assert.deepEqual(m.weekDoneDays([mon, sun], sun), [mon, sun], 'Sunday still belongs to that week');
  assert.deepEqual(m.weekDoneDays([mon + 3], mon + 2), [], 'a future day is not this week\'s');
  assert.deepEqual(m.weekDoneDays(undefined, mon), []);
  assert.equal(new Date(mon * 86400000).getUTCDay(), 1, 'the helper\'s Monday is a real Monday');
});

test('store: weekDone round-trips and bad values load as empty', async () => {
  const { store, sets } = await setup({ weekDone: [5, 6, 'x', 7.5] });
  assert.deepEqual(store.getState().weekDone, [5, 6]);
  store.update({ weekDone: [5, 6, 9] });
  await store.flush();
  assert.deepEqual(sets, [{ weekDone: [5, 6, 9] }]);
  store.update({ weekDone: [5, 6, 9] });
  await store.flush();
  assert.equal(sets.length, 1, 'an equal list writes nothing');
  assert.deepEqual((await setup({ weekDone: 'x' })).store.getState().weekDone, []);
});

test('store: kept quote round-trips; invalid stored values load as null', async () => {
  const q = { quote: 'Less, but better.', author: 'Dieter Rams' };
  const { store, sets } = await setup({ keptQuote: { ...q, extra: 1 } });
  assert.deepEqual(store.getState().kept, q);
  store.update({ kept: null });
  await store.flush();
  assert.deepEqual(sets, [{ keptQuote: null }]);
  store.update({ kept: q });
  await store.flush();
  assert.deepEqual(sets[1], { keptQuote: q });
  for (const bad of ['x', 5, [], { quote: 'a' }, { quote: '', author: 'b' }, { quote: 1, author: 'b' }]) {
    assert.equal((await setup({ keptQuote: bad })).store.getState().kept, null, JSON.stringify(bad));
  }
});

test('restoreRemoved puts batches back by id at their old positions, newest removal first, and skips todos already present', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => T(id));
  const first = [{ todo: b, index: 1 }];
  const second = [{ todo: d, index: 2 }]; // d sat at index 2 once b was gone
  assert.deepEqual(m.restoreRemoved([a, c], [first, second]).map((t) => t.id), ['a', 'b', 'c', 'd']);
  const x = T('x');
  assert.deepEqual(m.restoreRemoved([a, c, x], [first, second]).map((t) => t.id), ['a', 'b', 'c', 'd', 'x'], 'a todo added meanwhile survives');
  assert.deepEqual(m.restoreRemoved([a, b], [first]).map((t) => t.id), ['a', 'b'], 'already back: nothing doubled');
  assert.deepEqual(m.restoreRemoved([], [[{ todo: a, index: 9 }]]).map((t) => t.id), ['a'], 'index is clamped');
  const input = [a, c];
  m.restoreRemoved(input, [first]);
  assert.deepEqual(input, [a, c], 'the inputs are not mutated');
});

test('nextWeekDone adds today when every todo is done, keeps the week otherwise, and drops earlier weeks', () => {
  const mon = 20000 - ((20000 + 3) % 7);
  const done = [T('a', 't', true), T('b', 't', true)];
  assert.deepEqual(m.nextWeekDone(done, [mon], mon + 2), [mon, mon + 2], 'all done: today joins');
  assert.deepEqual(m.nextWeekDone(done, [mon, mon + 2], mon + 2), [mon, mon + 2], 'and never twice');
  assert.deepEqual(m.nextWeekDone([...done, T('c')], [mon], mon + 2), [mon], 'one open todo: nothing added, nothing removed');
  assert.deepEqual(m.nextWeekDone([], [mon], mon + 2), [mon], 'an empty list is not "all done"');
  assert.deepEqual(m.nextWeekDone(done, [mon - 3], mon), [mon], 'a new week starts clean');
});

test('editFits refuses an edit that grows an over-budget list but allows one that shrinks it', () => {
  const full = Array.from({ length: 150 }, (_, i) => T(`id${i}`, 'x'.repeat(30)));
  assert.ok(!m.todosFit(full));
  const grown = m.editTodo(full, 'id0', 'x'.repeat(60));
  const shrunk = m.editTodo(full, 'id0', 'x');
  assert.ok(!m.editFits(full, grown));
  assert.ok(m.editFits(full, shrunk));
});
