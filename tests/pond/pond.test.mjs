import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cruiseSpeed } from '../../src/pond/fish.js'
import { angDiff } from '../../src/pond/util.js'
import { createPond, resizePond, step, setCalm, setShade, startArrival } from '../../src/pond/sim.js'
import { syncDay, undoOpen } from '../../src/pond/todo-fish.js'
import { feed, stir } from '../../src/pond/ripples.js'
import { KOI, TODO_FISH, UI } from '../../src/config.js'
import { T, lcg } from './helpers.mjs'

const UNDO_S = UI.undoMs / 1000, REMOVED_S = UNDO_S + TODO_FISH.removeGraceS
const DESKTOP = { width: 1440, height: 900 }
const todos = (ids, done = []) => ids.map((id) => T(id, id, done.includes(id)))
const small = (st) => st.koi.filter((f) => f.small)
const big = (st) => st.koi.filter((f) => !f.small)
const inside = (f) => f.x > 0 && f.x < DESKTOP.width && f.y > 0 && f.y < DESKTOP.height
const run = (st, seconds) => { for (let i = 0; i < seconds * 30; i++) step(st, 1 / 30) }
const cruise = (f) => cruiseSpeed(f.L) * f.temperament
const pond = (seed, bounds = DESKTOP, ids = []) => {
  const st = createPond(lcg(seed), bounds)
  syncDay(st, todos(ids), { initial: true })
  return st
}
const finite = (v) => (typeof v === 'number' ? Number.isFinite(v) : v && typeof v === 'object' ? Object.values(v).every(finite) : true)

test('a pond starts with its big koi and no small fish', () => {
  const st = pond(1)
  assert.equal(big(st).length, KOI.big.length)
  assert.equal(small(st).length, 0)
  assert.deepEqual(big(st).map((f) => f.variety).sort(), KOI.big.map((k) => k.variety).sort())
})

test('without a cursor the koi roam the whole pond without circling', () => {
  let rg = 0, cov = 0, loops = 0, n = 0
  for (let seed = 1; seed <= 10; seed++) {
    const st = pond(seed)
    const cells = new Set(), paths = big(st).map(() => []), swirl = big(st).map(() => 0)
    for (let i = 0; i < 1800; i++) {
      const before = big(st).map((f) => f.heading)
      step(st, 1 / 30)
      big(st).forEach((f, j) => {
        paths[j].push([f.x, f.y]); swirl[j] += angDiff(before[j], f.heading)
        cells.add(Math.floor(f.x / (DESKTOP.width / 8)) + ',' + Math.floor(f.y / (DESKTOP.height / 8)))
      })
    }
    for (const [j, p] of paths.entries()) {
      const mx = p.reduce((a, q) => a + q[0], 0) / p.length, my = p.reduce((a, q) => a + q[1], 0) / p.length
      rg += Math.sqrt(p.reduce((a, q) => a + (q[0] - mx) ** 2 + (q[1] - my) ** 2, 0) / p.length)
      loops += Math.abs(swirl[j]) / (2 * Math.PI); n++
    }
    cov += cells.size / 64
  }
  assert.ok(rg / n >= 230, `radius of gyration ${(rg / n).toFixed(0)}px`)
  assert.ok(cov / 10 >= 0.5, `coverage ${((cov / 10) * 100).toFixed(0)}%`)
  assert.ok(loops / n < 1, `${(loops / n).toFixed(2)} net loops per minute`)
})

for (const [name, bounds] of [['desktop', DESKTOP], ['laptop', { width: 1024, height: 640 }], ['phone', { width: 390, height: 844 }]]) {
  test(`koi stay near the ${name} viewport over five simulated minutes and every number stays finite`, () => {
    const st = pond(4, bounds, ['a', 'b', 'c'])
    for (let i = 0; i < 9000; i++) {
      step(st, 1 / 30)
      for (const f of st.koi) {
        assert.ok(f.x > -f.L && f.x < bounds.width + f.L && f.y > -f.L && f.y < bounds.height + f.L, `fish at ${f.x | 0},${f.y | 0} after ${i} steps`)
      }
    }
    assert.ok(finite(st.koi) && finite(st.ripples) && finite(st.pellets))
  })
}

test('the rope never bends more than 0.16 rad between segments, even through a startle and a feed', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const st = pond(seed, DESKTOP, ['a', 'b'])
    for (let i = 0; i < 1800; i++) {
      if (i === 300) feed(st, 700, 450)
      if (i % 200 === 100) st.pointer = { x: st.koi[0].x + 30, y: st.koi[0].y, speed: 1500 }
      step(st, 1 / 30)
      for (const f of st.koi) {
        const ang = f.nodes.slice(1).map((nd, k) => Math.atan2(nd.y - f.nodes[k].y, nd.x - f.nodes[k].x))
        for (let k = 1; k < ang.length; k++) assert.ok(Math.abs(angDiff(ang[k - 1], ang[k])) <= 0.16 + 1e-6, `bend ${angDiff(ang[k - 1], ang[k])}`)
      }
    }
  }
})

test('a cursor outside a koi\'s notice radius leaves its path unchanged; inside and ahead it comes close', () => {
  const trial = (seed, place) => {
    const st = pond(seed)
    const k = st.koi[seed % 3], cur = place?.(k)
    let near = Infinity
    for (let i = 0; i < 180; i++) {
      st.pointer = cur ? { ...cur, speed: 0 } : null
      step(st, 1 / 30)
      if (cur) near = Math.min(near, Math.hypot(cur.x - k.x, cur.y - k.y))
    }
    return { k, near }
  }
  const at = (r) => (k) => ({ x: k.x + Math.cos(k.heading) * r * k.notice, y: k.y + Math.sin(k.heading) * r * k.notice })
  let same = 0, close = 0
  for (let seed = 1; seed <= 30; seed++) {
    const base = trial(seed), far = trial(seed, at(-1.3))
    if (Math.hypot(base.k.x - far.k.x, base.k.y - far.k.y) < 0.5) same++
    if (trial(seed, at(0.7)).near <= 60) close++
  }
  assert.ok(same >= 27, `unchanged in ${same}/30`)
  assert.ok(close >= 24, `head within 60px in ${close}/30`)
})

test('a fast pointer pass startles a koi to at least three times its cruise speed', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const st = pond(seed)
    run(st, 1)
    const f = st.koi[seed % 3]
    st.pointer = { x: f.x + 40, y: f.y + 30, speed: 1500 }
    step(st, 1 / 30)
    st.pointer = null
    let peak = 0
    for (let i = 0; i < 36; i++) { step(st, 1 / 30); peak = Math.max(peak, f.speed) }
    assert.ok(peak >= 3 * cruise(f), `seed ${seed}: peak ${peak.toFixed(0)} vs cruise ${cruise(f).toFixed(0)}`)
  }
})

test('feeding drops 5-7 pellets within 34px, three rings at once and one per landing pellet', () => {
  const st = pond(5)
  st.koi.length = 0
  feed(st, 700, 400)
  assert.ok(st.pellets.length >= 5 && st.pellets.length <= 7)
  for (const p of st.pellets) assert.ok(Math.hypot(p.x - 700, p.y - 400) <= 34 + 1e-9)
  assert.equal(st.ripples.length, 3)
  run(st, 1)
  const landed = st.pellets.filter((p) => p.landed).length
  assert.equal(landed, st.pellets.length)
  assert.equal(st.ripples.length, 3 + landed)
})

test('the koi eat every pellet within 20 seconds', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const st = pond(seed, DESKTOP, ['a', 'b'])
    run(st, 2)
    feed(st, 720, 450)
    const food = [...st.pellets]
    let t = 0
    while (t < 20 && !food.every((p) => p.eaten)) { step(st, 1 / 30); t += 1 / 30 }
    assert.ok(food.every((p) => p.eaten), `seed ${seed}: ${food.filter((p) => !p.eaten).length} uneaten after 20s`)
  }
})

test('food is shared: no pellet has two chasers, and the three big koi go for three different pellets', () => {
  let feeds = 0, split = 0
  for (let seed = 1; seed <= 20; seed++) {
    const st = pond(seed)
    run(st, 2)
    feed(st, 720, 450)
    for (let i = 0; i < 600; i++) {
      step(st, 1 / 30)
      for (const p of st.pellets) assert.ok(st.koi.filter((f) => f.target === p).length <= 1, `seed ${seed} step ${i}: two chasers`)
      if (i === 30 && st.pellets.length >= 3) {
        feeds++
        const t = big(st).map((f) => f.target)
        if (t.every(Boolean) && new Set(t).size === 3) split++
      }
    }
  }
  assert.ok(feeds >= 18 && split / feeds >= 0.9, `${split}/${feeds} feeds split across the 3 big koi`)
})

test('a still pointer adds no rings and 100px of movement in a second adds at most three', () => {
  const st = pond(5)
  st.ripples.length = 0
  let still = 0
  for (let i = 0; i < 90; i++) { st.t += 1 / 30; if (stir(st, 300, 300) && i > 0) still++ }
  assert.equal(still, 0)
  st.t += 5
  st.ripples.length = 0
  let moved = 0
  for (let i = 0; i < 30; i++) { st.t += 1 / 30; if (stir(st, 300 + (100 * i) / 29, 600)) moved++ }
  assert.ok(moved <= 3, `${moved} rings`)
})

test('syncDay: a new todo fish swims in, a ticked-off one glints and leaves, a deleted one leaves quietly', () => {
  const fresh = () => { const st = pond(3, DESKTOP, ['a', 'b', 'c']); run(st, 1); return st }
  const until = (st, fn, max) => { let t = 0; while (!fn() && t < max) { run(st, 1 / 30); t += 1 / 30 } return t }
  {
    const st = fresh()
    assert.equal(small(st).length, 3)
    syncDay(st, todos(['a', 'b', 'c', 'd']))
    assert.equal(small(st).length, 4)
    const fd = small(st).find((f) => f.todoId === 'd')
    assert.ok(!inside(fd), 'enters from outside')
    const t = until(st, () => inside(fd), 6)
    assert.ok(inside(fd) && t < 3, `inside after ${t.toFixed(2)}s`)
  }
  {
    const st = fresh()
    const fb = small(st).find((f) => f.todoId === 'b')
    syncDay(st, todos(['a', 'b', 'c'], ['b']))
    assert.deepEqual([fb.trip.kind, fb.trip.why], ['leaving', 'done'])
    const t = until(st, () => !st.koi.includes(fb), 8)
    assert.ok(!st.koi.includes(fb) && t < 4, `gone after ${t.toFixed(2)}s`)
    assert.equal(small(st).length, 2)
  }
  {
    const st = fresh()
    const fa = small(st).find((f) => f.todoId === 'a')
    syncDay(st, todos(['b', 'c']))
    assert.deepEqual([fa.trip.kind, fa.trip.why], ['leaving', 'deleted'])
    assert.equal(fa.flash, 0)
    assert.ok(undoOpen(st, fa), 'undo is possible')
    run(st, 3.6)
    assert.ok(st.koi.includes(fa) && !inside(fa), 'parked offscreen (not removed) inside the undo window')
    const t = until(st, () => !st.koi.includes(fa), 8) + 3.6
    assert.ok(!st.koi.includes(fa) && t > REMOVED_S - 0.1 && t < REMOVED_S + 0.5, `removed ${t.toFixed(2)}s after the delete (${REMOVED_S} s)`)
  }
})

test('undo: the same todo id back inside the window returns the same fish into the pond; after the window it is a new fish', () => {
  const setup = () => { const st = pond(3, DESKTOP, ['a', 'b', 'c']); run(st, 1); return st }
  const until = (st, fn, max) => { let t = 0; while (!fn() && t < max) { run(st, 1 / 30); t += 1 / 30 } return t }
  for (const wait of [0.5, 4.5]) { // mid-swim, and parked offscreen
    const st = setup(), fa = small(st).find((f) => f.todoId === 'a'), count = st.koi.length
    syncDay(st, todos(['b', 'c']))
    run(st, wait)
    assert.ok(st.koi.includes(fa) && undoOpen(st, fa) && fa.undoRing > 0, 'ring on')
    syncDay(st, todos(['a', 'b', 'c']))
    assert.equal(fa.trip.kind, 'returning')
    assert.equal(st.koi.length, count, 'no new fish')
    const t = until(st, () => !fa.trip && inside(fa), 12)
    assert.ok(inside(fa) && t < 10, `back inside after ${t.toFixed(2)}s`)
    run(st, 1)
    assert.ok(fa.undoRing < 0.01 && !undoOpen(st, fa), 'ring off once back')
    assert.deepEqual(small(st).filter((f) => f.todoId === 'a'), [fa])
    assert.ok(finite(fa.nodes))
  }
  {
    const st = setup(), fa = small(st).find((f) => f.todoId === 'a')
    syncDay(st, todos(['b', 'c']))
    run(st, UNDO_S + 0.2)
    assert.ok(!undoOpen(st, fa), 'no undo at the window end')
    syncDay(st, todos(['a', 'b', 'c']))
    const fresh = small(st).filter((f) => f.todoId === 'a' && f !== fa)
    assert.equal(fresh.length, 1, 'a new fish')
    assert.equal(fresh[0].trip.kind, 'entering')
    assert.equal(fa.trip.why, 'deleted')
    run(st, 1)
    assert.ok(!st.koi.includes(fa), 'the old one is removed')
  }
})

test('a fish ticked done during its undo return arc leaves as done and loses its undo ring at once', () => {
  const st = pond(3, DESKTOP, ['a', 'b', 'c'])
  run(st, 1)
  const fa = small(st).find((f) => f.todoId === 'a')
  syncDay(st, todos(['b', 'c'])); run(st, 0.5)
  syncDay(st, todos(['a', 'b', 'c'])); run(st, 0.2)
  assert.equal(fa.trip.kind, 'returning')
  assert.ok(fa.undoRing > 0.5, 'the ring is up while it swims back')
  syncDay(st, todos(['a', 'b', 'c'], ['a']))
  assert.equal(fa.trip.kind, 'leaving')
  assert.equal(fa.undoRing, 0, 'the ring drops at once')
  run(st, 1)
  assert.ok(st.koi.includes(fa), 'still on its way out')
  assert.ok(fa.undoRing < 0.01, `undo ring ${fa.undoRing.toFixed(2)} on a fish leaving as done`)
  run(st, 5)
  assert.ok(!st.koi.includes(fa), 'the fish leaves')
})

test('syncDay keeps at most maxSmall todo fish and never touches the big koi', () => {
  const st = pond(3)
  const bigBefore = big(st)
  syncDay(st, todos(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']))
  assert.equal(small(st).length, TODO_FISH.maxSmall)
  syncDay(st, todos(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], ['a', 'b']))
  run(st, 5)
  assert.deepEqual(big(st), bigBefore)
  assert.equal(small(st).length, TODO_FISH.maxSmall)
})

test('focus calm keeps koi clear of the panel and gliding, then the koi come back', () => {
  const R = { x: 996, y: 64, w: 380, h: 300 }
  const out = (f, m) => Math.max(R.x - m - f.x, f.x - R.x - R.w - m) >= 0 || Math.max(R.y - m - f.y, f.y - R.y - R.h - m) >= 0
  let worst = 1, beat = 0, bn = 0, back = 0, after = 0, an = 0
  for (let s = 1; s <= 10; s++) {
    const st = pond(s * 7)
    run(st, 2)
    setCalm(st, R)
    run(st, 4)
    let ok = 0, n = 0
    for (let i = 0; i < 300; i++) {
      step(st, 1 / 30)
      for (const f of big(st)) { n++; if (out(f, 1.2 * f.L)) ok++; beat += f.beat; bn++ }
    }
    worst = Math.min(worst, ok / n)
    setCalm(st, null)
    let entered = false
    for (let i = 0; i < 450; i++) {
      step(st, 1 / 30)
      for (const f of big(st)) { if (!out(f, 1.2 * f.L)) entered = true; if (i >= 300) { after += f.beat; an++ } }
    }
    if (entered) back++
  }
  assert.ok(worst >= 0.95, `outside ${(worst * 100).toFixed(1)}%`)
  assert.ok(beat / bn <= 0.15, `mean beat ${(beat / bn).toFixed(3)}`)
  assert.ok(back >= 5, `a koi re-entered the panel area in ${back}/10 seeds`)
  assert.ok(after / an > 0.2, `mean beat after release ${(after / an).toFixed(3)}`)
  const st = pond(7)
  setCalm(st, R)
  assert.ok(st.calm)
  setCalm(st, null)
  assert.equal(st.calm, null)
})

test('morning arrival: heads on screen within 4s', () => {
  const off = (f) => f.x < 0 || f.x > DESKTOP.width || f.y < 0 || f.y > DESKTOP.height
  for (let seed = 1; seed <= 10; seed++) {
    const st = pond(seed)
    run(st, 4)
    startArrival(st)
    assert.ok(st.koi.every(off), `seed ${seed}: starts off-screen`)
    const t0 = st.t, onAt = big(st).map(() => null)
    for (let i = 0; i < 450; i++) {
      step(st, 1 / 30)
      big(st).forEach((f, j) => { if (onAt[j] === null && !off(f)) onAt[j] = st.t - t0 })
    }
    assert.ok(onAt.every((v) => v !== null && v <= 4), `seed ${seed}: on screen at ${onAt}`)
  }
})

test('a zero or negative time step changes nothing', () => {
  const st = pond(2, DESKTOP, ['a'])
  run(st, 2)
  const before = JSON.stringify(st)
  step(st, 0)
  step(st, -1)
  assert.equal(JSON.stringify(st), before)
})

test('the same seed gives the same pond after 300 steps, and resizing keeps the fish', () => {
  const a = pond(9, DESKTOP, ['a', 'b']), b = pond(9, DESKTOP, ['a', 'b'])
  run(a, 10); run(b, 10)
  assert.equal(JSON.stringify(a), JSON.stringify(b))
  resizePond(a, { width: 800, height: 600 })
  assert.deepEqual(a.bounds, { width: 800, height: 600 })
  assert.equal(a.koi.length, 5)
})

// Rest in shade: spots are the quote rect and a pad, as layout.js would hand them over.
const SPOTS = [{ id: 'quote', x: 64, y: 700, w: 600, h: 136 }, { id: 'pad', x: 760, y: 740, r: 55, out: 0.3 }]
const within = (s, x, y) => (s.w ? x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h : Math.hypot(x - s.x, y - s.y) < s.r)
// Run until a fish matching `want` is settled in shade; null if none does within 20 minutes.
const settled = (seed, want = () => true, ids = ['a', 'b', 'c']) => {
  const st = pond(seed, DESKTOP, ids)
  setShade(st, SPOTS)
  for (let i = 0; i < 36000; i++) {
    step(st, 1 / 30)
    const f = st.koi.find((k) => k.rest?.phase === 'settle' && want(k))
    if (f) return { st, f }
  }
  return null
}

test('with shade spots, at most 2 koi rest at once and some settle inside a spot', () => {
  let inSpot = 0
  for (let seed = 1; seed <= 3; seed++) {
    const st = pond(seed, DESKTOP, ['a', 'b'])
    setShade(st, SPOTS)
    for (let i = 0; i < 9000; i++) {
      step(st, 1 / 30)
      assert.ok(st.koi.filter((f) => f.rest).length <= 2, `seed ${seed} step ${i}`)
      for (const f of st.koi) if (f.rest?.phase === 'settle' && within(f.rest.spot, f.x, f.y)) inSpot++
    }
  }
  assert.ok(inSpot >= 150, `${inSpot} fish-steps (30 per second) settled inside a spot`)
})

test('food, a fast pointer, a slow cursor, focus calm, the morning arrival and a ticked-off or deleted todo each end a rest within 2 steps', () => {
  const ends = [
    ['feed', (st, f) => feed(st, f.x, f.y + 40)],
    ['fast pointer', (st, f) => { st.pointer = { x: f.x, y: f.y + 10, speed: 2000 } }],
    ['setCalm', (st) => setCalm(st, { x: 996, y: 64, w: 380, h: 300 })],
    ['startArrival', (st) => startArrival(st)],
    ['slow cursor ahead of the fish', (st, f) => { st.pointer = { x: f.x + Math.cos(f.heading) * 0.3 * f.notice, y: f.y + Math.sin(f.heading) * 0.3 * f.notice, speed: 0 } }],
  ]
  for (const [name, act] of ends) {
    const r = settled(4)
    assert.ok(r, `${name}: a koi settled`)
    act(r.st, r.f)
    step(r.st, 1 / 30); step(r.st, 1 / 30)
    assert.equal(r.f.rest, null, name)
  }
  const r = settled(4, (k) => k.small)
  assert.ok(r, 'a small fish settled')
  syncDay(r.st, todos(['a', 'b', 'c'], [r.f.todoId]))
  step(r.st, 1 / 30); step(r.st, 1 / 30)
  assert.equal(r.f.rest, null, 'ticked off')
  const d = settled(4, (k) => k.small)
  assert.ok(d, 'a small fish settled')
  syncDay(d.st, todos(['a', 'b', 'c'].filter((id) => id !== d.f.todoId)))
  step(d.st, 1 / 30); step(d.st, 1 / 30)
  assert.equal(d.f.rest, null, 'deleted')
})

test('setShade: [] clears every rest, a spot with the same id keeps its rest and the others end', () => {
  const { st, f } = settled(5)
  const id = f.rest.spot.id
  setShade(st, SPOTS.map((s) => ({ ...s, x: s.x + 2 })))
  assert.equal(f.rest?.spot.id, id, 'same id keeps the rest')
  assert.equal(f.rest.spot.x, SPOTS.find((s) => s.id === id).x + 2, 'against the new geometry')
  setShade(st, SPOTS.filter((s) => s.id !== id))
  assert.equal(f.rest, null, 'a vanished spot ends it')
  const b = settled(5)
  setShade(b.st, [])
  assert.ok(b.st.koi.every((k) => k.rest === null) && b.st.shade.length === 0)
})
