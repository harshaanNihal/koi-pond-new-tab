// The key card, focus mode, and how Escape peels them, in real Chrome.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../helpers.mjs';
import { launch, rows, eventually, focusedIs, field, edit, check, drag } from './page.mjs';

const chrome = await launch();
after(() => chrome.close());

const card = (page) => page.locator('.quote__keys');
const hint = (page) => page.getByRole('button', { name: '? keys' });
const back = (page) => page.getByRole('button', { name: 'Back' });
const focusMode = (page) => page.evaluate(() => document.body.hasAttribute('data-focus'));
const editing = (page) => page.locator('.todo__edit:not([hidden])').count().then((n) => n > 0);
const dragging = (page) => page.locator('.todo--dragging').count().then((n) => n > 0);
const set = [T('a', 'a', true), T('b'), T('c')];

test('"?" opens the key card in place of the quote', () => chrome.run({}, async ({ page }) => {
  await page.keyboard.press('?');
  assert.ok(await card(page).isVisible());
  assert.match(await card(page).textContent(), /Add a task/);
  assert.ok(await page.locator('.quote__text').isHidden());
  assert.ok(await page.locator('.quote__next').isHidden() && await page.locator('.quote__keep').isHidden());
}));

test('"?" again closes the key card', () => chrome.run({}, async ({ page }) => {
  await page.keyboard.press('?');
  await page.keyboard.press('?');
  assert.ok(await card(page).isHidden());
  assert.ok(await page.locator('.quote__text').isVisible());
}));

test('"? keys" opens the card and moves focus to Back; Enter on Back closes it and returns focus', () => chrome.run({}, async ({ page }) => {
  await hint(page).click();
  assert.ok(await card(page).isVisible());
  assert.ok(await focusedIs(back(page)));
  await page.keyboard.press('Enter');
  assert.ok(await card(page).isHidden());
  assert.ok(await focusedIs(hint(page)));
}));

test('Tab does not close the key card', () => chrome.run({}, async ({ page }) => {
  await page.keyboard.press('?');
  await page.keyboard.press('Tab');
  assert.ok(await card(page).isVisible());
}));

test('clicking elsewhere closes the key card', () => chrome.run({}, async ({ page }) => {
  await page.keyboard.press('?');
  await page.mouse.click(5, 5);
  assert.ok(await card(page).isHidden());
}));

test('"?" types a question mark when typing in a field, and does nothing in focus mode', () => chrome.run({ todos: set }, async ({ page }) => {
  await field(page).focus();
  await page.keyboard.type('why?');
  assert.equal(await field(page).inputValue(), 'why?');
  assert.ok(await card(page).isHidden());
  await field(page).blur();
  await page.keyboard.press('f');
  await page.keyboard.press('?');
  assert.ok(await card(page).isHidden());
}));

test('"/" closes the key card and still reaches the add field', () => chrome.run({}, async ({ page }) => {
  await page.keyboard.press('?');
  await page.keyboard.press('/');
  assert.ok(await card(page).isHidden());
  assert.ok(await focusedIs(field(page)));
  assert.equal(await field(page).inputValue(), '', 'the slash is not typed');
}));

test('"f" closes the key card and enters focus mode', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('?');
  await page.keyboard.press('f');
  assert.ok(await card(page).isHidden());
  assert.ok(await focusMode(page));
}));

test('the key card shows the right modifier for this platform', () => chrome.run({}, async ({ page }) => {
  const mod = await page.locator('kbd[data-mod]').textContent();
  const mac = await page.evaluate(() => /mac/i.test(navigator.userAgentData?.platform ?? navigator.platform));
  assert.equal(mod, mac ? '⌘' : 'Ctrl');
}));

test('"f" enters focus mode: only the add field and the first open task remain, with a hint', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('f');
  assert.ok(await focusMode(page));
  assert.ok(await field(page).isVisible());
  assert.deepEqual(await page.locator('.todo').evaluateAll((lis) => lis.filter((li) => li.offsetParent !== null).map((li) => li.dataset.id)), ['b']);
  for (const hidden of ['.clock', '.greeting', '.quote', '.todos__head', '.todos__footer']) assert.ok(await page.locator(hidden).first().isHidden(), hidden);
  assert.equal(await page.locator('.todos__leave').textContent(), 'f or Esc to leave');
  assert.equal(await page.locator('.focus__live').textContent(), 'Focus mode on. Press f or Escape to leave.');
}));

test('the clock, greeting and quote are inert and hidden from assistive tech in focus mode, and come back', () => chrome.run({ todos: set }, async ({ page }) => {
  const state = () => page.locator('[data-focus-fade]').evaluateAll((els) => els.map((el) => [el.inert, el.getAttribute('aria-hidden')]));
  await page.keyboard.press('f');
  assert.deepEqual(await state(), [[true, 'true'], [true, 'true'], [true, 'true']]);
  await page.keyboard.press('f');
  assert.deepEqual(await state(), [[false, null], [false, null], [false, null]]);
}));

test('"f" again leaves focus mode and announces it; the rows come back', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  assert.ok(!(await focusMode(page)));
  assert.equal(await page.locator('.todo:visible').count(), 3);
  assert.equal(await page.locator('.todos__leave').count(), 0);
  assert.equal(await page.locator('.focus__live').textContent(), 'Focus mode off.');
}));

test('Escape leaves focus mode', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('f');
  await page.keyboard.press('Escape');
  assert.ok(!(await focusMode(page)));
}));

test('the "f or Esc to leave" hint fades away after a few seconds', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('f');
  assert.equal(await page.locator('.todos__leave').count(), 1);
  await eventually(async () => assert.equal(await page.locator('.todos__leave').count(), 0), 6000);
  assert.ok(await focusMode(page), 'focus mode itself stays');
}));

test('"f" is ignored while typing and with modifiers', () => chrome.run({ todos: set }, async ({ page }) => {
  await field(page).focus();
  await page.keyboard.type('f');
  assert.equal(await field(page).inputValue(), 'f');
  assert.ok(!(await focusMode(page)));
  await field(page).blur();
  await page.keyboard.press('Control+f');
  await page.keyboard.press('Alt+f');
  assert.ok(!(await focusMode(page)));
}));

test('Escape in the empty add field leaves the field without ending focus mode', () => chrome.run({ todos: set }, async ({ page }) => {
  await page.keyboard.press('f');
  await page.keyboard.press('/');
  assert.ok(await focusedIs(field(page)));
  await page.keyboard.press('Escape');
  assert.ok(!(await focusedIs(field(page))));
  assert.ok(await focusMode(page));
  await page.keyboard.press('Escape');
  assert.ok(!(await focusMode(page)));
}));

test('focus mode eases the panel height with the motion on, and not under reduced motion', async () => {
  for (const reduced of [false, true]) {
    await chrome.run({ todos: set, reduced }, async ({ page }) => {
      await page.evaluate(() => { const o = Element.prototype.animate; window.__animations = 0; Element.prototype.animate = function (...a) { window.__animations++; return o.apply(this, a); }; });
      await page.keyboard.press('f');
      await page.keyboard.press('f');
      assert.equal(await page.evaluate(() => window.__animations) > 0, !reduced, `reduced=${reduced}`);
    });
  }
});

// The Escape order. In a real page the key card and focus mode never coexist ("f" closes the card, "?" is off in focus mode),
// so the order is checked in the two stacks a person can actually build.
const dragStarted = (page, id) => drag(page, id, (g) => g.y + 30, { release: false });

test('Escape order with the key card open: the card closes first, then the edit is cancelled and the drag with it', () => chrome.run({ todos: [T('a'), T('b')] }, async ({ page }) => {
  await page.keyboard.press('?');
  await edit(page, 'a').focus();
  await page.keyboard.press('e');
  await dragStarted(page, 'b');
  assert.deepEqual([await card(page).isVisible(), await editing(page), await dragging(page)], [true, true, true]);
  await page.keyboard.press('Escape');
  assert.deepEqual([await card(page).isVisible(), await editing(page), await dragging(page)], [false, true, true], 'the card goes first');
  await page.keyboard.press('Escape');
  assert.deepEqual([await editing(page), await dragging(page)], [false, false], 'then the edit, and the repaint ends the drag');
  await page.mouse.up();
  assert.deepEqual(await rows(page), ['a', 'b'], 'nothing dropped');
}));

test('Escape order in focus mode: edit first, then a drag, and focus mode ends last', () => chrome.run({ todos: [T('a'), T('b')] }, async ({ page }) => {
  await page.keyboard.press('f');
  await check(page, 'a').focus();
  await page.keyboard.press('e');
  assert.ok(await editing(page));
  await page.keyboard.press('Escape');
  assert.deepEqual([await focusMode(page), await editing(page)], [true, false], 'the edit goes first; focus mode stays');
  await check(page, 'a').focus();
  await drag(page, 'a', (g) => g.y + 4, { release: false });
  assert.ok(await dragging(page));
  await page.keyboard.press('Escape');
  assert.deepEqual([await focusMode(page), await dragging(page)], [true, false], 'then the drag; focus mode stays');
  await page.mouse.up();
  await page.keyboard.press('Escape');
  assert.ok(!(await focusMode(page)), 'and last, focus mode ends');
}));
