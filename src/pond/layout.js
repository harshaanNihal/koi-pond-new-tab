import { TAU, clamp, between, nearestEdge, rectDistance } from './util.js'
import { PADS } from '../config.js'

const { keepOutPx, gapPx, restMinRadiusPx, layout: PAD_GROUPS } = PADS

const STREAMS = { main: 1, left: 2, stray: 3, strayCount: 9 } // seed streams; stray i uses `stray + i`
// Settling a group: push-out passes, extra margin to the screen edge (px), and how far (px) from its group's centre a pad must be
// to point away from it (nearer, it points along its own rotation).
const SETTLE = { passes: 6, wallPx: 2, outwardMinPx: 8 }
const PAD_SHAPE = { notch: { min: 0.17, spread: 0.09 }, bend: { min: 0.18, spread: 0.12 }, bendOdds: 0.5 } // bend is ± one drawn value

const stream = (seed, k) => {
  let a = (seed + Math.imul(k, 0x9e3779b9)) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const grown = (a) => ({ x: a.x - keepOutPx, y: a.y - keepOutPx, w: a.w + 2 * keepOutPx, h: a.h + 2 * keepOutPx })
const roundRect = (a) => ({ x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h) })
const live = (a) => a.w > 0 && a.h > 0
const clearOf = (c, others) => others.every((o) => Math.hypot(o.x - c.x, o.y - c.y) >= o.r + c.r + gapPx)

function push(p, avoid, b) {
  const m = p.r + SETTLE.wallPx
  p.x = clamp(p.x, m, b.width - m); p.y = clamp(p.y, m, b.height - m)
  for (const a of avoid) {
    const d = rectDistance(a, p.x, p.y)
    if (d >= m) continue
    if (d > 0) { const qx = clamp(p.x, a.x, a.x + a.w), qy = clamp(p.y, a.y, a.y + a.h); p.x = qx + ((p.x - qx) / d) * m; p.y = qy + ((p.y - qy) / d) * m }
    else {
      const e = nearestEdge(a, 0, p.x, p.y)
      if (e.dx) p.x = e.dx < 0 ? a.x - m : a.x + a.w + m
      else p.y = e.dy < 0 ? a.y - m : a.y + a.h + m
    }
  }
}
const fits = (p, avoid, b) => p.x >= p.r && p.y >= p.r && p.x <= b.width - p.r && p.y <= b.height - p.r && avoid.every((a) => rectDistance(a, p.x, p.y) >= p.r)

const mkPad = (rnd, g, i, x, y, r) => ({
  id: g + i, g, x, y, r, rot: rnd() * TAU, notch: between(rnd, PAD_SHAPE.notch), ph: rnd() * TAU,
  bend: (rnd() < PAD_SHAPE.bendOdds ? -1 : 1) * between(rnd, PAD_SHAPE.bend), out: 0,
})

// Push the group's pads clear of everything, drop those that still do not fit or sit in the middle of the pond, and point each outward.
function settle({ b, avoid, centre, shortSide }, list) {
  for (let pass = 0; pass < SETTLE.passes; pass++) for (const p of list) push(p, avoid, b)
  const keep = list.filter((p) => fits(p, avoid, b) && Math.hypot(p.x - centre.x, p.y - centre.y) >= PAD_GROUPS.centreFreeShare * shortSide)
  const groupCentre = keep.reduce((s, p) => ({ x: s.x + p.x / keep.length, y: s.y + p.y / keep.length }), { x: 0, y: 0 })
  for (const p of keep) p.out = Math.hypot(p.x - groupCentre.x, p.y - groupCentre.y) > SETTLE.outwardMinPx ? Math.atan2(p.y - groupCentre.y, p.x - groupCentre.x) : p.rot
  return keep
}

/** Three pads piled against the quote's top-right corner. */
function mainPads(lay, q) {
  const { main } = PAD_GROUPS
  const rnd = stream(lay.seed, STREAMS.main), cx = q.x + q.w, cy = q.y
  const rBig = between(rnd, main.big), rMiddle = between(rnd, main.middle), rSmall = between(rnd, main.small)
  const big = mkPad(rnd, 'main', 0, cx + keepOutPx + rBig + main.bigGap + between(rnd, main.bigAlong), cy + q.h * between(rnd, main.bigDown), rBig)
  const middle = mkPad(rnd, 'main', 1, cx - between(rnd, main.middleOver), cy - keepOutPx - rMiddle - main.middleGap - between(rnd, main.middleUp), rMiddle)
  const tuck = -between(rnd, main.tuck)
  const small = mkPad(rnd, 'main', 2, big.x + Math.cos(tuck) * (rBig + rSmall * main.tuckReach), big.y + Math.sin(tuck) * (rBig + rSmall * main.tuckReach), rSmall)
  return settle(lay, [big, middle, small])
}

/** One or two pads in the strip left of the quote. */
function leftPads(lay, q) {
  const { left: leftGroup } = PAD_GROUPS
  const rl = stream(lay.seed, STREAMS.left), strip = q.x - keepOutPx, left = []
  const n = 1 + (rl() < leftGroup.oddsOfTwo ? 1 : 0)
  for (let i = 0; i < n; i++) {
    const r = Math.min(between(rl, leftGroup.radius), (strip - leftGroup.stripPad) / 2)
    if (r < leftGroup.minRadius) break
    const x = clamp(strip / 2 + between(rl, leftGroup.wobble), r + leftGroup.inset, strip - r - leftGroup.inset)
    left.push(mkPad(rl, 'left', i, x, q.y + q.h * (leftGroup.firstY + leftGroup.stepY * i) + between(rl, leftGroup.jitterY) * q.h, r))
  }
  return settle(lay, left)
}

/** One or two pads anywhere clear of the rest; a stray that still fits from last time stays where it was. */
function strayPads({ b, avoid, centre, shortSide, seed }, strays, pads) {
  const { stray: strayGroup } = PAD_GROUPS, edge = strayGroup.edgeGap, out = []
  const strayFits = (c) => Math.hypot(c.x - centre.x, c.y - centre.y) >= strayGroup.centreFreeShare * shortSide &&
    c.x >= c.r + edge && c.y >= c.r + edge && c.x <= b.width - c.r - edge && c.y <= b.height - c.r - edge &&
    avoid.every((a) => rectDistance(a, c.x, c.y) >= c.r + strayGroup.glassGap) && clearOf(c, [...pads, ...out])
  const count = 1 + (stream(seed, STREAMS.strayCount)() < strayGroup.oddsOfTwo ? 1 : 0)
  for (let i = 0; i < count; i++) {
    const old = strays.get('stray' + i)
    if (old && strayFits(old)) { out.push(old); continue }
    const rnd = stream(seed, STREAMS.stray + i)
    for (let k = 0; k < strayGroup.tries; k++) {
      const r = between(rnd, strayGroup.radius)
      const x = between(rnd, { min: r + edge, spread: b.width - r - edge - (r + edge) }), y = between(rnd, { min: r + edge, spread: b.height - r - edge - (r + edge) })
      if (!strayFits({ x, y, r })) continue
      const p = mkPad(rnd, 'stray', i, x, y, r)
      p.out = rnd() * TAU
      out.push(p)
      break
    }
  }
  return out
}

/**
 * Re-lay the pads for the viewport `bounds` (CSS px). `quote` is the quote's rect or null; `glass` every glass rect (the quote
 * included) and `hero` the clock and greeting rects, all {x, y, w, h}. Pads keep clear of all of them, glass alone is shaded.
 * Returns the ShadeSpots for the sim, or null when the rounded inputs are the same as last time.
 * Pads of different groups never overlap; the main group's pads overlap each other on purpose.
 */
export function layoutDecor(decor, bounds, { quote, glass, hero = [] }) {
  const b = { width: Math.round(bounds.width), height: Math.round(bounds.height) }
  const q0 = quote && roundRect(quote), q = q0 && live(q0) ? q0 : null
  const gl = glass.map(roundRect).filter(live), hr = hero.map(roundRect).filter(live)
  const key = JSON.stringify([b, q, gl, hr])
  if (key === decor.key) return null
  decor.key = key
  const avoid = [...(q ? [q] : []), ...gl, ...hr].map(grown)
  const lay = { b, avoid, seed: decor.seed, centre: { x: b.width / 2, y: b.height / 2 }, shortSide: Math.min(b.width, b.height) }
  const strays = new Map(decor.pads.filter((p) => p.g === 'stray').map((p) => [p.id, p]))
  const pads = []
  if (q) {
    pads.push(...mainPads(lay, q))
    for (const p of leftPads(lay, q)) if (clearOf(p, pads)) pads.push(p)
  }
  pads.push(...strayPads(lay, strays, pads))
  decor.pads = pads
  decor.glass = gl
  decor.hero = hr
  decor.quote = q
  const spots = pads.filter((p) => p.r >= restMinRadiusPx).map((p) => ({ id: p.id, x: p.x, y: p.y, r: p.r, out: p.out }))
  if (q) spots.push({ id: 'quote', x: q.x, y: q.y, w: q.w, h: q.h })
  return spots
}
