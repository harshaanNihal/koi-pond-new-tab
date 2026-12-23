import { LOOP } from '../config.js'

export const TAU = Math.PI * 2
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const lerp = (a, b, k) => a + (b - a) * k
export const smooth = (u) => u * u * (3 - 2 * u)
export const between = (rand, { min, spread }) => min + rand() * spread
export const angDiff = (a, b) => {
  let d = (b - a) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return d
}

/** True when (x, y) is strictly inside the bounds shrunk by `margin` on every side (negative margin grows them). */
export const inside = (b, x, y, margin = 0) => x > margin && x < b.width - margin && y > margin && y < b.height - margin

/** Signed distance from (px, py) to the rect {x, y, w, h} grown by `margin`: negative inside it. */
export function rectGap(rect, margin, px, py) {
  const gapX = Math.max(rect.x - margin - px, px - (rect.x + rect.w + margin)), gapY = Math.max(rect.y - margin - py, py - (rect.y + rect.h + margin))
  return gapX < 0 && gapY < 0 ? Math.max(gapX, gapY) : Math.hypot(Math.max(gapX, 0), Math.max(gapY, 0))
}
export const rectDistance = (rect, px, py) => Math.max(0, rectGap(rect, 0, px, py))

/**
 * The side of rect {x, y, w, h}, grown by `margin`, nearest to (x, y) when it lies inside: its distance and the unit
 * direction pointing out through it (left, right, top, bottom).
 */
export function nearestEdge(rect, margin, x, y) {
  const e = [
    [x - (rect.x - margin), -1, 0],
    [rect.x + rect.w + margin - x, 1, 0],
    [y - (rect.y - margin), 0, -1],
    [rect.y + rect.h + margin - y, 0, 1],
  ].sort((p, q) => p[0] - q[0])[0]
  return { d: e[0], dx: e[1], dy: e[2] }
}

/** `#rrggbb` as [r, g, b]; `fallback` (`#rrggbb`) when `c` is anything else. */
export function hexRgb(c, fallback) {
  const m = /^#?([0-9a-f]{6})$/i.exec((c || '').trim())
  const h = m ? m[1] : fallback.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
/** `rgba(...)` for colour [r, g, b]. With `scale`, the alpha is a * scale clamped to 0..1 and printed to 3 decimals. */
export const rgba = (c, a, scale) => `rgba(${c[0]},${c[1]},${c[2]},${scale === undefined ? a : clamp(a * scale, 0, 1).toFixed(3)})`
export const mix = (c, k) => c.map((v) => Math.round(v + (255 - v) * k))

export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, LOOP.dprCap)
