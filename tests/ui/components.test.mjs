// Pure formatting and the shortcut list in the page markup. Behaviour in the browser lives in tests/e2e.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KEYS } from '../../src/config.js'
import { isPeriodFirst, isoWeek, formatDateLine, formatClock } from '../../src/ui/clock.js'
import { greetingFor } from '../../src/ui/greeting.js'

test('greetingFor boundaries', () => {
  const exp = { 4: 'night', 5: 'morning', 11: 'morning', 12: 'afternoon', 16: 'afternoon', 17: 'evening', 20: 'evening', 21: 'evening', 22: 'evening', 23: 'evening', 0: 'night' }
  for (const [h, w] of Object.entries(exp)) assert.equal(greetingFor(Number(h)), `Good ${w}`, `hour ${h}`)
})

test('formatClock', () => {
  assert.deepEqual(formatClock(new Date(2024, 0, 1, 0, 0), 'en-US'), { time: '12:00', period: 'am' })
  assert.deepEqual(formatClock(new Date(2024, 0, 1, 9, 5), 'en-US'), { time: '9:05', period: 'am' })
})

test('clock puts the day period where the locale does', () => {
  const d = new Date(2026, 10, 19, 15, 5)
  assert.equal(isPeriodFirst(d, 'en-US'), false)
  assert.equal(isPeriodFirst(d, 'zh-TW'), true)
  assert.equal(isPeriodFirst(d, 'ko-KR'), true)
})

test('isoWeek follows ISO-8601', () => {
  assert.equal(isoWeek(new Date(2026, 0, 1)), 1)
  assert.equal(isoWeek(new Date(2026, 11, 31)), 53)
  assert.equal(isoWeek(new Date(2027, 0, 1)), 53)
  assert.equal(isoWeek(new Date(2025, 11, 29)), 1)
})

test('formatDateLine is the locale date plus the ISO week', () => {
  assert.equal(formatDateLine(new Date(2026, 10, 19), 'en-GB'), 'Thu 19 Nov · Week 47')
  assert.equal(formatDateLine(new Date(2026, 10, 20), 'en-US'), 'Fri Nov 20 · Week 47')
  for (const l of ['en-IN', 'de-DE', 'fr-FR', 'ja-JP', 'ar-EG']) assert.doesNotMatch(formatDateLine(new Date(2026, 10, 20), l), /\s[,.;،]|[,،]/, l)
})

test('the key list names every shortcut, grouped by where it works', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const keys = html.slice(html.indexOf('class="quote__keys"'), html.indexOf('class="quote__hint"'))
  for (const k of ['<kbd>/</kbd>', '<kbd>f</kbd>', '<kbd>?</kbd>', '<kbd>Esc</kbd>', '<kbd>e</kbd>', '<kbd>Delete</kbd>', '<kbd>Z</kbd>', 'Move a task', 'Move between tasks', 'Undo']) assert.ok(keys.includes(k), k)
  assert.match(keys, /Anywhere/); assert.match(keys, /On a task/)
})

test('every shortcut in KEYS appears in the key list and the keyshortcuts attributes', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const list = html.slice(html.indexOf('class="quote__keys"'), html.indexOf('class="quote__hint"'))
  const shown = [...list.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map((m) => m[1].toLowerCase())
  for (const [name, value] of Object.entries(KEYS)) assert.ok([].concat(value).some((k) => shown.includes(k.toLowerCase())), `KEYS.${name} is missing from the key list`)
  assert.match(html, new RegExp(`id="todo-input"[^>]*aria-keyshortcuts="${KEYS.add}"`))
  assert.match(html, new RegExp(`<main[^>]*aria-keyshortcuts="${KEYS.focus}"`))
  assert.match(html, new RegExp(`class="quote__hint" aria-keyshortcuts="\\${KEYS.help}"`))
  assert.match(html, new RegExp(`Press \\${KEYS.add} anywhere on the page`))
})
