import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseTodos } from '../../src/state/model.js';
import { LIMITS } from '../../src/config.js';
import { createStore, memoryStorage, saveErrorMessage } from '../../src/state/store.js';
import { quiet, ids } from '../helpers.mjs';

const noEvents = { addListener() {} };

test('stored todos: ids are selector-safe and unique, junk tasks are dropped, long tasks are cut', () => {
  const out = normaliseTodos([
    { id: 'a"] x', task: 'one' },
    { id: 'dup', task: 'two' },
    { id: 'dup', task: 'three' },
    { id: '', task: 'four' },
    { id: 'b', task: '   ' },
    { id: 'c', task: { x: 1 } },
    { id: 'd', task: 'y'.repeat(5000) },
  ], ids(), 5);
  assert.deepEqual(out.map((t) => t.id), ['a___x', 'dup', 'dup-1', 'id1', 'd']);
  assert.ok(out.every((t) => /^[\w-]+$/.test(t.id)));
  assert.equal(out[4].task.length, LIMITS.taskChars);
});

test('stored name is cut to the input limit', async () => {
  const { area } = memoryStorage();
  await area.set({ extName: 'n'.repeat(500) });
  const store = await createStore(area, noEvents, { ...quiet, onError() {} });
  assert.equal(store.getState().name.length, LIMITS.nameChars);
});

test('a storage area that answers nothing loads as defaults', async () => {
  const store = await createStore({ get: async () => undefined, set: async () => {} }, noEvents, { ...quiet, onError: assert.fail });
  assert.deepEqual(store.getState().todos, []);
});

test('save errors say what happened and what to do', () => {
  assert.match(saveErrorMessage(new Error('Extension context invalidated.')), /Reload the page/);
  assert.match(saveErrorMessage(new Error('QUOTA_BYTES_PER_ITEM quota exceeded')), /Clear completed/);
  assert.match(saveErrorMessage(new Error('This request exceeds the MAX_WRITE_OPERATIONS_PER_MINUTE quota.')), /rate limiting/);
  assert.match(saveErrorMessage('plain'), /plain/);
  assert.match(saveErrorMessage(undefined), /unknown error/);
});

test('a good save clears an earlier save error, and only then', async () => {
  const { area } = memoryStorage();
  const msgs = [];
  const store = await createStore(area, noEvents, { ...quiet, onError: (m) => msgs.push(m), delay: 1 });
  const set = area.set.bind(area);
  area.set = async () => { throw new Error('Extension context invalidated.'); };
  store.update({ name: 'a' });
  await store.flush();
  assert.equal(msgs.length, 1);
  area.set = set;
  store.update({ name: 'b' });
  await store.flush();
  assert.deepEqual(msgs.slice(1), ['']);
  store.update({ name: 'c' });
  await store.flush();
  assert.equal(msgs.length, 2); // no empty call when there was nothing to clear
});
