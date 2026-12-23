import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KOI } from '../../src/config.js'
import { startPond } from '../../src/pond/pond.js'
import { RecordedPath, T, lcg, recorder, calls } from './helpers.mjs'

const real = globalThis.setTimeout
Math.random = lcg(7)
const W = 1440, H = 900
const BIG = KOI.big.length
const todos = (...a) => a.map(([id, done]) => T(id, id, !!done))
const day = (...a) => ({ name: 'x', todos: todos(...a), buds: 0 })

async function setup({ reduce = false, arrive = false } = {}) {
  calls.length = 0 // the shared recorder would otherwise keep every call of every test
  const raf = new Map(), adds = []
  let id = 0, typingReads = 0, panelReads = 0, frames = 0, lotus = 0, glyphs = 0, eyes = [], ripples = 0, now = 0, padBlits = 0, rings = 0, moves = []
  const made = []
  const observers = []
  // One clearRect on the koi canvas per rendered frame: the counters restart there.
  const seen = (tag, name, a) => {
    if (name === 'clearRect' && tag === 'koi') { eyes = []; ripples = 0; lotus = 0; glyphs = 0; padBlits = 0; rings = 0; moves = []; frames++ }
    else if (name === 'translate' && tag === 'koi') moves.push([Math.round(a[0]), Math.round(a[1])])
    else if (name === 'fillText' && tag === 'koi') glyphs++
    else if (name === 'drawImage' && tag === 'koi' && made.indexOf(a[0]) >= 3) padBlits++ // the first three canvases are the pond's own layers; the rest are pad sprites
    else if (name === 'bezierCurveTo' && tag === 'koi') lotus++ // only the lotus draws bezier petals
    else if (name === 'arc') { if (tag === 'mask') ripples++; if (tag === 'koi') rings++ } // on the koi canvas only pad rings and the lily's centre draw arcs
  }
  const canvas = (tag, w = 0, h = 0) => { const el = { clientWidth: w, clientHeight: h, width: 0, height: 0 }; el.getContext = () => recorder(tag, el, seen); made.push(el); return el }
  const quote = { x: 64, y: 700, w: 600, h: 136 }
  const panels = { glass: [{ x: 996, y: 64, w: 380, h: 430 }, quote], hero: [{ x: 64, y: 120, w: 520, h: 220 }, { x: 64, y: 340, w: 520, h: 60 }], quote }
  let typing = false, onPanelsResize = null
  const page = {
    feedable: () => true,
    panels: () => (panelReads++, panels),
    typingRect: () => (typingReads++, typing ? { x: 400, y: 150, w: 640, h: 600 } : null),
    watchPanels: (cb) => { onPanelsResize = cb },
  }
  const track = (type, fn) => adds.push([type, fn])
  Object.assign(globalThis, {
    window: { devicePixelRatio: 1, addEventListener: track },
    document: {
      createElement: () => canvas('mask'), fonts: { load: () => Promise.resolve() }, visibilityState: 'visible',
      addEventListener: track,
      documentElement: { addEventListener: track },
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: reduce }),
    requestAnimationFrame: (cb) => (raf.set(++id, cb), id),
    cancelAnimationFrame: (i) => raf.delete(i),
    setTimeout: () => ++id,
    clearTimeout: () => {},
    Path2D: class extends RecordedPath { arc(x, y, r) { super.arc(x, y, r); eyes.push({ x, y, r }) } }, // fish are the only Path2D arcs: two eyes each
    ResizeObserver: class { constructor(cb) { this.cb = cb; observers.push(this) } observe() { this.cb() } disconnect() {} },
  })
  performance.now = () => now
  const h = startPond({ codeCanvas: canvas('code', W, H), koiCanvas: canvas('koi', W, H), page, arrive })
  await new Promise((r) => real(r, 0))
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { now += 34; const cbs = [...raf.values()]; raf.clear(); cbs.forEach((cb) => cb(now)) } }
  tick() // the observer's layout frame creates the pond
  return {
    made, h, raf, adds, tick, panels, setTyping: (v) => { typing = v }, watching: () => !!onPanelsResize,
    fish: () => eyes.filter((_, i) => i % 2 === 0), // the first eye of each fish
    ripples: () => ripples, typingReads: () => typingReads, panelReads: () => panelReads, frames: () => frames, lotus: () => lotus, glyphs: () => glyphs, padBlits: () => padBlits, rings: () => rings, moves: () => moves.join(';'),
    idle: () => { now += 100_000; tick(1) }, // longer than the loop's idle pause
    resize: () => { observers[0].cb(); tick(2) }, panelsChanged: () => onPanelsResize(), glassResize: () => { onPanelsResize(); tick(2) },
  }
}

test('reduced motion: one small fish per open todo inside the pond, nothing leaving, no ripples, no loop', async () => {
  const t = await setup({ reduce: true })
  t.h.setDay(day(['a'], ['b'], ['c']))
  assert.equal(t.fish().length, BIG + 3)
  t.h.setDay(day(['a', true], ['c'], ['d'])) // a ticked, b deleted, d added
  const fish = t.fish()
  assert.equal(fish.length, BIG + 2)
  assert.ok(fish.every((e) => e.x > 0 && e.x < W && e.y > 0 && e.y < H))
  assert.equal(t.ripples(), 0)
  assert.equal(t.raf.size, 0)
  assert.equal(t.adds.length, 0)
})

test('focus calm: a checkbox does not set it, the text input does, and a removed input still releases it', async () => {
  const t = await setup()
  t.h.setDay(day(['a']))
  t.tick(2)
  const calmHeld = () => { const n = t.typingReads(); t.tick(1); return t.typingReads() > n } // the todo panel is polled every frame, only while calm is held
  const focus = (type) => { t.setTyping(type === 'text'); t.adds.find(([e]) => e === 'focusin')[1]() }
  focus('checkbox')
  assert.equal(calmHeld(), false)
  focus('text')
  assert.equal(calmHeld(), true)
  t.tick(30)
  assert.equal(calmHeld(), true, 'still held while typing')
  t.setTyping(false) // input removed: no focusout event
  t.tick(10)
  assert.equal(calmHeld(), true, 'held for a moment after typing stops')
  t.tick(45)
  assert.equal(calmHeld(), false)
})

test('arrival: only after the first setDay, only when asked for, never under reduced motion', async () => {
  const arrives = async (opts, sync = true) => {
    const t = await setup(opts)
    if (sync) t.h.setDay(day(['a']))
    t.tick(1)
    const koi = t.fish()
    return koi.length > 0 && koi.every((e) => e.x < 0 || e.x > W || e.y < 0 || e.y > H)
  }
  assert.ok(!(await arrives({ arrive: true }, false)), 'not at pond creation')
  assert.ok(await arrives({ arrive: true }), 'koi swim in on the first day sync')
  assert.ok(!(await arrives({ arrive: false })), 'not when the day has had its arrival')
  assert.ok(!(await arrives({ arrive: true, reduce: true })), 'never under reduced motion')
})

test('reduced motion with panels draws the still frame with pads (cached sprite blits, no rock ring) and no lotus while a todo is open; ticking everything off redraws it with the lotus', async () => {
  const t = await setup({ reduce: true })
  t.h.setDay(day(['a'], ['b']))
  t.tick(2)
  assert.ok(t.frames() > 0 && t.panelReads() > 0)
  assert.equal(t.lotus(), 0)
  assert.equal(t.glyphs(), 0)
  assert.ok(t.padBlits() >= 3, `${t.padBlits()} pad sprite blits`)
  assert.equal(t.rings(), 0, 'a still frame never draws a rock ring')
  const before = t.frames()
  t.h.setDay(day(['a', true], ['b', true]))
  assert.ok(t.frames() > before, 'still frame redrawn')
  assert.ok(t.lotus() > 0, 'lotus drawn in the redrawn frame')
  assert.ok(t.glyphs() > 0, 'lettering glyphs drawn over the lily')
  assert.equal(t.raf.size, 0)
})

test('panel rects are read on layout changes only, and a panel resize re-reads them', async () => {
  const t = await setup()
  t.h.setDay(day(['a']))
  t.tick(2)
  const n = t.panelReads()
  assert.ok(n > 0)
  t.tick(60)
  assert.equal(t.panelReads(), n, 'not re-read while it just runs')
  t.glassResize()
  assert.ok(t.panelReads() > n, 're-read when a panel resizes')
})

test('growing the greeting re-places the pads: an idle pond wakes to draw them, a still one redraws', async () => {
  for (const reduce of [false, true]) {
    const t = await setup({ reduce })
    t.h.setDay(day(['a']))
    t.tick(2)
    assert.ok(t.watching())
    if (!reduce) {
      t.idle()
      assert.equal(t.raf.size, 0, 'idle: no frame requested')
    }
    const frames = t.frames(), moves = t.moves()
    assert.ok(moves)
    t.panels.hero[1] = { x: 600, y: 0, w: 840, h: 640 } // the name form opens wide over the pads
    t.panelsChanged()
    t.tick(1) // the layout frame places the pads
    if (!reduce) assert.ok(t.raf.size > 0, 'a frame is requested')
    t.tick(1)
    assert.ok(t.frames() > frames, 'and drawn')
    assert.notEqual(t.moves(), moves, 'with the pads moved off the grown greeting')
  }
})

test('a hidden tab releases the three offscreen canvases and the frame request; visible rebuilds them and resumes', async () => {
  const t = await setup()
  t.h.setDay(day(['a']))
  t.tick(2)
  const layers = t.made.filter((c) => c.getContext && c.clientWidth === 0).slice(0, 3) // the mask, coral and scratch layers
  assert.equal(layers.length, 3)
  assert.ok(layers.every((c) => c.width === W && c.height === H))
  const change = () => t.adds.find(([e]) => e === 'visibilitychange')[1]()
  document.visibilityState = 'hidden'
  change()
  assert.ok(layers.every((c) => c.width === 0 && c.height === 0), 'released')
  assert.equal(t.raf.size, 0, 'frame request cancelled')
  t.resize() // a layout change while hidden must not rebuild them
  assert.ok(layers.every((c) => c.width === 0))
  document.visibilityState = 'visible'
  change()
  assert.ok(layers.every((c) => c.width === W && c.height === H), 'rebuilt')
  assert.ok(t.raf.size > 0, 'looping again')
})
