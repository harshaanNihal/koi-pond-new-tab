//   f.trip = null
//          | { kind: 'arriving', hold }                the morning swim-in; hold = stagger left before it starts
//          | { kind: 'entering', angle }               a new todo's fish swims in from outside
//          | { kind: 'leaving', why, phase, t, v, angle, undoUntil, removeAt }
//                                                      why 'done' | 'deleted'; phase 'drift' -> 'burst' (-> 'parked' once a deleted fish is clear of the screen)
//          | { kind: 'returning', t }                  Undo: the deleted fish turns round and swims back in one arc
// A new trip replaces the old one, so a fish is never half of two.
import { makeFish, pickVariety } from './fish.js'
import { TAU, between, clamp, angDiff, inside, nearestEdge } from './util.js'
import { ripple } from './ripples.js'
import { UI, KOI, TODO_FISH } from '../config.js'

const { leave: LEAVE, returnArc: RETURN, enter: ENTER, undo: UNDO } = TODO_FISH
const UNDO_S = UI.undoMs / 1000
const REMOVE_AFTER_S = UNDO_S + TODO_FISH.removeGraceS

const smallFish = (rand, i, o) => makeFish(rand, { L: TODO_FISH.lengthPx - (i % TODO_FISH.sizeSteps) * TODO_FISH.sizeStepPx, z: between(rand, TODO_FISH.depth), variety: pickVariety(rand), small: true, ...o })

function exitFor(b, x, y) {
  const e = nearestEdge({ x: 0, y: 0, w: b.width, h: b.height }, 0, x, y)
  return { d: e.d, a: Math.atan2(e.dy, e.dx) }
}

const offscreen = (f, b) => f.nodes.every((n) => !inside(b, n.x, n.y, -LEAVE.edgeSlackPx))

export const isLeaving = (f) => f.trip?.kind === 'leaving'
export const undoOpen = (st, f) => isLeaving(f) && f.trip.why === 'deleted' && st.t < f.trip.undoUntil

function beginLeave(st, f, why) {
  const trip = { kind: 'leaving', why, phase: 'drift', t: 0, v: 0, angle: exitFor(st.bounds, f.x, f.y).a }
  if (why === 'deleted') Object.assign(trip, { undoUntil: st.t + UNDO_S, removeAt: st.t + REMOVE_AFTER_S })
  f.trip = trip
  f.rest = null
  if (why === 'done') { f.depthTarget = 1; f.undoRing = 0; ripple(st, f.x, f.y, TODO_FISH.doneRing) } // ticked while returning: the Undo ring goes with the undo
}

function beginReturn(st, f) {
  const { rand, bounds: { width: W, height: H } } = st
  const cx = W / 2 - f.x, cy = H / 2 - f.y, d = Math.hypot(cx, cy) || 1, inset = Math.max(0, -Math.min(f.x, W - f.x, f.y, H - f.y)) + UNDO.insetXL * f.L + UNDO.insetPx
  f.speed = Math.max(f.speed, UNDO.momentum * f.trip.v, UNDO.minSpeedPxS)
  f.trip = { kind: 'returning', t: 0 }
  f.wp = { x: f.x + (cx / d) * inset + (rand() - 0.5) * UNDO.aimJitterPx, y: f.y + (cy / d) * inset + (rand() - 0.5) * UNDO.aimJitterPx }
  f.waypointLeft = UNDO.waypointS
}

export const isArriving = (f) => f.trip?.kind === 'arriving'
export const beginArrival = (f, hold) => { f.trip = { kind: 'arriving', hold } }
/** An arriving fish sits out its stagger before it starts; true (and counts down) while it still does. */
export function holdArrival(f, dt) {
  if (!isArriving(f) || !(f.trip.hold > 0)) return false
  f.trip.hold -= dt
  return true
}

const beginEnter = (f, angle) => { f.trip = { kind: 'entering', angle } }

/**
 * A leaving, returning or entering fish overrides the steering outright (dx, dy, cap) and, when it sets the pace itself,
 * the speed and blend `move` uses (targetSpeed, blend). A trip that ends this step leaves the fish to move as a free swimmer.
 */
export function stepTrip(s) {
  const { st, f, dt } = s, trip = f.trip
  if (trip?.kind === 'leaving') {
    trip.t += dt
    if (trip.phase === 'drift' && trip.t >= (trip.why === 'done' ? LEAVE.doneBurstDelayS : 0)) {
      trip.phase = 'burst'
      if (trip.why === 'done') f.flash = 1
      trip.v = clamp(Math.max(LEAVE.burstCruiseX * s.cruise, (Math.max(0, exitFor(st.bounds, f.x, f.y).d) + f.L) / (trip.why === 'deleted' ? LEAVE.deleteExitS : LEAVE.doneExitS)), 0, LEAVE.maxPxS)
    }
    if (trip.why === 'deleted' && trip.phase === 'burst' && offscreen(f, st.bounds)) trip.phase = 'parked'
    s.targetSpeed = trip.phase === 'parked' ? 0 : trip.phase === 'burst' ? trip.v : LEAVE.idleCruiseX * s.cruise
    s.dx = Math.cos(trip.angle); s.dy = Math.sin(trip.angle); s.turnCapRad = LEAVE.turnCapRad
    s.hardCap = true; s.blend = KOI.speedBlendPerS.leaving
  } else if (trip?.kind === 'returning') {
    trip.t += dt
    s.dx = f.wp.x - f.x; s.dy = f.wp.y - f.y; s.turnCapRad = RETURN.turnCapRad
    if (trip.t > RETURN.minS && Math.abs(angDiff(f.heading, Math.atan2(s.dy, s.dx))) < RETURN.headingTolRad && inside(st.bounds, f.x, f.y, RETURN.edgeXL * f.L)) {
      f.trip = null; ripple(st, f.x, f.y, RETURN.ring)
    } else {
      s.targetSpeed = s.cruise * (inside(st.bounds, f.x, f.y) ? RETURN.onscreenSpeedX : RETURN.offscreenSpeedX)
      s.hardCap = true; s.blend ??= KOI.speedBlendPerS.returning
    }
  } else if (trip?.kind === 'entering') {
    s.dx = Math.cos(trip.angle); s.dy = Math.sin(trip.angle); s.turnCapRad = ENTER.turnCapRad
    if (inside(st.bounds, f.x, f.y)) { f.trip = null; ripple(st, f.x, f.y, ENTER.ring) }
    else s.cruise *= ENTER.speedX
  }
}

export function leftThePond(st, f) {
  const trip = f.trip
  if (trip?.kind !== 'leaving' || trip.phase === 'drift') return false
  return trip.why === 'deleted' ? st.t >= trip.removeAt : trip.t > LEAVE.giveUpS || offscreen(f, st.bounds)
}

/**
 * One small fish per not-done todo. Done: glint and leave. Deleted: leave quietly.
 * `initial` (first sync, or reduced motion): fish appear in place, gone ones vanish, no ripples are left.
 */
export function syncDay(st, todos, { initial = false } = {}) {
  const { rand, bounds: b } = st, W = b.width, H = b.height
  const by = new Map(todos.map((t) => [t.id, t]))
  if (initial) {
    st.koi = st.koi.filter((f) => !f.small || (by.has(f.todoId) && !by.get(f.todoId).done))
    st.ripples = []
  }
  for (const f of st.koi) {
    if (!f.small || isLeaving(f)) continue
    const t = by.get(f.todoId)
    if (!t || t.done) beginLeave(st, f, t ? 'done' : 'deleted')
  }
  for (const f of st.koi) {
    if (!undoOpen(st, f)) continue
    const t = by.get(f.todoId)
    if (t && !t.done) beginReturn(st, f)
  }
  const active = st.koi.filter((f) => f.small && !isLeaving(f))
  const have = new Set(active.map((f) => f.todoId))
  for (const t of todos) {
    if (t.done || have.has(t.id) || active.length >= TODO_FISH.maxSmall) continue
    const px = W * between(rand, TODO_FISH.spawn), py = H * between(rand, TODO_FISH.spawn)
    let f
    if (initial) f = smallFish(rand, active.length, { x: px, y: py, heading: rand() * TAU })
    else {
      const e = exitFor(b, px, py), a = e.a + Math.PI
      f = smallFish(rand, active.length, { x: px + Math.cos(e.a) * (e.d + ENTER.startOutsidePx), y: py + Math.sin(e.a) * (e.d + ENTER.startOutsidePx), heading: a })
      beginEnter(f, a)
    }
    f.todoId = t.id
    st.koi.push(f); active.push(f)
  }
}
