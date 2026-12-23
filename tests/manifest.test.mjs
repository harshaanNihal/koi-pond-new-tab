// Store-readiness checks on manifest.json and the icons.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const path = (p) => new URL(p, root)
const manifest = JSON.parse(readFileSync(path('manifest.json'), 'utf8'))

test('manifest basics', () => {
  assert.equal(manifest.manifest_version, 3)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  assert.ok(manifest.name.trim())
  assert.ok(manifest.description.trim())
  assert.ok(manifest.description.length <= 132, `description is ${manifest.description.length} chars, store limit is 132`)
  assert.equal(manifest.chrome_url_overrides.newtab, 'index.html')
})

test('only the storage permission, no hosts', () => {
  assert.deepEqual(manifest.permissions, ['storage'])
  assert.equal(manifest.host_permissions, undefined)
})

test('icons exist and are PNGs of their stated size', () => {
  assert.deepEqual(Object.keys(manifest.icons).sort(), ['128', '16', '32', '48'])
  for (const [size, file] of Object.entries(manifest.icons)) {
    const b = readFileSync(path(file))
    assert.equal(b.subarray(1, 4).toString(), 'PNG', `${file} is not a PNG`)
    assert.equal(b.readUInt32BE(16), Number(size), `${file} width`)
    assert.equal(b.readUInt32BE(20), Number(size), `${file} height`)
  }
})

test('index.html references app.js and CSS that exist; notices exist', () => {
  const html = readFileSync(path('index.html'), 'utf8')
  assert.match(html, /<script src="app\.js">/)
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1])
  assert.ok(css.length > 0)
  for (const f of [...css, 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md']) assert.ok(existsSync(path(f)), `${f} missing`)
})
