import { TAU, clamp, smooth, rgba, mix } from './util.js'
import { drawLotus, drawBud } from './lotus.js'
import { ringFade, ringGrow } from './ripples.js'
import { PADS, PAD_STYLE, LOTUS } from '../config.js'

const { rock: ROCK, buds: BUDS } = PADS

// Pad outline: a circle with a slit notch whose point stops short of the centre (hubXR, as a share of the radius), faintly scalloped.
const PAD_OUTLINE = { points: 72, hubXR: 0.18, scallop: 0.012, lobes: 9 }
// Veins: a midrib opposite the slit and curved side veins fanning either side, each a quadratic arc. Lengths are shares of the pad radius.
const VEINS = { count: 3, spread: 0.95, rootXR: 0.06, midribLength: 0.9, sideLength: 0.84, sideShorten: 0.05, sideBend: 0.4, controlAt: 0.55 }

/** `still` (reduced motion): pads never bob or rock. */
export function createDecor(seed, still = false) {
  return { seed: seed >>> 0, still, key: null, pads: [], glass: [], hero: [], quote: null, cache: null, buds: 0, bloom: { goal: 0, from: 0, at: 0 }, rock: new Map() }
}

/** n (0..max) closed buds, one per all-done day earlier this week. No dates, no labels; resets on Monday. */
export function setBuds(decor, n) { decor.buds = clamp(Math.round(n) || 0, 0, BUDS.max) }

function budSlots(pads, lotusPad) {
  const { slots } = BUDS
  const per = pads.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => {
    const count = Math.max(1, Math.round(p.r / slots.padPerSlotPx)), rim = p === lotusPad ? slots.lotusPadRim : p.r > slots.bigPadPx ? slots.bigPadRim : slots.smallPadRim
    return Array.from({ length: count }, (_, j) => { const a = p.ph + (j * TAU) / count + (j % 2) * slots.stagger; return { p, x: Math.cos(a) * rim * p.r, y: Math.sin(a) * rim * p.r, rot: a + slots.turn + j } })
  })
  const out = []
  for (let j = 0; per.some((s) => s[j]); j++) for (const s of per) if (s[j]) out.push(s[j])
  return out
}

/** How open the lotus is at time t, 0..1. */
export function bloomOpen(decor, t) {
  const { goal, from, at } = decor.bloom
  return from + (goal - from) * smooth(clamp((t - at) / (goal > from ? LOTUS.openS : LOTUS.closeS), 0, 1))
}
/** Open when the list is non-empty and all done, closed when any todo is open, unchanged for an empty list. `initial` snaps. */
export function setTodos(decor, todos, t, { initial = false } = {}) {
  if (!todos.length) return
  const goal = todos.every((x) => x.done) ? 1 : 0
  if (initial) decor.bloom = { goal, from: goal, at: t }
  else if (goal !== decor.bloom.goal) decor.bloom = { goal, from: bloomOpen(decor, t), at: t }
}

function padPath(p, k = 1) {
  const path = new Path2D(), n = PAD_OUTLINE.points, a0 = p.rot + p.notch / 2, span = TAU - p.notch
  path.moveTo(p.x + Math.cos(p.rot) * PAD_OUTLINE.hubXR * p.r, p.y + Math.sin(p.rot) * PAD_OUTLINE.hubXR * p.r)
  for (let i = 0; i <= n; i++) {
    const a = a0 + (span * i) / n, r = p.r * k * (1 + PAD_OUTLINE.scallop * Math.sin(a * PAD_OUTLINE.lobes + p.ph))
    path.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)
  }
  path.closePath()
  return path
}
function veinPath(p, n, spread) {
  const path = new Path2D(), m = p.rot + Math.PI
  for (let i = 0; i < n; i++) {
    const k = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2), a = m + k * spread
    const bend = k === 0 ? p.bend : Math.sign(k) * VEINS.sideBend, length = (k === 0 ? VEINS.midribLength : VEINS.sideLength - VEINS.sideShorten * Math.abs(k)) * p.r
    const point = (ang, rad) => [p.x + Math.cos(ang) * rad, p.y + Math.sin(ang) * rad]
    const start = point(a, VEINS.rootXR * p.r), control = point(a + bend * 0.5, length * VEINS.controlAt), end = point(a + bend, length)
    path.moveTo(start[0], start[1]); path.quadraticCurveTo(control[0], control[1], end[0], end[1])
  }
  return path
}

function spriteOf(cache, p, leaf, dpr) {
  let s = cache.sprites.get(p.id)
  if (s) return s
  const n = Math.ceil((2 * p.r + 2 * PADS.spriteMarginPx) * dpr), h = n / dpr / 2, cv = document.createElement('canvas')
  cv.width = cv.height = n
  const c = cv.getContext('2d'), o = { ...p, x: h, y: h }
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.lineCap = 'round'
  c.globalAlpha = p.g === 'left' ? PADS.fainterAlpha : 1
  const wash = c.createRadialGradient(h, h, 0, h, h, p.r)
  wash.addColorStop(0, rgba(leaf, PAD_STYLE.fill[0])); wash.addColorStop(PAD_STYLE.fillMidStop, rgba(leaf, PAD_STYLE.fill[1])); wash.addColorStop(1, rgba(leaf, PAD_STYLE.fill[2]))
  c.filter = `blur(${PAD_STYLE.blurPx * dpr}px)`; c.fillStyle = wash; c.fill(padPath(o, PAD_STYLE.washScale)); c.filter = 'none'
  c.lineWidth = PAD_STYLE.outlineWidthPx; c.strokeStyle = rgba(mix(leaf, PAD_STYLE.lineTint), PAD_STYLE.outlineAlpha); c.stroke(padPath(o))
  c.lineWidth = PAD_STYLE.veinWidthPx; c.strokeStyle = rgba(mix(leaf, PAD_STYLE.lineTint), PAD_STYLE.veinAlpha); c.stroke(veinPath(o, VEINS.count, VEINS.spread))
  s = { canvas: cv, h }
  cache.sprites.set(p.id, s)
  return s
}

/** After each pond step: a koi head arriving under a pad tips it a little and sends one faint ring (drawn by drawPads). Never in a still frame. */
export function stepDecor(decor, t, koi) {
  if (decor.still) return
  for (const p of decor.pads) {
    let s = decor.rock.get(p.id)
    if (!s) decor.rock.set(p.id, (s = { under: new Set(), at: -Infinity, dir: 0, seen: false }))
    for (const f of s.under) if (!koi.includes(f)) s.under.delete(f)
    for (const f of koi) {
      const under = Math.hypot(f.x - p.x, f.y - p.y) < p.r * ROCK.headXR
      if (under && !s.under.has(f)) {
        s.under.add(f)
        if (s.seen && t - s.at >= ROCK.cooldownS) { s.at = t; s.dir = Math.atan2(f.y - p.y, f.x - p.x) }
      } else if (!under) s.under.delete(f)
    }
    s.seen = true
  }
}

function padCache(decor, key) {
  if (decor.cache?.key === key) return decor.cache
  const union = new Path2D()
  for (const p of decor.pads) union.addPath(padPath(p))
  return (decor.cache = { key, union, order: decor.pads.slice().sort((a, b) => b.r - a.r), sprites: new Map() })
}

/** One pad: its sprite, shifted and tilted by a rock still in progress, then that rock's ring. */
function drawPad(ctx, decor, cache, p, bobY, t, tokens, dpr) {
  const s = spriteOf(cache, p, tokens.leaf, dpr), y = p.y + bobY
  let dx = 0, dy = 0, ang = 0, k = 0
  const rock = decor.rock.get(p.id)
  if (rock) {
    const u = (t - rock.at) / ROCK.durS
    k = u < 1 ? (1 - u) ** ROCK.decayPower * Math.cos(u * ROCK.wobblePerS) : 0
    dx = Math.cos(rock.dir) * ROCK.shiftPx * k
    dy = Math.sin(rock.dir) * ROCK.shiftPx * k
    ang = Math.sign(Math.cos(rock.dir) || 1) * ROCK.tiltRad * k
  }
  ctx.save()
  ctx.translate(p.x + dx, y + dy); ctx.rotate(ang)
  ctx.drawImage(s.canvas, -s.h, -s.h, 2 * s.h, 2 * s.h)
  ctx.restore()
  const progress = rock ? (t - rock.at) / ROCK.ring.durS : 1
  if (progress < 1) {
    const { ring } = ROCK
    ctx.globalAlpha = ring.alpha * ringFade(progress); ctx.lineWidth = ring.widthPx; ctx.strokeStyle = rgba(mix(tokens.leaf, ring.tint), 1)
    ctx.beginPath()
    ctx.arc(p.x + Math.cos(rock.dir) * p.r, y + Math.sin(rock.dir) * p.r, ring.startPx + ring.growPx * ringGrow(progress), 0, TAU)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

/** The koi seen through the pads' leaf area, tinted: copied from the mask layer to `ctx` inside the pads' outline. */
function drawUnderPads({ ctx, mctx, sctx }, pads, union) {
  const W = mctx.canvas.width, H = mctx.canvas.height, m = PADS.underMarginPx
  let x0 = W, y0 = H, x1 = 0, y1 = 0
  for (const p of pads) { x0 = Math.min(x0, p.x - p.r - m); y0 = Math.min(y0, p.y - p.r - m); x1 = Math.max(x1, p.x + p.r + m); y1 = Math.max(y1, p.y + p.r + m) }
  x0 = clamp(Math.floor(x0), 0, W); y0 = clamp(Math.floor(y0), 0, H)
  const bw = clamp(Math.ceil(x1), 0, W) - x0, bh = clamp(Math.ceil(y1), 0, H) - y0
  if (bw <= 0 || bh <= 0) return
  sctx.save()
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.globalAlpha = 1; sctx.globalCompositeOperation = 'source-over'
  sctx.clearRect(x0, y0, bw, bh)
  sctx.clip(union)
  sctx.drawImage(mctx.canvas, x0, y0, bw, bh, x0, y0, bw, bh)
  sctx.globalCompositeOperation = 'source-in'; sctx.fillStyle = PADS.underTint; sctx.fillRect(x0, y0, bw, bh)
  sctx.restore()
  ctx.save(); ctx.clip(union)
  ctx.drawImage(sctx.canvas, x0, y0, bw, bh, x0, y0, bw, bh)
  ctx.restore()
}

/**
 * See-through pads (cached sprites: feathered wash, hairline outline, faint veins) with the koi showing darker beneath them,
 * pads rocking as koi pass under (state kept by stepDecor), and the lily when it is open.
 * ctx is the visible koi canvas; sctx is scratch at CSS resolution. Per frame: one erase, one blit per pad, one darkening pass.
 */
export function drawPads(layers, decor, t, tokens, dpr) {
  const { ctx } = layers
  const { pads, still } = decor
  if (!pads.length) return
  const cache = padCache(decor, `${tokens.leaf}|${dpr}|${decor.key}`)
  const { union, order } = cache
  const bob = (p) => (still ? 0 : Math.sin(t * PADS.bobPerS + p.ph))
  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'
  ctx.globalAlpha = PADS.seeThroughAlpha; ctx.fill(union)
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
  for (const p of order) drawPad(ctx, decor, cache, p, bob(p), t, tokens, dpr)
  drawUnderPads(layers, pads, union)
  if (decor.buds > 0) {
    const size = (p) => Math.min(BUDS.size.max, BUDS.size.base + p.r * BUDS.size.perRadius)
    for (const s of budSlots(pads, order[0]).slice(0, decor.buds)) {
      drawBud(ctx, { x: s.p.x + s.x, y: s.p.y + bob(s.p) + s.y, r: size(s.p), rot: s.rot, pink: tokens.lotus, pale: LOTUS.paleTip, alpha: BUDS.alpha })
    }
  }
  const open = bloomOpen(decor, t)
  if (open > LOTUS.minOpen) {
    const p = order[0]
    drawLotus(ctx, { x: p.x, y: p.y + bob(p), r: p.r * LOTUS.sizeXR, open, t, pink: tokens.lotus, pale: LOTUS.paleTip, mono: tokens.mono })
  }
  ctx.restore()
}
