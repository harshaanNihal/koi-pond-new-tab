// Real-Chrome harness: the installed Google Chrome (no browser download) opens the built index.html over file:// (npm run test:e2e builds first).
// Each open() is a fresh browser context, so localStorage never leaks between tests.
import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));

// 2026-11-20 10:00 local: a Friday morning, ISO week 47.
export const NOW = new Date(2026, 10, 20, 10, 0, 0);

// Runs before the page's own scripts on every load. Seeds only on the first load of a tab, so a reload sees what the page saved.
function initScript({ seed, failSaves }) {
  try {
    if (!sessionStorage.getItem('e2e-seeded')) {
      sessionStorage.setItem('e2e-seeded', '1');
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
    }
  } catch { /* nothing to seed */ }
  if (failSaves) {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.startsWith('newtab:') && k !== 'newtab:filter') throw new Error('QUOTA_BYTES quota exceeded'); return set.call(this, k, v); };
  }
}

export async function launch() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
  return {
    close: () => browser.close(),
    // todos / name / kept / weekDone / filter seed the `newtab:` keys the page reads. Reduced motion by default so fades are instant.
    async open({ todos, name = 'Ada', kept, weekDone, filter, now = NOW, reduced = true, failSaves = false, touch = false, viewport = { width: 1280, height: 800 } } = {}) {
      const context = await browser.newContext({ viewport, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const seed = {};
      const put = (k, v) => { if (v !== undefined) seed[`newtab:${k}`] = JSON.stringify(v); };
      put('extName', name); put('toDoListExtension', todos); put('keptQuote', kept); put('weekDone', weekDone);
      if (filter) seed['newtab:filter'] = filter; // the filter is stored raw, not as JSON
      await context.clock.setFixedTime(now);
      await context.addInitScript(initScript, { seed, failSaves });
      // Every page the context opens is watched, second tabs included. A failing save logs the expected "Couldn't save" error; nothing else is waived.
      const errors = [];
      context.on('page', (p) => {
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => m.type() === 'error' && !(failSaves && m.text().startsWith("Couldn't save:")) && errors.push(m.text()));
      });
      const page = await context.newPage();
      await page.goto(pathToFileURL(`${root}index.html`).href);
      await page.locator('.clock__time').waitFor(); // main.js has run
      await page.locator('.greeting__hello').waitFor();
      await page.locator('.todos__list').waitFor({ state: 'attached' });
      return { page, context, errors };
    },
    // Opens a page, runs the body, and always closes the context. A page that logged an error fails the test (the storage error a failSaves test provokes is expected).
    async run(opts, body) {
      const { page, context, errors } = await this.open(opts);
      try {
        await body({ page, context });
        assert.deepEqual(errors, [], 'the page logged errors');
      } finally {
        await context.close();
      }
    },
  };
}

// Retry an assertion until it holds (fades and debounced saves settle on their own clock).
export async function eventually(check, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw e; await new Promise((r) => setTimeout(r, 25)); }
  }
}

// What the todo list shows, top to bottom: task text, or 'undo' for the undo row.
export const rows = (page) => page.locator('.todos__list > li').evaluateAll((lis) => lis.map((li) => (li.classList.contains('todo') ? li.querySelector('.todo__text').textContent : li.classList.contains('todo-undo') ? 'undo' : 'empty')));

export const stored = (page, key) => page.evaluate((k) => localStorage.getItem(`newtab:${k}`), key);

export const focusedIs = (loc) => loc.evaluate((el) => el === document.activeElement);
export const field = (page) => page.locator('#todo-input');
export const editBox = (page) => page.getByRole('textbox', { name: 'Edit task' });
export const undoBtn = (page) => page.getByRole('button', { name: 'Undo' });
export const row = (page, id) => page.locator(`.todo[data-id="${id}"]`);
export const edit = (page, id) => row(page, id).locator('[data-action="edit"]');
export const del = (page, id) => row(page, id).locator('[data-action="delete"]');
export const check = (page, id) => row(page, id).locator('.todo__check');

// Writes a `newtab:` key the way the page does (JSON); undefined removes it.
export const store = (page, key, value) => page.evaluate(([k, v]) => (v === undefined ? localStorage.removeItem(`newtab:${k}`) : localStorage.setItem(`newtab:${k}`, JSON.stringify(v))), [key, value]);

export const center = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y, bottom: b.y + b.height }; };

// Mouse drag of one row's grip, ending at `to` (a y coordinate, or a function of the grip's centre).
export async function drag(page, id, to, { release = true } = {}) {
  await row(page, id).hover();
  const g = await center(row(page, id).locator('.todo__grip'));
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await page.mouse.move(g.x, typeof to === 'function' ? to(g) : to, { steps: 10 });
  if (release) await page.mouse.up();
  return g;
}
