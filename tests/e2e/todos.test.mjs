// The todo panel in real Chrome: what a person sees and does.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../helpers.mjs';
import { launch, rows, stored, store, eventually, NOW, focusedIs, field, editBox, undoBtn, row, edit, del, check, center as box, drag } from './page.mjs';
import { dayNumber } from '../../src/state/model.js';

const chrome = await launch();
after(() => chrome.close());

const count = (page) => page.locator('.todos__open');
const abc = [T('a'), T('b'), T('c')];

test('"/" jumps to the add field and Enter adds the task', () => chrome.run({ todos: [] }, async ({ page }) => {
  await page.keyboard.press('/');
  assert.ok(await focusedIs(field(page)));
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Enter');
  assert.deepEqual(await rows(page), ['Buy milk']);
  assert.equal(await field(page).inputValue(), '');
  assert.equal(await count(page).textContent(), '1 open');
}));

test('the key badge says "/" at rest and "Enter" once there is text', () => chrome.run({ todos: [] }, async ({ page }) => {
  const badge = page.locator('.todos__key');
  assert.equal(await badge.textContent(), '/');
  await field(page).fill('x');
  assert.equal(await badge.textContent(), 'Enter');
  await field(page).fill('');
  assert.equal(await badge.textContent(), '/');
}));

test('"/" types a slash when already typing in a field', () => chrome.run({ todos: [] }, async ({ page }) => {
  await field(page).focus();
  await page.keyboard.type('a/b');
  assert.equal(await field(page).inputValue(), 'a/b');
}));

test('ticking a task marks it done and shows Clear done', () => chrome.run({ todos: [T('a'), T('b')] }, async ({ page }) => {
  assert.ok(await page.locator('.todos__clear').isHidden());
  await check(page, 'a').check();
  assert.ok(await check(page, 'a').isChecked());
  assert.equal(await count(page).textContent(), '1 open');
  assert.ok(await page.locator('.todos__clear').isVisible());
  await check(page, 'b').check();
  assert.equal(await count(page).textContent(), 'All done');
}));

test('ticking a task under Active moves focus to the next row', () => chrome.run({ todos: abc, filter: 'active' }, async ({ page }) => {
  await check(page, 'a').focus();
  await page.keyboard.press('Space');
  assert.deepEqual(await rows(page), ['b', 'c']);
  assert.ok(await focusedIs(check(page, 'b')));
}));

test('adding a task under Done switches to All so it does not vanish', () => chrome.run({ todos: [T('a', 'a', true)], filter: 'done' }, async ({ page }) => {
  await field(page).fill('new one');
  await page.keyboard.press('Enter');
  assert.deepEqual(await rows(page), ['a', 'new one']);
  assert.equal(await page.locator('[data-filter="all"]').getAttribute('aria-pressed'), 'true');
}));

test('Enter saves an inline edit', () => chrome.run({ todos: [T('a'), T('b')] }, async ({ page }) => {
  await edit(page, 'a').click();
  const input = editBox(page);
  assert.ok(await focusedIs(input));
  assert.equal(await input.inputValue(), 'a');
  await input.fill('renamed');
  await page.keyboard.press('Enter');
  assert.deepEqual(await rows(page), ['renamed', 'b']);
  assert.equal(await editBox(page).count(), 0);
  assert.ok(await focusedIs(edit(page, 'a')), 'focus returns to the row');
}));

test('Escape cancels an inline edit', () => chrome.run({ todos: [T('a')] }, async ({ page }) => {
  await edit(page, 'a').click();
  await editBox(page).fill('nope');
  await page.keyboard.press('Escape');
  assert.deepEqual(await rows(page), ['a']);
  assert.ok(await page.locator('.todo__edit').isHidden());
}));

test('Tabbing out of an edit saves it and lands on the next control', () => chrome.run({ todos: [T('a'), T('b')] }, async ({ page }) => {
  await edit(page, 'a').click();
  await editBox(page).fill('renamed');
  await page.keyboard.press('Tab');
  await eventually(async () => assert.deepEqual(await rows(page), ['renamed', 'b']));
  assert.ok(await focusedIs(check(page, 'b')), 'focus is on the next control, not lost');
}));

// An open edit on b with "X" typed over it, then a control on row c activated before the blur timer runs.
for (const how of ['tap', 'click']) {
  for (const [name, target, expected] of [
    ['Edit', edit, ['a', 'X', 'c']],
    ['checkbox', check, ['a', 'X', 'c']],
    ['Delete', del, ['a', 'X']], // saving the edit is a change, so it also dismisses the Undo row
  ]) {
    test(`${how} on another row's ${name} during an edit saves the typed text`, () => chrome.run({ todos: abc, touch: how === 'tap' }, async ({ page }) => {
      await edit(page, 'b').click();
      await page.keyboard.type('X');
      await target(page, 'c')[how]();
      await eventually(async () => {
        assert.deepEqual(await rows(page), expected);
        assert.equal(await page.locator('.todo[data-id="b"] .todo__edit:not([hidden])').count(), 0, 'b is no longer open');
      });
      await eventually(async () => assert.match(await stored(page, 'toDoListExtension'), /"task":"X"/));
    }));
  }
}

// A press that is held a moment lets the blur timer run between mousedown and mouseup.
const pressUndo = async (page) => {
  const b = await box(undoBtn(page));
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
};

for (const how of ['held press', 'click']) {
  test(`Undo pressed (${how}) while another row is being edited restores the task`, () => chrome.run({ todos: abc }, async ({ page }) => {
    await del(page, 'a').click();
    await edit(page, 'b').click();
    if (how === 'click') await undoBtn(page).click(); else await pressUndo(page);
    await eventually(async () => {
      assert.deepEqual(await rows(page), ['a', 'b', 'c']);
      assert.equal(await page.locator('.todo__edit:not([hidden])').count(), 0);
    });
  }));
}

test('finishing an edit without changing the text keeps the pending undo', () => chrome.run({ todos: abc }, async ({ page }) => {
  await del(page, 'a').click();
  await edit(page, 'b').click();
  await page.keyboard.press('Enter');
  assert.deepEqual(await rows(page), ['undo', 'b', 'c']);
  await page.keyboard.press('ControlOrMeta+z');
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
}));

test('Enter while composing text (IME) does not save the edit', () => chrome.run({ todos: [T('a')] }, async ({ page }) => {
  await edit(page, 'a').click();
  const input = editBox(page);
  await input.fill('half-typed');
  await input.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.ok(await input.isVisible(), 'still editing');
  assert.deepEqual(await rows(page), ['a']);
}));

test('deleting a task leaves an Undo row in its place; Undo puts it back', () => chrome.run({ todos: abc }, async ({ page }) => {
  await del(page, 'b').click();
  assert.deepEqual(await rows(page), ['a', 'undo', 'c']);
  assert.match(await page.locator('.todo-undo').textContent(), /Deleted\s*b\s*Undo/);
  assert.equal(await count(page).textContent(), '2 open');
  await undoBtn(page).click();
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
  assert.equal(await count(page).textContent(), '3 open');
  assert.ok(await focusedIs(field(page)), 'focus moves to the add field');
}));

test('Cmd/Ctrl+Z restores the deleted task', () => chrome.run({ todos: abc }, async ({ page }) => {
  await del(page, 'b').click();
  await page.keyboard.press('ControlOrMeta+z');
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
}));

test('Cmd/Ctrl+Z does not undo while typing in the add field', () => chrome.run({ todos: abc }, async ({ page }) => {
  await del(page, 'b').click();
  await field(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  assert.deepEqual(await rows(page), ['a', 'undo', 'c']);
}));

test('a held Delete key removes one task only', () => chrome.run({ todos: abc }, async ({ page }) => {
  await del(page, 'a').focus();
  await page.keyboard.down('Delete');
  await page.keyboard.down('Delete'); // auto-repeat
  await page.keyboard.down('Delete');
  await page.keyboard.up('Delete');
  assert.deepEqual(await rows(page), ['undo', 'b', 'c']);
}));

test('Undo after two deletes brings both back in place', () => chrome.run({ todos: [...abc, T('d')] }, async ({ page }) => {
  await del(page, 'b').click();
  await del(page, 'd').click();
  assert.match(await page.locator('.todo-undo').textContent(), /Removed 2\./);
  await undoBtn(page).click();
  assert.deepEqual(await rows(page), ['a', 'b', 'c', 'd']);
}));

test('the Undo row goes away after its time, and focus on it moves to the add field', () => chrome.run({ todos: [T('a', 'a', true), T('b')] }, async ({ page }) => {
  await del(page, 'b').click();
  await undoBtn(page).focus();
  await eventually(async () => assert.deepEqual(await rows(page), ['a']), 8000);
  assert.ok(await focusedIs(field(page)));
}));

test('Clear done leaves one "Cleared N" row where the first one was; Undo restores them done', () => chrome.run({ todos: [T('a', 'a', true), T('b'), T('c', 'c', true)] }, async ({ page }) => {
  await page.getByRole('button', { name: 'Clear done' }).click();
  assert.deepEqual(await rows(page), ['undo', 'b']);
  assert.match(await page.locator('.todo-undo').textContent(), /Cleared 2\./);
  assert.ok(await page.locator('.todos__clear').isHidden());
  assert.ok(await focusedIs(field(page)), 'focus leaves the vanished button');
  await undoBtn(page).click();
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
  assert.deepEqual([await check(page, 'a').isChecked(), await check(page, 'b').isChecked(), await check(page, 'c').isChecked()], [true, false, true]);
}));

test('dragging a grip to the bottom reorders the rows', () => chrome.run({ todos: abc }, async ({ page }) => {
  const c = await box(row(page, 'c'));
  await drag(page, 'a', c.bottom - 2, { release: false });
  assert.ok(await row(page, 'a').evaluate((el) => el.classList.contains('todo--dragging')), 'the row is lifted meanwhile');
  await page.mouse.up();
  assert.deepEqual(await rows(page), ['b', 'c', 'a']);
  assert.equal(await page.locator('.todos__list').evaluate((el) => el.classList.contains('todos__list--sorting')), false);
}));

test('dragging into the middle drops before the row under the pointer', () => chrome.run({ todos: abc }, async ({ page }) => {
  const b = await box(row(page, 'b'));
  await drag(page, 'c', b.y - 6);
  assert.deepEqual(await rows(page), ['a', 'c', 'b']);
}));

test('Escape in the middle of a drag drops nothing', () => chrome.run({ todos: abc }, async ({ page }) => {
  const c = await box(row(page, 'c'));
  await drag(page, 'a', c.bottom - 2, { release: false });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.todo--dragging').count(), 0);
  await page.mouse.up();
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
  await eventually(async () => assert.equal(await page.locator('.todos__list').evaluate((el) => el.classList.contains('todos__list--sorting')), false));
}));

test('Escape in the empty add field cancels a live drag', () => chrome.run({ todos: abc }, async ({ page }) => {
  await page.keyboard.press('/');
  const c = await box(row(page, 'c'));
  await drag(page, 'a', c.bottom - 2, { release: false });
  assert.ok(await focusedIs(field(page)), 'the drag leaves focus in the add field');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.todo--dragging').count(), 0);
  await page.mouse.up();
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
}));

test('a change arriving from another tab mid-drag ends the drag and leaves no sorting state', () => chrome.run({ todos: abc }, async ({ page, context }) => {
  const c = await box(row(page, 'c'));
  await drag(page, 'a', c.bottom - 2, { release: false });
  const other = await context.newPage();
  await other.goto(page.url());
  await store(other, 'toDoListExtension', [...abc, T('d')]);
  await page.bringToFront();
  await eventually(async () => assert.deepEqual(await rows(page), ['a', 'b', 'c', 'd']));
  await page.mouse.up();
  assert.deepEqual(await rows(page), ['a', 'b', 'c', 'd'], 'nothing dropped');
  await eventually(async () => assert.equal(await page.locator('.todos__list').evaluate((el) => el.classList.contains('todos__list--sorting')), false));
}));

test('the drag grip shows on pointer hover and not on keyboard focus', () => chrome.run({ todos: abc }, async ({ page }) => {
  const opacity = () => row(page, 'a').locator('.todo__grip').evaluate((el) => getComputedStyle(el).opacity);
  await check(page, 'a').focus();
  assert.equal(await opacity(), '0');
  await row(page, 'a').hover();
  assert.equal(await opacity(), '1');
}));

test('Alt+Down and Alt+Up move the row and keep focus on it, announcing to a hidden live region', () => chrome.run({ todos: abc }, async ({ page }) => {
  await check(page, 'a').focus();
  await page.keyboard.press('Alt+ArrowDown');
  assert.deepEqual(await rows(page), ['b', 'a', 'c']);
  assert.ok(await focusedIs(check(page, 'a')));
  assert.equal(await page.locator('.todos__announce').textContent(), 'Moved down');
  assert.equal(await page.locator('.todos__status').textContent(), '');
  await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await rows(page), ['a', 'b', 'c']);
}));

test('plain arrows move focus between rows on the same control', () => chrome.run({ todos: abc }, async ({ page }) => {
  await check(page, 'a').focus();
  await page.keyboard.press('ArrowDown');
  assert.ok(await focusedIs(check(page, 'b')));
  await page.keyboard.press('ArrowUp');
  assert.ok(await focusedIs(check(page, 'a')));
}));

test('"e" edits the focused row and Delete removes it', () => chrome.run({ todos: abc }, async ({ page }) => {
  await check(page, 'b').focus();
  await page.keyboard.press('e');
  assert.ok(await editBox(page).isVisible());
  await page.keyboard.press('Escape');
  await del(page, 'b').focus();
  await page.keyboard.press('Delete');
  assert.deepEqual(await rows(page), ['a', 'undo', 'c']);
}));

test('the filter buttons show Active, Done and All', () => chrome.run({ todos: [T('a', 'a', true), T('b')] }, async ({ page }) => {
  const press = (f) => page.locator(`[data-filter="${f}"]`);
  await press('active').click();
  assert.deepEqual(await rows(page), ['b']);
  assert.equal(await press('active').getAttribute('aria-pressed'), 'true');
  await press('done').click();
  assert.deepEqual(await rows(page), ['a']);
  await press('all').click();
  assert.deepEqual(await rows(page), ['a', 'b']);
  assert.deepEqual([await press('all').getAttribute('aria-pressed'), await press('done').getAttribute('aria-pressed')], ['true', 'false']);
}));

test('the chosen filter survives a reload', () => chrome.run({ todos: [T('a', 'a', true), T('b')] }, async ({ page }) => {
  await page.locator('[data-filter="done"]').click();
  await page.reload();
  await page.locator('.todos__list > li').first().waitFor();
  assert.deepEqual(await rows(page), ['a']);
  assert.equal(await page.locator('[data-filter="done"]').getAttribute('aria-pressed'), 'true');
}));

test('an empty filter says so and "Show all" leaves it', () => chrome.run({ todos: [T('a')], filter: 'done' }, async ({ page }) => {
  assert.equal(await page.locator('.todos__empty .todos__count').textContent(), 'Nothing done yet');
  await page.getByRole('button', { name: 'Show all' }).click();
  assert.deepEqual(await rows(page), ['a']);
}));

test('tasks three or more days old show their age; newer and done ones do not', () => {
  const today = dayNumber(NOW);
  return chrome.run({ todos: [T('old', 'old', false, today - 5), T('new', 'new', false, today - 1), T('done', 'done', true, today - 9)] }, async ({ page }) => {
    const age = (id) => page.locator(`.todo[data-id="${id}"] .todo__age`);
    assert.equal(await age('old').textContent(), '5d');
    assert.equal(await age('new').count(), 0);
    assert.equal(await age('done').count(), 0);
  });
});

test('a full list refuses another task and says so', () => chrome.run({ todos: Array.from({ length: 150 }, (_, i) => T(`id${i}`, 'x'.repeat(30))) }, async ({ page }) => {
  await field(page).fill('one more');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.todos__list > li').count(), 150);
  assert.match(await page.locator('.todos__status').textContent(), /list is full for Chrome sync/);
  assert.equal(await field(page).inputValue(), 'one more', 'the text stays');
}));

test('a failed save shows the error line, and it stays through the next user action', () => chrome.run({ todos: [T('a')], failSaves: true }, async ({ page }) => {
  await field(page).fill('new');
  await page.keyboard.press('Enter');
  const err = page.locator('.todos__error');
  await err.waitFor({ state: 'visible' });
  assert.match(await err.textContent(), /Couldn't save|lost its connection/);
  await page.locator('[data-filter="active"]').click();
  assert.ok(await err.isVisible());
}));

test('added tasks survive a reload', () => chrome.run({ todos: [] }, async ({ page }) => {
  await field(page).fill('keep me');
  await page.keyboard.press('Enter');
  await page.reload();
  await page.locator('.todos__list > li').first().waitFor();
  assert.deepEqual(await rows(page), ['keep me']);
  assert.match(await stored(page, 'toDoListExtension'), /keep me/);
}));
