// Adapted from DeepSeek Harness home-whale/code-fill.ts (MIT, © 2026 DeepSeek); see THIRD_PARTY_NOTICES.md.
import { between, pixelRatio } from './util.js'
import { LETTERING as LETTERS } from '../config.js'
const LCG = { seed: 0x9e3779b9, multiplier: 1664525, increment: 1013904223, modulus: 0x1_0000_0000 }

export const letteringFont = (family) => `${LETTERS.weight} ${LETTERS.fontPx}px ${family}`

/**
 * Fill `canvas` (sized to its CSS box, DPR capped) with seeded rows of phrases.
 * Some words come from `personal` (the user's name and todos), when there are any.
 * @returns the device-pixel ratio used, so callers can map CSS px to bitmap px.
 */
export function renderLettering(canvas, { phrases, personal = [], fontFamily, ink }) {
  const ctx = canvas.getContext('2d')
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const fontSize = LETTERS.fontPx
  const dpr = pixelRatio()
  canvas.width = Math.ceil(width * dpr)
  canvas.height = Math.ceil(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = ink
  ctx.font = letteringFont(fontFamily)
  ctx.textBaseline = 'middle'

  let seed = LCG.seed
  const random = () => {
    seed = (Math.imul(seed, LCG.multiplier) + LCG.increment) >>> 0
    return seed / LCG.modulus
  }
  const widths = new Map()
  const measure = (text) => {
    if (!widths.has(text)) widths.set(text, ctx.measureText(text).width)
    return widths.get(text)
  }

  for (let y = fontSize; y < height; y += fontSize * LETTERS.lineHeight) {
    for (let x = -random() * fontSize * LETTERS.startShift; x < width;) {
      // Always draw the same random numbers, so adding or editing a todo doesn't reshuffle every row.
      const mine = random() < LETTERS.userShare
      const pool = mine && personal.length ? personal : phrases
      const text = pool[Math.floor(random() * pool.length)]
      ctx.globalAlpha = between(random, LETTERS.alpha)
      ctx.fillText(text, x, y)
      x += measure(text) + fontSize * between(random, LETTERS.gap)
    }
  }
  ctx.globalAlpha = 1
  return dpr
}
