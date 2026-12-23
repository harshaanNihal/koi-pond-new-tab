// Seeded replay of the pond: a fixed script of events through the sim with a recording canvas.
// Each hash pins observable behaviour (fish positions, pad layouts, every canvas call and path shape),
// so a refactor that changes what the pond does or draws fails here. Update a hash only for a deliberate change.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPond, step, setCalm, setShade, startArrival } from '../../src/pond/sim.js'
import { syncDay } from '../../src/pond/todo-fish.js'
import { feed, stir, pointerMoved, pointerLeft, fadePointer } from '../../src/pond/ripples.js'
import { createDecor, setBuds, setTodos, stepDecor } from '../../src/pond/pads.js'
import { layoutDecor } from '../../src/pond/layout.js'
import { renderPond } from '../../src/pond/render.js'
import { hash, r3, mulberry, T, VIEWPORTS, calls, RecordedPath, recorder } from './helpers.mjs'

globalThis.Path2D = RecordedPath
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => recorder('sprite') }) }

function replay() {
  const st = createPond(mulberry(42), { width: 1440, height: 900 })
  const run = (n) => { for (let i = 0; i < n; i++) step(st, 1 / 30) }
  const snap = () => hash({
    koi: st.koi.map((f) => [f.todoId, r3(f.x), r3(f.y), r3(f.heading), r3(f.speed), f.trip?.kind === 'leaving', !!f.small, f.rest ? f.rest.phase : null]),
    pellets: st.pellets.map((p) => [r3(p.x), r3(p.y), !!p.landed]),
    ripples: st.ripples.length,
  })
  const out = {}
  let todos = [T('a', 'buy milk'), T('b', 'ship it'), T('c', 'call mom')]
  syncDay(st, todos, { initial: true }); run(90); out.start = snap()
  feed(st, 700, 450); run(150); out.feed = snap()
  todos = [...todos, T('d', 'water plants')]; syncDay(st, todos); run(120); out.add = snap()
  todos = todos.map((t) => (t.id === 'b' ? { ...t, done: true } : t)); syncDay(st, todos); run(90); out.tick = snap()
  const removed = todos.find((t) => t.id === 'c'); todos = todos.filter((t) => t.id !== 'c'); syncDay(st, todos); run(60)
  todos = [...todos, removed]; syncDay(st, todos); run(120); out.undo = snap()
  setCalm(st, { x: 996, y: 64, w: 380, h: 430 }); run(60); setCalm(st, null); run(60); out.calm = snap()
  stir(st, 300, 300); startArrival(st); run(240); out.arrival = snap()

  out.pads = hash(VIEWPORTS.flatMap((v) => [1, 7, 99].map((seed) => {
    const d = createDecor(seed)
    const spots = layoutDecor(d, v.b, { quote: v.quote, glass: [v.quote, v.todos], hero: [v.hero] })
    return [d.pads.map((p) => [p.id, r3(p.x), r3(p.y), r3(p.r)]), spots]
  })))

  const decor = createDecor(7), v = VIEWPORTS[0]
  setShade(st, layoutDecor(decor, v.b, { quote: v.quote, glass: [v.quote, v.todos], hero: [v.hero] }))
  setBuds(decor, 2); setTodos(decor, todos, st.t, { initial: true })
  const layers = { ctx: recorder('ctx'), mctx: recorder('mask'), cctx: recorder('coral'), sctx: recorder('scratch'), codeCanvas: { width: 1440, height: 900 } }
  const tokens = { accent: '#ff8a65', text: '#ececf1', ink: 0.03, leaf: [111, 140, 103], lotus: [224, 119, 155], mono: 'IBM Plex Mono' }
  calls.length = 0
  for (let i = 0; i < 6; i++) { run(5); stepDecor(decor, st.t, st.koi); renderPond(layers, st, tokens, 1, decor) }
  out.draw = hash(calls)
  todos = todos.map((t) => ({ ...t, done: true })); syncDay(st, todos); setTodos(decor, todos, st.t); run(200)
  calls.length = 0; stepDecor(decor, st.t, st.koi); renderPond(layers, st, tokens, 1, decor); out.drawLotus = hash(calls)

  const paint = () => { calls.length = 0; stepDecor(decor, st.t, st.koi); renderPond(layers, st, tokens, 1, decor); return hash([calls, snap()]) }
  const sweep = (gapMs, stepPx) => {
    for (let i = 0; i < 20; i++) { pointerMoved(st, 200 + i * stepPx, 300 + i * stepPx / 2, i * gapMs); fadePointer(st); run(2) }
    return paint()
  }
  out.pointerSlow = sweep(120, 6)
  out.pointerFast = sweep(8, 60)
  pointerLeft(st)
  for (let i = 0; i < 1500 && !st.koi.some((f) => f.rest?.phase === 'settle'); i++) run(1)
  run(30); out.rest = paint()
  todos = todos.map((t) => ({ ...t, done: false })); syncDay(st, todos); setTodos(decor, todos, st.t); run(60)
  feed(st, 700, 450); run(60); out.drawFeed = paint()
  const gone = todos[0]; todos = todos.slice(1); syncDay(st, todos); setTodos(decor, todos, st.t); run(10)
  todos = [...todos, gone]; syncDay(st, todos); setTodos(decor, todos, st.t); out.drawUndo = paint()
  todos = todos.map((t) => (t.id === 'b' ? { ...t, done: true } : t)); syncDay(st, todos); setTodos(decor, todos, st.t); run(15); out.drawTick = paint()
  st.koi[0].x = decor.pads[0].x; st.koi[0].y = decor.pads[0].y; out.drawUnderPad = paint()
  return out
}

const EXPECTED = {
  start: '070126cce848d8c5',
  feed: 'a4f044aff3c70017',
  add: 'c473f70aa01beac0',
  tick: '4cbb2b928298da11',
  undo: 'da892279881ed422',
  calm: '4222156682835b79',
  arrival: '8135245650ef903c',
  pads: '352f927e95bd947c',
  draw: '3cabaeb597d88ece',
  drawLotus: '3196fd0f1d0c808a',
  pointerSlow: 'ae1ba42a79a5cce8',
  pointerFast: '7a0532e5c2b97419',
  rest: '08f3781bece27e57',
  drawFeed: '7de1e50065ad3f40',
  drawUndo: 'f3c062cf385b84ed',
  drawTick: '63fc7c0886999f3b',
  drawUnderPad: '6a5cfba8c90b7d83',
}

test('the seeded pond replay is unchanged', () => {
  const got = replay()
  assert.deepEqual(got, EXPECTED)
})
