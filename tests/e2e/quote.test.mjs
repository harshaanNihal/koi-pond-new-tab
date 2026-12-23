// The quote card in real Chrome: the day's quote, Next, keep / let go.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, eventually, stored, store } from './page.mjs';

const chrome = await launch();
after(() => chrome.close());

const text = (page) => page.locator('.quote__text');
const next = (page) => page.getByRole('button', { name: 'Next quote' });
const keep = (page) => page.locator('.quote__keep');
const kept = { quote: 'Old wisdom, kept long ago.', author: 'Someone' };
const shown = async (page) => (await text(page).textContent()).trim();

test('every tab shows the same quote all day, and tomorrow shows another', async () => {
  const seen = [];
  for (const [y, m, d, h] of [[2026, 10, 20, 0], [2026, 10, 20, 9], [2026, 10, 20, 23], [2026, 10, 21, 9]]) {
    await chrome.run({ now: new Date(y, m, d, h, 30) }, async ({ page }) => seen.push(await shown(page)));
  }
  assert.equal(new Set(seen.slice(0, 3)).size, 1);
  assert.notEqual(seen[3], seen[0]);
});

test('Next shows another quote at once under reduced motion', () => chrome.run({}, async ({ page }) => {
  const first = await shown(page);
  await next(page).click();
  assert.notEqual(await shown(page), first);
  assert.equal(await page.locator('.quote--fading').count(), 0);
}));

test('Next crossfades to another quote when motion is on', () => chrome.run({ reduced: false }, async ({ page }) => {
  const first = await shown(page);
  await next(page).click();
  await eventually(async () => assert.notEqual(await shown(page), first));
  await eventually(async () => assert.equal(await page.locator('.quote--fading').count(), 0));
}));

test('keeping a quote pins it: Next hides, the pin is pressed, and it survives a reload', () => chrome.run({}, async ({ page }) => {
  await next(page).click(); // what is shown is what gets kept
  const quote = await shown(page);
  await keep(page).click();
  assert.equal(await keep(page).getAttribute('aria-pressed'), 'true');
  assert.equal(await keep(page).getAttribute('aria-label'), 'Let this quote go');
  assert.ok(await next(page).isHidden());
  assert.equal(await page.locator('.quote__live').textContent(), 'Quote kept.');
  await page.reload();
  await keep(page).waitFor();
  assert.equal(await shown(page), quote);
  assert.equal(await keep(page).getAttribute('aria-pressed'), 'true');
  assert.ok(await next(page).isHidden());
  assert.equal(JSON.parse(await stored(page, 'keptQuote')).quote, quote);
}));

test('a kept quote shows on a later day; letting go returns to that day\'s quote', async () => {
  const day = new Date(2026, 10, 25, 9);
  let today;
  await chrome.run({ now: day }, async ({ page }) => { today = await shown(page); });
  await chrome.run({ now: day, kept }, async ({ page }) => {
    assert.equal(await shown(page), kept.quote);
    assert.ok(await next(page).isHidden());
    await keep(page).click();
    assert.equal(await shown(page), today);
    assert.equal(await keep(page).getAttribute('aria-pressed'), 'false');
    assert.equal(await keep(page).getAttribute('aria-label'), 'Keep this quote');
    assert.ok(await next(page).isVisible());
    assert.equal(await page.locator('.quote__live').textContent(), 'Quote let go.');
    await page.reload();
    await keep(page).waitFor();
    assert.equal(await shown(page), today, 'letting go survives a reload');
  });
});

test('keeping a quote in another tab updates this card, and so does letting it go', () => chrome.run({}, async ({ page, context }) => {
  const today = await shown(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await store(other, 'keptQuote', kept);
  await eventually(async () => assert.equal(await shown(page), kept.quote));
  assert.equal(await keep(page).getAttribute('aria-pressed'), 'true');
  await store(other, 'keptQuote');
  await eventually(async () => assert.equal(await shown(page), today));
  assert.ok(await next(page).isVisible());
}));
