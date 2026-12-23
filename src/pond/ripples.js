import { TAU, between } from './util.js'
import { RIPPLES as RING, POINTER, FEED } from '../config.js'

const { stir: STIR } = POINTER
const MIN_POINTER_DT_MS = 1

export const ripple = (st, x, y, { radius, strength, durS = RING.durS, widthPx = RING.widthPx, delay = 0 }) => st.ripples.push({ x, y, age: -delay, durS, radius, strength, widthPx })

/** Alpha left at progress p (0..1) of a ring's life, before its strength. */
export const ringFade = (p) => Math.pow(1 - p, RING.fadePower)
/** Share of a ring's full radius reached at progress p (0..1). */
export const ringGrow = (p) => 1 - Math.pow(1 - p, RING.growPower)

export function stir(st, x, y) {
  const l = st.lastStir
  if (l && (st.t - l.t < STIR.minGapS || Math.hypot(x - l.x, y - l.y) < STIR.minMovePx)) return false
  st.lastStir = { x, y, t: st.t }
  ripple(st, x, y, STIR.ring)
  return true
}

/** The pointer moved to (x, y) at wall-clock `nowMs`: track its smoothed speed and stir the water. */
export function pointerMoved(st, x, y, nowMs) {
  const last = st.lastPointer
  const speed = last ? (Math.hypot(x - last.x, y - last.y) / Math.max(MIN_POINTER_DT_MS, nowMs - last.t)) * 1000 : 0
  st.pointer = { x, y, speed: st.pointer ? st.pointer.speed * (1 - POINTER.speedBlend) + speed * POINTER.speedBlend : speed }
  st.lastPointer = { x, y, t: nowMs }
  stir(st, x, y)
}

export function pointerLeft(st) {
  st.pointer = null
  st.lastPointer = null
}

export function fadePointer(st) {
  if (st.pointer) st.pointer.speed *= POINTER.decayPerFrame
}

export function feed(st, x, y) {
  const { rand } = st
  st.lastClick = st.t
  const n = Math.floor(between(rand, FEED.count))
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * FEED.scatterPx, d = rand() * TAU, sp = between(rand, FEED.driftPxS)
    st.pellets.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(d) * sp, vy: Math.sin(d) * sp, age: 0, delay: between(rand, FEED.pellet.landDelayS), landed: false })
  }
  FEED.rings.forEach(({ radius, strength, delayS }) => ripple(st, x, y, { radius, strength, durS: FEED.ringDurS, widthPx: FEED.ringWidthPx, delay: delayS }))
}
