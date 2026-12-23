import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { UI, TOKEN_FALLBACKS } from '../src/config.js'

const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8')
const token = (name) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim()

test('config timings match the CSS motion tokens', () => {
  assert.equal(`${UI.fadeMs}ms`, token('dur'))
  assert.equal(UI.ease, token('ease'))
})

test('the pond falls back to the same colours and ink as the CSS tokens', () => {
  const f = TOKEN_FALLBACKS
  assert.equal(f.accent, token('accent'))
  assert.equal(f.text, token('text'))
  assert.equal(f.leaf, token('pond-leaf'))
  assert.equal(f.lotus, token('lotus-pink'))
  assert.equal(f.ink, parseFloat(token('koi-ink')))
})
