// The greeting, the field limits and reduced motion in real Chrome.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../helpers.mjs';
import { launch, stored, eventually, focusedIs, editBox, field, edit } from './page.mjs';
import { LIMITS } from '../../src/config.js';

const chrome = await launch();
after(() => chrome.close());

const hello = (page) => page.locator('.greeting__text');
const nameBtn = (page) => page.getByRole('button', { name: /change name/ });
const nameField = (page) => page.getByLabel('Your name');

test('the greeting follows the hour and names the person', async () => {
  await chrome.run({ name: 'Ada' }, async ({ page }) => assert.match(await hello(page).textContent(), /^Good morning, Ada/));
  await chrome.run({ name: 'Ada', now: new Date(2026, 10, 20, 19) }, async ({ page }) => assert.match(await hello(page).textContent(), /^Good evening, Ada/));
});

test('clicking the name edits it; Enter saves it, and it survives a reload', () => chrome.run({ name: 'Ada' }, async ({ page }) => {
  await nameBtn(page).click();
  assert.equal(await nameField(page).inputValue(), 'Ada');
  await nameField(page).fill('Grace');
  await page.keyboard.press('Enter');
  assert.match(await hello(page).textContent(), /Grace/);
  await page.reload();
  await nameBtn(page).waitFor();
  assert.match(await hello(page).textContent(), /Grace/);
}));

test('Escape drops a name edit and returns focus to the name', () => chrome.run({ name: 'Ada' }, async ({ page }) => {
  await nameBtn(page).click();
  await nameField(page).fill('Nobody');
  await page.keyboard.press('Escape');
  assert.match(await hello(page).textContent(), /Ada/);
  assert.ok(await focusedIs(nameBtn(page)));
}));

test('submitting an empty name clears it and asks again', () => chrome.run({ name: 'Ada' }, async ({ page }) => {
  await nameBtn(page).click();
  await nameField(page).fill('   ');
  await page.keyboard.press('Enter');
  assert.match(await hello(page).textContent(), /Hello, what's your name\?/);
  assert.ok(await nameField(page).isVisible());
  await eventually(async () => assert.equal(JSON.parse(await stored(page, 'extName')), ''));
}));

test('with no name yet, leaving the field saves what was typed and ignores an empty one', () => chrome.run({ name: '' }, async ({ page }) => {
  await nameField(page).focus();
  await nameField(page).blur();
  assert.ok(await nameField(page).isVisible(), 'empty is ignored');
  await nameField(page).fill('Ada');
  await nameField(page).blur();
  assert.match(await hello(page).textContent(), /Good morning, Ada/);
}));

test('the text fields stop at the sizes in config', () => chrome.run({ todos: [T('a')], name: 'Ada' }, async ({ page }) => {
  const typedLength = async (loc, limit) => { await loc.focus(); await page.keyboard.type('x'.repeat(limit + 10)); return (await loc.inputValue()).length; };
  assert.equal(await typedLength(field(page), LIMITS.taskChars), LIMITS.taskChars);
  await edit(page, 'a').click();
  assert.equal(await typedLength(editBox(page), LIMITS.taskChars), LIMITS.taskChars);
  await page.keyboard.press('Escape');
  await nameBtn(page).click();
  assert.equal(await typedLength(nameField(page), LIMITS.nameChars), LIMITS.nameChars);
}));

const durations = (page) => page.evaluate(() => ['.quote__text', '.clock', '.todos', '.quote__hint'].map((s) => getComputedStyle(document.querySelector(s)).transitionDuration));

test('under reduced motion every transition computes to 0s', () => chrome.run({ reduced: true }, async ({ page }) => {
  for (const d of await durations(page)) assert.match(d, /^(0s)(, 0s)*$/);
  assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
}));

test('with motion on, transitions take time (so the reduced-motion check proves something)', () => chrome.run({ reduced: false }, async ({ page }) => {
  for (const d of await durations(page)) assert.match(d, /0\.16s/);
}));

// The koi canvas as a cheap fingerprint: how many pixels are painted, and a hash of them.
const koi = (page) => page.evaluate(() => {
  const c = document.querySelector('.pond__koi');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let painted = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { painted++; hash = (hash * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13 + d[i + 3]) >>> 0; }
  return `${painted}:${hash}`;
});
const painted = (page) => eventually(async () => assert.notEqual((await koi(page)).split(':')[0], '0'));

test('the pond paints the koi canvas', () => chrome.run({ todos: [T('a')] }, async ({ page }) => {
  await painted(page);
}));

test('under reduced motion the pond holds still', () => chrome.run({ reduced: true }, async ({ page }) => {
  await painted(page);
  await page.waitForTimeout(300);
  const before = await koi(page);
  await page.waitForTimeout(300);
  assert.equal(await koi(page), before);
}));

test('with motion on the pond moves', () => chrome.run({ reduced: false }, async ({ page }) => {
  await painted(page);
  const before = await koi(page);
  await eventually(async () => assert.notEqual(await koi(page), before));
}));

test('the live regions keep aria-live and the text fields keep dir="auto"', () => chrome.run({ todos: [T('a')] }, async ({ page }) => {
  for (const sel of ['.todos__announce', '.focus__live', '.quote__live']) assert.equal(await page.locator(sel).getAttribute('aria-live'), 'polite', sel);
  for (const loc of [field(page), page.locator('.greeting__name-text'), page.locator('.todo__text').first(), page.locator('.todo__edit')]) assert.equal(await loc.getAttribute('dir'), 'auto');
}));
