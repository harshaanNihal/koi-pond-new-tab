import { N, BODY_END, BODY_PROFILE, halfWidth } from './fish.js'
import { TAU, clamp } from './util.js'
import { drawPads } from './pads.js'
import { ringFade, ringGrow } from './ripples.js'
import { KOI_LOOK, FEED, TODO_FISH, PADS, HERO_DIM } from '../config.js'

const { pellet: PELLET } = FEED
const MIN_RING_RADIUS_PX = 1
const { glassShade: GLASS } = PADS

// Shape of a fish, as fractions of its length L unless noted. Positions along the body (s) run 0 at the nose to 1 at the tail tip.
const BODY_FRAMES = 60
const BODY_SAMPLES = 48
const SWIM_WAVE = { base: 0.2, perBeat: 1.1, amplitudeXL: 0.04, headStill: 0.05, tailSway: 0.95, tailPower: 2.2, wavesPerBody: 4.6 }
const RIM_SHIFT = 0.3 // lit side of the body is drawn shifted toward the light by this share of its width
const TAIL = { points: 8, from: 0.7, span: 0.3, flareXL: 0.18, power: 1.3, tipAt: 0.86 }
const FLARE = { spreadBeat: 0.25, sculling: 0.18, bank: 0.6, bankMax: 0.35 }
const FINS = [{ s: 0.19, majorXL: 0.075, minorXL: 0.024, angle: 0.95 }, { s: 0.47, majorXL: 0.05, minorXL: 0.017, angle: 0.8 }] // pectoral, then pelvic
const FIN = { widthShare: 0.9, angleBase: 0.8, angleFlare: 0.3 }
const PATCH = { points: 24, wobble: [[0.22, 3], [0.14, 5], [0.08, 9]] } // outline = ellipse * (1 + sum of amp * sin(k * angle + phase))
const FACE = { eyeAt: 0.075, eyeOut: 0.62, eyeMinPx: 2.2, eyeXL: 0.013, barbelAt: 0.012, barbelOut: 0.03, barbelForward: 0.05, barbelSpread: 0.05 }

const SIDES = [1, -1]

function frames(f) {
  const P = f.nodes
  const swim = SWIM_WAVE.base + SWIM_WAVE.perBeat * f.beat
  const tangents = [], swayed = []
  const tan = (A, i) => {
    const a = A[Math.max(0, i - 1)], b = A[Math.min(N - 1, i + 1)]
    const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1
    return { x: dx / d, y: dy / d }
  }
  for (let i = 0; i < N; i++) {
    const t = tan(P, i), s = i / (N - 1)
    const amp = f.L * SWIM_WAVE.amplitudeXL * (SWIM_WAVE.headStill + SWIM_WAVE.tailSway * s ** SWIM_WAVE.tailPower) * swim * Math.sin(f.phase - SWIM_WAVE.wavesPerBody * s)
    swayed.push({ x: P[i].x - t.y * amp, y: P[i].y + t.x * amp })
  }
  for (let i = 0; i < N; i++) tangents.push(tan(swayed, i))
  const out = []
  for (let j = 0; j <= BODY_FRAMES; j++) {
    const g = (j / BODY_FRAMES) * (N - 1), i = Math.min(N - 2, Math.floor(g)), u = g - i
    let tx = tangents[i].x + (tangents[i + 1].x - tangents[i].x) * u, ty = tangents[i].y + (tangents[i + 1].y - tangents[i].y) * u
    const d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d
    out.push({ x: swayed[i].x + (swayed[i + 1].x - swayed[i].x) * u, y: swayed[i].y + (swayed[i + 1].y - swayed[i].y) * u, tx, ty, nx: -ty, ny: tx })
  }
  return out
}
function at(frameList, s) {
  const g = clamp(s, 0, 1) * BODY_FRAMES, i = Math.min(BODY_FRAMES - 1, Math.floor(g)), u = g - i, a = frameList[i], b = frameList[i + 1]
  const nx = a.nx + (b.nx - a.nx) * u, ny = a.ny + (b.ny - a.ny) * u, d = Math.hypot(nx, ny) || 1
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, nx: nx / d, ny: ny / d, tx: ny / d, ty: -nx / d }
}

function tailPath(frameList, flare, L) {
  const tail = new Path2D()
  for (const sg of SIDES) {
    const fl = flare[sg], pts = []
    for (let k = 0; k <= TAIL.points; k++) {
      const t = k / TAIL.points, p = at(frameList, TAIL.from + TAIL.span * t), w = (BODY_PROFILE.tailRoot + (TAIL.flareXL * fl - BODY_PROFILE.tailRoot) * Math.sin(t * Math.PI / 2) ** TAIL.power) * L * sg
      pts.push([p.x + p.nx * w, p.y + p.ny * w])
    }
    if (sg === 1) { pts.forEach(([x, y], k) => (k ? tail.lineTo(x, y) : tail.moveTo(x, y))); const n = at(frameList, TAIL.tipAt); tail.lineTo(n.x, n.y) }
    else for (let k = pts.length - 1; k >= 0; k--) tail.lineTo(pts[k][0], pts[k][1])
  }
  tail.closePath()
  return tail
}

function finPaths(frameList, flare, L) {
  const fins = []
  const addFin = ({ s, majorXL, minorXL, angle }, sg) => {
    const p = at(frameList, s), fl = flare[sg], w = halfWidth(s) * L * FIN.widthShare * sg
    const rootX = p.x + p.nx * w, rootY = p.y + p.ny * w
    const a = angle * (FIN.angleBase + FIN.angleFlare * fl), backX = -p.tx, backY = -p.ty, outX = p.nx * sg, outY = p.ny * sg
    const dx = backX * Math.cos(a) + outX * Math.sin(a), dy = backY * Math.cos(a) + outY * Math.sin(a)
    const m = majorXL * L * fl
    const path = new Path2D()
    path.ellipse(rootX + dx * m, rootY + dy * m, m, minorXL * L, Math.atan2(dy, dx), 0, TAU)
    fins.push(path)
  }
  for (const sg of SIDES) for (const fin of FINS) addFin(fin, sg)
  return fins
}

function patchPaths(frameList, fishPatches, L) {
  const patches = { red: new Path2D(), black: new Path2D() }
  for (const q of fishPatches) {
    for (let k = 0; k < PATCH.points; k++) {
      const a = (k / PATCH.points) * TAU
      let wobble = 1
      PATCH.wobble.forEach(([amp, freq], i) => { wobble += amp * Math.sin(a * freq + q.ph[i]) })
      const p = at(frameList, clamp(q.s0 + q.rs * Math.cos(a) * wobble, 0, BODY_END)), d = (q.d0 + q.rd * Math.sin(a) * wobble) * L
      const x = p.x + p.nx * d, y = p.y + p.ny * d
      const path = patches[q.kind]
      k ? path.lineTo(x, y) : path.moveTo(x, y)
    }
    patches[q.kind].closePath()
  }
  return patches
}

function facePoints(frameList, L) {
  const head = at(frameList, 0), eyeP = at(frameList, FACE.eyeAt), barbel = []
  const eyes = SIDES.map((sg) => ({ x: eyeP.x + eyeP.nx * halfWidth(FACE.eyeAt) * L * FACE.eyeOut * sg, y: eyeP.y + eyeP.ny * halfWidth(FACE.eyeAt) * L * FACE.eyeOut * sg }))
  for (const sg of SIDES) {
    const b = at(frameList, FACE.barbelAt)
    barbel.push([b.x + b.nx * FACE.barbelOut * L * sg, b.y + b.ny * FACE.barbelOut * L * sg, head.x + head.tx * FACE.barbelForward * L + head.nx * FACE.barbelSpread * L * sg, head.y + head.ty * FACE.barbelForward * L + head.ny * FACE.barbelSpread * L * sg])
  }
  return { eyes, barbel }
}

function shapeOf(f) {
  const frameList = frames(f), L = f.L
  const outline = []
  for (let i = 0; i <= BODY_SAMPLES; i++) {
    const s = (i / BODY_SAMPLES) * BODY_END, p = at(frameList, s)
    outline.push({ s, x: p.x, y: p.y, nx: p.nx, ny: p.ny, w: halfWidth(s) * L, face: p.nx * KOI_LOOK.light.x + p.ny * KOI_LOOK.light.y })
  }
  // The body outline between samples lo..hi, `c` = share of the full width (1 = whole body).
  const poly = (c, lo = 0, hi = BODY_SAMPLES) => {
    const path = new Path2D()
    const side = (i, sg) => { const b = outline[i], o = RIM_SHIFT * b.face * (1 - c); const v = (o + sg * c) * b.w; return [b.x + b.nx * v, b.y + b.ny * v] }
    for (let i = lo; i <= hi; i++) { const [x, y] = side(i, 1); i === lo ? path.moveTo(x, y) : path.lineTo(x, y) }
    for (let i = hi; i >= lo; i--) { const [x, y] = side(i, -1); path.lineTo(x, y) }
    path.closePath()
    return path
  }
  const body = poly(1)
  const spread = 1 - FLARE.spreadBeat * f.beat, scull = FLARE.sculling * (1 - f.beat) * Math.sin(f.finPhase), bank = clamp(f.turnRate * FLARE.bank, -FLARE.bankMax, FLARE.bankMax)
  const flare = { '-1': spread + scull - bank, 1: spread - scull + bank }
  const tail = tailPath(frameList, flare, L)
  const fins = finPaths(frameList, flare, L)
  const patches = patchPaths(frameList, f.patches, L)
  const { eyes, barbel } = facePoints(frameList, L)
  return { f, poly, body, tail, fins, patches, eyes, barbel, eyeR: Math.max(FACE.eyeMinPx, FACE.eyeXL * L) }
}

function erase(c, path, alpha = 1, dx = 0, dy = 0) {
  c.save(); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = alpha; c.translate(dx, dy); c.fill(path); c.restore()
}
function eraseFish(c, s) { erase(c, s.body); erase(c, s.tail); for (const p of s.fins) erase(c, p) }
function clear(c) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, c.canvas.width, c.canvas.height) }

function drawUndoRings(ctx, st, tokens, dpr) {
  const ring = TODO_FISH.undoRing
  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.strokeStyle = tokens.accent; ctx.lineWidth = ring.widthPx
  for (const f of st.koi) {
    if (!(f.undoRing > ring.minStrength)) continue
    const m = f.nodes[Math.floor(N / 2)], pulse = 0.5 + 0.5 * Math.sin(st.t * ring.pulsePerS)
    ctx.globalAlpha = f.undoRing * (ring.alphaBase + ring.alphaPulse * pulse); ctx.beginPath(); ctx.arc(m.x, m.y, ring.radiusXL * f.L + ring.radiusPulsePx * pulse, 0, TAU); ctx.stroke()
  }
  ctx.restore()
}

function paintFish(mctx, cctx, s, sheenS) {
  const { brightness, shadow: SHADOW, sheen: SHEEN, rim: RIM, barbel: BARBEL } = KOI_LOOK
  const f = s.f
  const light = clamp((brightness.base + brightness.perDepth * f.z) * (1 + brightness.flashBoost * f.flash), 0, brightness.max)
  const shadow = SHADOW.base + SHADOW.perDepth * f.z, sx = SHADOW.offsetXPx.base + SHADOW.offsetXPx.perDepth * f.z, sy = SHADOW.offsetYPx.base + SHADOW.offsetYPx.perDepth * f.z
  for (const c of [mctx, cctx]) { erase(c, s.body, shadow, sx, sy); erase(c, s.tail, shadow * SHADOW.tailShare, sx, sy) }
  eraseFish(mctx, s); eraseFish(cctx, s)
  mctx.globalAlpha = Math.min(1, KOI_LOOK.finAlpha * light)
  for (const p of s.fins) mctx.fill(p)
  mctx.globalAlpha = Math.min(1, KOI_LOOK.tailAlpha * light)
  mctx.fill(s.tail)
  erase(mctx, s.body)
  for (const [c, a] of KOI_LOOK.levels) { mctx.globalAlpha = Math.min(1, a * light); mctx.fill(s.poly(c)) }
  mctx.save()
  mctx.clip(s.body)
  mctx.globalAlpha = Math.min(1, RIM.alpha * light)
  mctx.lineWidth = RIM.widthPx
  mctx.stroke(s.body)
  mctx.restore()
  const i0 = Math.max(0, Math.round(((sheenS - SHEEN.halfWidth) / BODY_END) * BODY_SAMPLES)), i1 = Math.min(BODY_SAMPLES, Math.round(((sheenS + SHEEN.halfWidth) / BODY_END) * BODY_SAMPLES))
  if (i1 - i0 > 1) { mctx.globalAlpha = SHEEN.alpha * light; mctx.fill(s.poly(SHEEN.widthShare, i0, i1)) }
  mctx.globalAlpha = Math.min(1, BARBEL.alpha * light)
  mctx.lineWidth = BARBEL.widthPx
  for (const b of s.barbel) { mctx.beginPath(); mctx.moveTo(b[0], b[1]); mctx.lineTo(b[2], b[3]); mctx.stroke() }
  for (const c of [mctx, cctx]) { c.save(); c.clip(s.body); c.globalAlpha = 1 }
  cctx.globalAlpha = 1; cctx.fill(s.patches.red)
  if (f.trip?.kind === 'leaving' && f.trip.why === 'done' && f.flash > 0) { cctx.globalAlpha = Math.min(1, f.flash * KOI_LOOK.flashCoralAlpha); cctx.fill(s.body); cctx.globalAlpha = 1 }
  erase(mctx, s.patches.black, KOI_LOOK.spotAlpha); erase(cctx, s.patches.black)
  mctx.restore(); cctx.restore()
  const eye = new Path2D()
  for (const e of s.eyes) { eye.moveTo(e.x + s.eyeR, e.y); eye.arc(e.x, e.y, s.eyeR, 0, TAU) }
  erase(mctx, eye, KOI_LOOK.eyeAlpha); erase(cctx, eye)
}

function drawRipples(mctx, st) {
  for (const r of st.ripples) {
    if (r.age < 0) continue
    const p = r.age / r.durS
    mctx.globalAlpha = ringFade(p) * r.strength
    mctx.lineWidth = r.widthPx
    mctx.beginPath(); mctx.arc(r.x, r.y, Math.max(MIN_RING_RADIUS_PX, r.radius * ringGrow(p)), 0, TAU); mctx.stroke()
  }
}

function drawPellets(ctx, st, tokens, dpr) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = tokens.accent
  for (const p of st.pellets) {
    if (!p.landed) continue
    ctx.globalAlpha = PELLET.alpha * Math.min(1, (PELLET.lifeS - p.age) / PELLET.fadeS)
    ctx.beginPath(); ctx.arc(p.x, p.y, PELLET.radiusPx, 0, TAU); ctx.fill()
  }
}

/**
 * Draw one frame of `st`. Layers: `ctx` (visible koi canvas, device pixels), `codeCanvas` (lettering bitmap),
 * `mctx`/`cctx` (mask and coral layers at CSS resolution), `sctx` (scratch at CSS resolution, for shade). The glass shade
 * goes under the pellets and the pads over everything. Fish go back to front by depth: each dims what lies
 * under its shadow, hides what lies under itself, then paints fins, tail and lit body.
 */
export function renderPond(layers, st, tokens, dpr, decor) {
  const { ctx, codeCanvas, mctx, cctx } = layers
  const { sheen: SHEEN } = KOI_LOOK
  const w = st.bounds.width, h = st.bounds.height
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  clear(mctx); clear(cctx)
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#fff'; cctx.fillStyle = tokens.accent
  const shapes = st.koi.slice().sort((a, b) => a.z - b.z).map(shapeOf)
  const sheenS = ((st.t * SHEEN.speed) % SHEEN.wrap) - SHEEN.startOffset
  for (const s of shapes) paintFish(mctx, cctx, s, sheenS)
  drawRipples(mctx, st)
  mctx.globalAlpha = 1
  ctx.globalAlpha = Math.min(1, tokens.ink * KOI_LOOK.inkGain)
  ctx.drawImage(codeCanvas, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mctx.canvas, 0, 0, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.drawImage(cctx.canvas, 0, 0, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.globalCompositeOperation = 'source-over'
  drawGlassShade(layers, decor, tokens, dpr)
  drawPellets(ctx, st, tokens, dpr)
  ctx.globalAlpha = 1
  drawPads(layers, decor, st.t, tokens, dpr)
  drawUndoRings(ctx, st, tokens, dpr)
}

/**
 * Soft shade under glass: a solid koi silhouette inside the quote rect (the glass blur erases sparse letters),
 * and slightly darker water under every glass rect. Call after the koi are composited onto `ctx`.
 */
export function drawGlassShade({ ctx, mctx, cctx, sctx }, decor, tokens, dpr) {
  const q = decor.quote, W = mctx.canvas.width, H = mctx.canvas.height
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (q) {
    const x = clamp(Math.floor(q.x), 0, W), y = clamp(Math.floor(q.y), 0, H), w = clamp(Math.ceil(q.w), 0, W - x), h = clamp(Math.ceil(q.h), 0, H - y)
    if (w > 0 && h > 0) {
      sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.globalAlpha = 1
      sctx.globalCompositeOperation = 'source-over'; sctx.clearRect(x, y, w, h)
      sctx.drawImage(mctx.canvas, x, y, w, h, x, y, w, h)
      sctx.globalCompositeOperation = 'source-in'; sctx.fillStyle = tokens.text; sctx.fillRect(x, y, w, h)
      sctx.globalCompositeOperation = 'source-atop'; sctx.drawImage(cctx.canvas, x, y, w, h, x, y, w, h)
      sctx.globalCompositeOperation = 'source-over'
      ctx.beginPath(); ctx.rect(q.x * dpr, q.y * dpr, q.w * dpr, q.h * dpr); ctx.clip()
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fillRect(q.x * dpr, q.y * dpr, q.w * dpr, q.h * dpr)
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = GLASS.silhouetteAlpha
      ctx.drawImage(sctx.canvas, x, y, w, h, x * dpr, y * dpr, w * dpr, h * dpr)
    }
  }
  ctx.restore()
  ctx.save()
  ctx.fillStyle = '#000'; ctx.globalAlpha = GLASS.layerAlpha
  for (const g of decor.glass) for (let i = 0; i < GLASS.layers; i++) { const m = GLASS.spreadPx - GLASS.stepPx * i; ctx.fillRect((g.x - m) * dpr, (g.y - m) * dpr, (g.w + 2 * m) * dpr, (g.h + 2 * m) * dpr) }
  ctx.restore()
  const { strength, featherPx, padPx } = HERO_DIM
  if (decor.hero.length) {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.globalAlpha = strength
    ctx.filter = `blur(${(featherPx / 2) * dpr}px)`
    for (const g of decor.hero) ctx.fillRect((g.x - padPx) * dpr, (g.y - padPx) * dpr, (g.w + 2 * padPx) * dpr, (g.h + 2 * padPx) * dpr)
    ctx.restore()
  }
}
