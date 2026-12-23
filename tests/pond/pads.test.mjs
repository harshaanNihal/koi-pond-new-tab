import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDecor, setTodos, setBuds, bloomOpen, drawPads, stepDecor } from '../../src/pond/pads.js'
import { drawGlassShade } from '../../src/pond/render.js'
import { layoutDecor } from '../../src/pond/layout.js'
import { PADS, HERO_DIM, LOTUS } from '../../src/config.js'
import { T, VIEWPORTS } from './helpers.mjs'

const { keepOutPx, gapPx, restMinRadiusPx, layout } = PADS

const place = (seed, v, todos = v.todos) => {
  const d = createDecor(seed)
  const spots = layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, todos] })
  return { d, spots }
}
const dist = (a, x, y) => Math.hypot(x - Math.max(a.x, Math.min(x, a.x + a.w)), y - Math.max(a.y, Math.min(y, a.y + a.h)))
const grow = (g, m) => ({ x: g.x - m, y: g.y - m, w: g.w + 2 * m, h: g.h + 2 * m })
const near = (p, q) => dist(q, p.x, p.y) - p.r <= 100

test('every pad is on screen, the keep-out clear of every glass rect and off-centre, for 3 viewports x 20 seeds', () => {
  for (const v of VIEWPORTS) for (let seed = 1; seed <= 20; seed++) {
    const { d } = place(seed, v)
    const c = { x: v.b.width / 2, y: v.b.height / 2 }, minC = Math.min(v.b.width, v.b.height)
    assert.ok(d.pads.length >= 3, `${v.b.width} seed ${seed}: ${d.pads.length} pads`)
    for (const p of d.pads) {
      assert.ok(p.x >= p.r && p.y >= p.r && p.x <= v.b.width - p.r && p.y <= v.b.height - p.r, `${p.id} on screen`)
      for (const g of [v.quote, v.todos]) assert.ok(dist(grow(g, keepOutPx), p.x, p.y) >= p.r, `${p.id} clear of the grown rect (seed ${seed})`)
      assert.ok(Math.hypot(p.x - c.x, p.y - c.y) >= layout.centreFreeShare * minC, `${p.id} off-centre`)
      assert.ok(p.r >= layout.left.minRadius && p.r <= 60)
    }
  }
})

test('a group of at least 2 pads sits at the quote, 1-2 faint pads on its left, at most 2 strays', () => {
  for (const v of VIEWPORTS) for (let seed = 1; seed <= 20; seed++) {
    const { d } = place(seed, v)
    const by = (g) => d.pads.filter((p) => p.g === g)
    assert.ok(by('main').filter((p) => near(p, v.quote)).length >= 2, `seed ${seed}: main group at the quote`)
    assert.ok(by('left').length >= 1 && by('left').length <= 2 && by('left').every((p) => p.x < v.quote.x && p.r <= layout.left.radius.min + layout.left.radius.spread), `seed ${seed}: faint left pads`)
    assert.ok(by('stray').length >= 1 && by('stray').length <= 2, `seed ${seed}: strays`)
    assert.ok(by('stray').every((p) => Math.hypot(p.x - v.b.width / 2, p.y - v.b.height / 2) >= layout.stray.centreFreeShare * Math.min(v.b.width, v.b.height)))
  }
})

test('shade spots: pads big enough to rest on and the quote rect, each with a stable id', () => {
  const { d, spots } = place(3, VIEWPORTS[0])
  assert.deepEqual(spots.filter((s) => s.r).map((s) => s.id), d.pads.filter((p) => p.r >= restMinRadiusPx).map((p) => p.id))
  assert.deepEqual(spots.find((s) => s.id === 'quote'), { id: 'quote', ...VIEWPORTS[0].quote })
  assert.ok(spots.filter((s) => s.r).every((s) => Number.isFinite(s.out)))
})

test('a hero rect (clock + greeting) in avoid is respected too', () => {
  for (const v of VIEWPORTS) for (let seed = 1; seed <= 20; seed++) {
    const hero = { x: v.b.width * 0.1, y: v.b.height * 0.3, w: 520, h: 220 }
    const d = createDecor(seed)
    layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, v.todos], hero: [hero] })
    for (const p of d.pads) assert.ok(dist(grow(hero, keepOutPx), p.x, p.y) >= p.r, `${p.id} clear of the hero (seed ${seed})`)
  }
})

test('layoutDecor returns null for unchanged rounded inputs and the spots again for a real change', () => {
  const v = VIEWPORTS[0], d = createDecor(5)
  assert.ok(layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, v.todos] }))
  assert.equal(layoutDecor(d, v.b, { quote: { ...v.quote, x: v.quote.x + 0.2 }, glass: [v.quote, { ...v.todos, h: v.todos.h + 0.3 }] }), null)
  assert.ok(layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, { ...v.todos, h: v.todos.h + 3 }] }))
})

test('growing the todos rect by 40px moves only the groups it now touches', () => {
  let moved = 0
  for (let seed = 1; seed <= 20; seed++) for (const v of VIEWPORTS) {
    const big = grow(v.todos, 20), gr = grow(big, keepOutPx)
    const a = place(seed, v).d, b = place(seed, v, big).d
    for (const g of ['main', 'left']) {
      const pa = a.pads.filter((p) => p.g === g), pb = b.pads.filter((p) => p.g === g)
      if (pa.some((p) => dist(gr, p.x, p.y) < p.r + 2)) { moved++; continue }
      assert.deepEqual(pb.map((p) => [p.id, p.x, p.y, p.r]), pa.map((p) => [p.id, p.x, p.y, p.r]), `seed ${seed} ${g} stays put`)
    }
  }
  assert.ok(moved > 0, 'the test exercised a touched group')
})

test('lotus latch: non-empty and all done opens, any open todo closes, an empty list keeps it, initial snaps', () => {
  const t = (...d) => d.map((done, i) => T(String(i), 'x', done))
  const d = createDecor(1)
  assert.equal(bloomOpen(d, 0), 0)
  setTodos(d, t(), 0); assert.equal(bloomOpen(d, 20), 0, 'empty list keeps it closed')
  setTodos(d, t(true, true), 1)
  assert.ok(bloomOpen(d, 1) === 0 && bloomOpen(d, 1 + LOTUS.openS / 2) > 0 && bloomOpen(d, 1 + LOTUS.openS / 2) < 1 && bloomOpen(d, 1 + LOTUS.openS) === 1, 'opens over openS')
  setTodos(d, t(), 5); assert.equal(bloomOpen(d, 30), 1, 'empty list keeps it open')
  setTodos(d, t(true, false), 6)
  assert.ok(bloomOpen(d, 6) === 1 && bloomOpen(d, 6 + LOTUS.closeS / 3) < 1 && bloomOpen(d, 6 + LOTUS.closeS) === 0, 'closes over closeS')
  setTodos(d, t(), 9); assert.equal(bloomOpen(d, 30), 0, 'empty list keeps it closed')
  const e = createDecor(2)
  setTodos(e, t(true), 3, { initial: true }); assert.equal(bloomOpen(e, 3), 1, 'initial snaps open')
  setTodos(e, t(false), 3, { initial: true }); assert.equal(bloomOpen(e, 3), 0, 'initial snaps closed')
})

test('pads of different groups never overlap, for 3 viewports x 50 seeds', () => {
  for (const v of VIEWPORTS) for (let seed = 1; seed <= 50; seed++) {
    const { d } = place(seed, v)
    for (const a of d.pads) for (const b of d.pads) {
      if (a.id >= b.id || (a.g === 'main' && b.g === 'main')) continue // the main group overlaps on purpose
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r >= 0, `${a.id}/${b.id} overlap (${v.b.width} seed ${seed})`)
    }
  }
})

test('strays stay put across a re-layout that does not touch them, and re-roll only when their own clearance breaks', () => {
  let kept = 0, rerolled = 0
  for (const v of VIEWPORTS) for (let seed = 1; seed <= 50; seed++) {
    const { d } = place(seed, v)
    const before = d.pads.filter((p) => p.g === 'stray').map((p) => ({ ...p }))
    const big = grow(v.todos, 20)
    layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, big] })
    for (const o of before) {
      const n = d.pads.find((p) => p.id === o.id)
      const intact = dist(grow(big, keepOutPx), o.x, o.y) >= o.r + 4 && d.pads.every((p) => p.g === 'stray' || Math.hypot(p.x - o.x, p.y - o.y) >= p.r + o.r + gapPx)
      if (intact && d.pads.filter((p) => p.g === 'stray' && p.id < o.id).every((p) => Math.hypot(p.x - o.x, p.y - o.y) >= p.r + o.r + gapPx)) { assert.deepEqual([n.x, n.y, n.r], [o.x, o.y, o.r], `${o.id} stays (seed ${seed})`); kept++ }
      else rerolled++
    }
  }
  assert.ok(kept > 50 && rerolled > 0, `kept ${kept}, rerolled ${rerolled}`)
})

test('a zero-size quote rect is no quote: no pads group at it, no quote spot', () => {
  const v = VIEWPORTS[0], d = createDecor(4)
  const spots = layoutDecor(d, v.b, { quote: { x: 64, y: 700, w: 0, h: 0 }, glass: [{ x: 64, y: 700, w: 0, h: 0 }, v.todos] })
  assert.ok(!spots.some((s) => s.id === 'quote') && d.quote === null)
  assert.ok(d.pads.every((p) => p.g === 'stray') && d.glass.length === 1)
})

// drawPads on recording stubs: a koi head arriving under a pad rocks it and rings, unless the decor is still (reduced motion).
function drawWith(still, buds = 0) {
  const arcs = [], ellipses = [], blits = [], made = []
  const ctx = () => ({ canvas: { width: 1440, height: 900 }, save() {}, restore() {}, setTransform() {}, translate() {}, rotate() {}, clip() {}, fill() {}, stroke() {}, fillRect() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, ellipse: (...a) => ellipses.push(a), bezierCurveTo() {}, closePath() {}, fillText() {}, createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), arc: (...a) => arcs.push(a), drawImage: (src) => blits.push(src) })
  Object.assign(globalThis, { Path2D: class { moveTo() {} lineTo() {} closePath() {} quadraticCurveTo() {} addPath() {} }, document: { createElement: () => { const c = { getContext: () => ctx() }; made.push(c); return c } } })
  const d = createDecor(7, still), v = VIEWPORTS[0]
  setBuds(d, buds)
  layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, v.todos] })
  const p = d.pads[0], layers = { ctx: ctx(), mctx: ctx(), sctx: ctx() }, tokens = { leaf: [111, 140, 103], lotus: [224, 119, 155] }
  const draw = (t, koi) => { stepDecor(d, t, koi); drawPads(layers, d, t, tokens, 1) }
  draw(0, [])
  draw(5, [{ x: p.x, y: p.y }])
  return { arcs, ellipses, blits, made, n: d.pads.length }
}

test('drawPads blits one cached sprite per pad, and rocks with a ring only when not still', () => {
  const live = drawWith(false)
  assert.ok(live.arcs.length >= 1, 'a ring')
  assert.ok(live.blits.filter((b) => live.made.includes(b)).length === 2 * live.n, 'one blit per pad per frame')
  assert.equal(live.made.length, live.n, 'sprites are built once, not per frame')
  assert.equal(drawWith(true).arcs.length, 0, 'no ring in a still frame')
})

test('drawPads draws one bud per other all-done day (none for 0), still frame included', () => {
  for (const still of [false, true]) {
    assert.equal(drawWith(still, 0).ellipses.length, 0, 'no buds, no bud shapes')
    for (const n of [1, 3, 6]) assert.equal(drawWith(still, n).ellipses.length, 2 * n, `${n} buds over two frames`)
  }
})

test('koi dim behind the clock and greeting: one soft erase per hero rect at the tuned strength, none without a hero', () => {
  const v = VIEWPORTS[0], { hero } = v, { strength, featherPx, padPx } = HERO_DIM
  const run = (heroes) => {
    const erases = []
    const ctx = { canvas: { width: 1440, height: 900 }, globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', save() {}, restore() {}, setTransform() {}, clip() {}, beginPath() {}, rect() {}, drawImage() {}, clearRect() {},
      fillRect(x, y, w, h) { if (this.globalCompositeOperation === 'destination-out' && this.filter !== 'none') erases.push({ x, y, w, h, a: this.globalAlpha, f: this.filter }) } }
    const d = createDecor(7)
    layoutDecor(d, v.b, { quote: null, glass: [v.todos], hero: heroes })
    drawGlassShade({ ctx, mctx: { canvas: { width: 1440, height: 900 } }, cctx: {}, sctx: {} }, d, { text: '#fff' }, 1)
    return erases
  }
  const e = run([hero])
  assert.equal(e.length, 1)
  assert.deepEqual([e[0].x, e[0].y, e[0].w, e[0].h, e[0].a], [hero.x - padPx, hero.y - padPx, hero.w + 2 * padPx, hero.h + 2 * padPx, strength], 'the hero box grown by the pad, at the tuned strength')
  assert.equal(e[0].f, `blur(${featherPx / 2}px)`, 'feathered')
  assert.equal(run([]).length, 0, 'focus mode (no visible hero): nothing dimmed')
})
