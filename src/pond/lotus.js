import { TAU, clamp, lerp, smooth as ease, rgba } from './util.js'
import { letteringFont } from './lettering.js'
import { LOTUS } from '../config.js'

const { lily: LILY, lettering: LOTUS_LETTERING, bud: BUD } = LOTUS
const STAMEN_SEED = 9
const LETTER_SEED_SHIFT = 5

// Petal outline: bezier control points as shares of the petal's length (x) and width (y), tip at (length, 0).
const PETAL_CURVE = { shoulderX: 0.2, shoulderY: 1.05, tipX: 0.8, tipY: 1.0 }
// Petal rings, outer first: n petals of length len and width wid (shares of the lotus radius), turned by off rad;
// warm: how far the petals shade from pink toward peach (0..1).
const LILY_RINGS = [
  { n: 6, len: 1.0, wid: 0.32, off: 0.0, warm: 0.0 },
  { n: 5, len: 0.6, wid: 0.27, off: 0.3, warm: 1.0 },
]
const LETTER_RINGS = [
  { n: 5, len: 1.25, wid: 0.2, off: 0.0 },
  { n: 4, len: 0.8, wid: 0.17, off: 0.45 },
]
const GLYPHS = '(){}<>/'
const BUD_PETALS = [[-0.62, 0.8], [0.62, 0.8], [0, 1]] // [angle, length share]; the last is the front petal
// Stamens: a seed-head spiral of dots, every 3rd one pink and the rest peach (LOTUS.stamenPeach). Spread, reach and radius are shares of the lotus radius.
const STAMENS = { count: 7, goldenAngle: 2.399, peachEvery: 3, angleJitter: 0.3, spreadXR: 0.095, reach: 2.2, radiusXR: 0.032 }
const RIB = { from: 0.1, to: 0.8 } // the line down each petal, as shares of its length

const unit = (v) => clamp(v, 0, 1)
const jitter = (i, s) => Math.sin(i * 12.9898 + s * 78.233) * 0.5 + Math.sin(i * 4.1 + s * 1.7) * 0.5 // deterministic, -1..1

function petalPath(ctx, len, wid) {
  const { shoulderX, shoulderY, tipX, tipY } = PETAL_CURVE
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(len * shoulderX, -wid * shoulderY, len * tipX, -wid * tipY, len, 0)
  ctx.bezierCurveTo(len * tipX, wid * tipY, len * shoulderX, wid * shoulderY, 0, 0)
  ctx.closePath()
}

function lily(ctx, { x, y, r, open, t, petalRgb, tipRgb }) {
  const tint = (c, a) => rgba(c, a, LILY.alphaScale)
  ctx.fillStyle = tint([0, 0, 0], LILY.shadow.alpha * open)
  ctx.beginPath(); ctx.ellipse(x, y + r * LILY.shadow.dropXR, r * open, r * LILY.shadow.squash * open, 0, 0, TAU); ctx.fill()
  LILY_RINGS.forEach((ring, ri) => {
    const grown = ease(unit(open * LILY.openGain - ri * LILY.ringStagger))
    if (grown <= 0) return
    for (let i = 0; i < ring.n; i++) {
      const base = (i / ring.n) * TAU + ring.off + jitter(i, ri) * LILY.angleJitter + Math.sin(t * LILY.swayRate + i + ri) * LILY.sway
      const len = r * ring.len * (1 + jitter(i, ri + 3) * LILY.lengthJitter) * lerp(LILY.startLength, 1, grown)
      const wid = r * ring.wid * lerp(LILY.startWidth, 1, grown)
      ctx.save()
      ctx.translate(x, y); ctx.rotate(base + (1 - grown) * LILY.unfurl)
      const gradient = ctx.createLinearGradient(0, 0, len, 0)
      gradient.addColorStop(0, tint(petalRgb, lerp(LILY.baseAlpha[0], LILY.baseAlpha[1], ring.warm)))
      gradient.addColorStop(lerp(LILY.midStop[0], LILY.midStop[1], ring.warm), tint(petalRgb, lerp(LILY.midAlpha[0], LILY.midAlpha[1], ring.warm)))
      gradient.addColorStop(1, tint(ring.warm > LILY.warmTipAbove ? LOTUS.peachTip : tipRgb, lerp(LILY.tipAlpha[0], LILY.tipAlpha[1], ring.warm)))
      ctx.globalAlpha = unit(grown * LILY.fillGrowth) * LILY.fillAlpha
      ctx.fillStyle = gradient
      petalPath(ctx, len, wid); ctx.fill()
      ctx.globalAlpha = unit(grown) * LILY.edgeAlpha
      ctx.strokeStyle = tint(tipRgb, LILY.edgeTint); ctx.lineWidth = LILY.lineWidthPx
      petalPath(ctx, len, wid); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(len * RIB.from, 0); ctx.lineTo(len * RIB.to, 0)
      ctx.strokeStyle = tint(petalRgb, LILY.ribAlpha); ctx.stroke()
      ctx.restore()
    }
  })
  const centreGrown = ease(unit(open * LILY.centre.gain - LILY.centre.delay))
  ctx.fillStyle = tint(petalRgb, LILY.centre.alpha * centreGrown)
  ctx.beginPath(); ctx.arc(x, y, r * LILY.centre.radiusXR, 0, TAU); ctx.fill()
  for (let i = 0; i < STAMENS.count; i++) {
    const a = i * STAMENS.goldenAngle + jitter(i, STAMEN_SEED) * STAMENS.angleJitter
    const d = r * STAMENS.spreadXR * Math.sqrt((i + 0.5) / STAMENS.count) * STAMENS.reach * centreGrown
    ctx.fillStyle = tint(i % STAMENS.peachEvery ? LOTUS.stamenPeach : petalRgb, LILY.stamenAlpha * centreGrown)
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * STAMENS.radiusXR, 0, TAU); ctx.fill()
  }
}

function lettering(ctx, { x, y, r, open, t, petalRgb, tipRgb, mono }) {
  const tint = (c, a) => rgba(c, a, LOTUS_LETTERING.alphaScale)
  ctx.save()
  ctx.font = letteringFont(mono)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  let glyphIndex = 0
  const put = (ch, gx, gy, ang, al, col) => {
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang + Math.PI / 2)
    ctx.globalAlpha = al; ctx.fillStyle = tint(col, 1); ctx.fillText(ch, 0, 0); ctx.restore()
  }
  LETTER_RINGS.forEach((ring, ri) => {
    const grown = ease(unit(open * LOTUS_LETTERING.openGain - ri * LOTUS_LETTERING.ringStagger))
    if (grown <= 0) return
    for (let i = 0; i < ring.n; i++) {
      const base = (i / ring.n) * TAU + ring.off + jitter(i, ri + LETTER_SEED_SHIFT) * LOTUS_LETTERING.angleJitter + Math.sin(t * LOTUS_LETTERING.swayRate + i) * LOTUS_LETTERING.sway
      const len = r * ring.len * lerp(LOTUS_LETTERING.startLength, 1, grown)
      const wid = r * ring.wid * lerp(LOTUS_LETTERING.startWidth, 1, grown)
      const cos = Math.cos(base), sin = Math.sin(base)
      const rows = ri === 0 ? LOTUS_LETTERING.outerRows : 1
      const alpha = unit(grown * LOTUS_LETTERING.alphaGrowth)
      ctx.save(); ctx.translate(x, y); ctx.rotate(base)
      ctx.globalAlpha = alpha; ctx.fillStyle = tint(petalRgb, LOTUS_LETTERING.outline.fillAlpha); ctx.strokeStyle = tint(petalRgb, LOTUS_LETTERING.outline.edgeAlpha); ctx.lineWidth = LOTUS_LETTERING.outline.widthPx
      petalPath(ctx, len, wid * LOTUS_LETTERING.outline.widthScale); ctx.fill(); ctx.stroke(); ctx.restore()
      for (let row = 0; row < rows; row++) {
        const u = LOTUS_LETTERING.glyphs.from + LOTUS_LETTERING.glyphs.span * (row + 0.5) / rows
        const halfWidth = Math.sin(Math.PI * Math.pow(u, LOTUS_LETTERING.glyphs.power)) * wid
        for (const side of [-1, 1]) {
          const px = u * len, py = side * halfWidth
          put(GLYPHS[(glyphIndex * LOTUS_LETTERING.glyphs.pickStep + row * LOTUS_LETTERING.glyphs.rowStep) % GLYPHS.length], x + px * cos - py * sin, y + px * sin + py * cos, base + side * LOTUS_LETTERING.glyphs.tilt * (1 - u), alpha * LOTUS_LETTERING.glyphs.alpha, petalRgb)
          glyphIndex++
        }
      }
      put(GLYPHS[(glyphIndex++) % GLYPHS.length], x + len * cos, y + len * sin, base, alpha, petalRgb)
    }
  })
  const centreGrown = ease(unit(open * LOTUS_LETTERING.centre.gain - LOTUS_LETTERING.centre.delay))
  ctx.globalAlpha = LOTUS_LETTERING.centre.alpha * centreGrown; ctx.fillStyle = tint(tipRgb, 1)
  ctx.fillText('*', x, y)
  ctx.restore()
}

/**
 * One closed lotus bud seen from above, drawn small and faint: a few pointed petals folded round a pale tip.
 * (x, y) is its centre, r its size, rot the way it points; pink and pale are [r, g, b], alpha scales every colour.
 */
export function drawBud(ctx, { x, y, r, rot, pink: petalRgb, pale: tipRgb, alpha = 1 }) {
  const tint = (c, a) => rgba(c, a, alpha)
  ctx.save()
  ctx.translate(x, y); ctx.rotate(rot)
  ctx.fillStyle = tint([0, 0, 0], BUD.shadow.alpha); ctx.beginPath(); ctx.ellipse(BUD.shadow.dx, r * BUD.shadow.dropXR, r * BUD.shadow.widthXR, r * BUD.shadow.heightXR, 0, 0, TAU); ctx.fill()
  BUD_PETALS.forEach(([a, k], i) => {
    ctx.save(); ctx.rotate(a * BUD.fold)
    ctx.fillStyle = tint(petalRgb, i === BUD_PETALS.length - 1 ? BUD.frontAlpha : BUD.sideAlpha)
    petalPath(ctx, r * BUD.lengthXR * k, r * BUD.widthXR); ctx.fill()
    ctx.strokeStyle = tint(tipRgb, BUD.edgeAlpha); ctx.lineWidth = BUD.lineWidthPx; petalPath(ctx, r * BUD.lengthXR * k, r * BUD.widthXR); ctx.stroke()
    ctx.restore()
  })
  ctx.fillStyle = tint(tipRgb, BUD.tip.alpha); ctx.beginPath(); ctx.arc(r * BUD.tip.atXR, 0, r * BUD.tip.radiusXR, 0, TAU); ctx.fill()
  ctx.restore()
}

/** Draw the pink lily, then the code-lettering lotus over it, at (x, y); r is already scaled by size. open 0..1; pink and pale are [r, g, b]. */
export function drawLotus(ctx, { x, y, r, open, t, pink, pale, mono }) {
  const o = { x, y, r, open: unit(open), t, petalRgb: pink, tipRgb: pale, mono }
  ctx.save()
  lily(ctx, o)
  lettering(ctx, o)
  ctx.restore()
}
