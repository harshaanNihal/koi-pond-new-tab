import { N, cruiseSpeed, makeFish } from './fish.js'
import { TAU, clamp, lerp, angDiff, between, nearestEdge, inside, rectGap } from './util.js'
import { ripple } from './ripples.js'
import { isLeaving, isArriving, beginArrival, holdArrival, undoOpen, stepTrip, leftThePond } from './todo-fish.js'
import { KOI, FEED, POINTER, REST, CALM, ARRIVAL, TODO_FISH } from '../config.js'

const { steering: STEER, separation: SEP, waypoint: WAYPOINT } = KOI
const { startle: STARTLE, curious: CURIOUS } = POINTER
const EDGES = 4 // left, top, right, bottom: the slots an arriving fish can take
const MIN_PULL_DIST_PX = 1

export function createPond(rand, bounds) {
  const { width: W, height: H } = bounds
  // lastClick starts at -Infinity: no click yet, so every "time since the click" test passes.
  const st = {
    rand, bounds: { width: W, height: H }, t: 0, koi: [], pellets: [], ripples: [],
    pointer: null, lastPointer: null, lastStir: null, lastClick: -Infinity, calm: null, calmWeight: 0, calmRect: null, shade: [],
  }
  const { start } = KOI
  KOI.big.forEach(({ lengthPx: L, variety }, i) => {
    st.koi.push(makeFish(rand, { L, x: W * between(rand, { min: start.x.min + start.x.step * i, spread: start.x.spread }), y: H * between(rand, start.y), heading: rand() * TAU, z: between(rand, start.depth), variety }))
  })
  return st
}

export function resizePond(st, bounds) {
  st.bounds = { width: bounds.width, height: bounds.height }
}

/** Focus calm: the rect {x, y, w, h} of the todo panel while the user types in it, null when done. */
export function setCalm(st, rect) {
  if (!rect) st.calm = null
  else if (!st.calm) st.calm = { rect, since: st.t }
  else st.calm.rect = rect
}

export function startArrival(st) {
  const { rand } = st
  const { width: W, height: H } = st.bounds
  const fish = st.koi.filter((f) => !isLeaving(f))
  const perEdge = Math.ceil(fish.length / EDGES), firstEdge = Math.floor(rand() * EDGES)
  const sweepAngle = rand() * TAU, sweepR = Math.sqrt(rand()) * ARRIVAL.sweepRadiusXW * W
  const sweep = { x: W / 2 + Math.cos(sweepAngle) * sweepR, y: H / 2 + Math.sin(sweepAngle) * sweepR }
  const { slot } = ARRIVAL
  fish.forEach((f, i) => {
    const edge = (firstEdge + i) % EDGES, along = slot.from + slot.span * ((Math.floor(i / EDGES) + slot.jitter.min + slot.jitter.spread * rand()) / perEdge)
    const v = cruiseSpeed(f.L) * f.temperament * ARRIVAL.speedX, stagger = between(rand, ARRIVAL.staggerS), out = ARRIVAL.startOutsidePx
    const x = edge === 0 ? -out : edge === 2 ? W + out : along * W, y = edge === 1 ? -out : edge === 3 ? H + out : along * H
    const h = Math.atan2(sweep.y - y, sweep.x - x)
    Object.assign(f, { rest: null, x, y, heading: h, speed: v, bursting: true, timer: ARRIVAL.burstS, beat: ARRIVAL.beat, wp: { x: sweep.x, y: sweep.y }, waypointLeft: ARRIVAL.waypointS, wander: 0, hist: [], target: null, startle: 0 })
    beginArrival(f, stagger)
    for (let k = 0; k < N; k++) { f.nodes[k].x = x - Math.cos(h) * f.seg * k; f.nodes[k].y = y - Math.sin(h) * f.seg * k }
  })
}

const distTo = (f, p) => Math.hypot(p.x - f.x, p.y - f.y)
const edible = (p) => p.landed && p.age < FEED.pellet.edibleS && !p.eaten
const isAway = (f, calmWeight) => !!f.trip || f.startle > 0 || calmWeight > 0
const freeSwimmer = (f) => !f.trip || isArriving(f)

function pickWaypoint(st, f) {
  const { rand, bounds: b, koi } = st
  const old = f.hist[0] || f
  const calmRect = st.calm?.rect
  let best = null, bestScore = -Infinity
  for (let i = 0; i < (calmRect ? WAYPOINT.candidatesCalm : WAYPOINT.candidates); i++) {
    const c = { x: b.width * between(rand, WAYPOINT.area), y: b.height * between(rand, WAYPOINT.area) }
    if (calmRect && rectGap(calmRect, CALM.keepOutXL * f.L, c.x, c.y) < 0) continue
    let near = Infinity
    for (const o of koi) if (o !== f && !isLeaving(o)) near = Math.min(near, Math.hypot(o.x - c.x, o.y - c.y))
    const score = Math.min(near, WAYPOINT.crowdCapPx) + WAYPOINT.pastWeight * Math.hypot(old.x - c.x, old.y - c.y) + WAYPOINT.hereWeight * Math.hypot(f.x - c.x, f.y - c.y) + WAYPOINT.centreWeight * Math.hypot(c.x - b.width / 2, c.y - b.height / 2) + rand() * WAYPOINT.noisePx +
      (calmRect ? WAYPOINT.calmWeight * Math.hypot(c.x - calmRect.x - calmRect.w / 2, c.y - calmRect.y - calmRect.h / 2) : 0)
    if (score > bestScore) { bestScore = score; best = c }
  }
  if (!best) best = { x: b.width / 2, y: b.height / 2 }
  f.wp = best; f.waypointLeft = between(rand, WAYPOINT.lifeS)
}

function agePellets(st, dt) {
  for (const p of st.pellets) {
    p.age += dt
    if (!p.landed && p.age >= p.delay) { p.landed = true; ripple(st, p.x, p.y, FEED.pellet.landRing) }
    if (p.landed) { p.x += p.vx * dt; p.y += p.vy * dt }
  }
  st.pellets = st.pellets.filter((p) => p.age < FEED.pellet.lifeS && !p.eaten)
  for (const r of st.ripples) r.age += dt
  st.ripples = st.ripples.filter((r) => r.age < r.durS)
}

// The panel calm eases in and out; the rect lingers after calm ends so the koi can still be pushed off it as it fades.
function easeCalm(st, dt) {
  st.calmWeight = clamp(st.calmWeight + (st.calm ? dt : -dt) / CALM.fadeS, 0, 1)
  const rect = st.calm?.rect || st.calmRect
  if (st.calm) st.calmRect = st.calm.rect
  return { weight: st.calmWeight, rect }
}

function claimPellets(st, calmWeight) {
  const claims = new Map()
  if (!st.pellets.length) return claims
  const free = []
  for (const f of st.koi) if (!isAway(f, calmWeight)) { if (f.target && edible(f.target)) claims.set(f.target, f); else free.push(f) }
  for (const p of st.pellets) {
    if (!edible(p) || !free.length) continue
    const d = (f) => distTo(f, p), current = claims.get(p)
    let nearest = 0
    free.forEach((f, i) => { if (d(f) < d(free[nearest])) nearest = i })
    if (current && !(d(free[nearest]) < FEED.takeoverRatio * d(current))) continue
    if (current) { current.target = null; free.push(current) }
    const [f] = free.splice(nearest, 1)
    f.target = p; claims.set(p, f)
  }
  return claims
}

function tickTimers(s) {
  const { st, f, dt } = s
  const { rand } = st
  f.timer -= dt
  if (f.timer <= 0) { f.bursting = !f.bursting; f.timer = f.bursting ? between(rand, KOI.burstS) : between(rand, KOI.glideS) }
  f.zTimer -= dt
  if (f.zTimer <= 0) { f.depthTarget = rand(); f.zTimer = between(rand, KOI.depthRetargetS) }
  f.startle = Math.max(0, f.startle - dt)
  f.undoRing = clamp(f.undoRing + (undoOpen(st, f) || f.trip?.kind === 'returning' ? TODO_FISH.undoRing.risePerS : -TODO_FISH.undoRing.fadePerS) * dt, 0, 1)
  f.flash = Math.max(0, f.flash - KOI.flashFadePerS * dt)
  if (!st.pointer || f.startle > 0) f.engaged = false
  s.speedX = f.bursting ? KOI.burstSpeedX : KOI.glideSpeedX
}

function chooseTarget(s) {
  const { st, f, calmWeight, claims } = s
  const previous = f.target
  if (isAway(f, calmWeight)) f.target = null
  else {
    let best = null
    for (const p of st.pellets) if (edible(p) && (claims.get(p) ?? f) === f && (!best || distTo(f, p) < distTo(f, best))) best = p
    if (!(f.target && edible(f.target))) f.target = best
    else if (best && distTo(f, best) < FEED.takeoverRatio * distTo(f, f.target)) f.target = best
  }
  if (previous && previous !== f.target && claims.get(previous) === f) claims.delete(previous)
  if (f.target) claims.set(f.target, f)
}

function startleFromPointer({ st, f, chasing }) {
  const ptr = st.pointer
  if (ptr && !isLeaving(f) && !chasing && st.t - st.lastClick > STARTLE.afterClickS && ptr.speed > STARTLE.pointerPxS && Math.hypot(ptr.x - f.x, ptr.y - f.y) < STARTLE.radiusXL * f.L) {
    f.startle = STARTLE.durS; f.fleeFrom = { x: ptr.x, y: ptr.y }
  }
}

function roam(s) {
  const { st, f, dt } = s
  const { rand } = st
  f.histT -= dt
  if (f.histT <= 0) { f.histT = KOI.history.everyS; f.hist.push({ x: f.x, y: f.y }); if (f.hist.length > KOI.history.keep) f.hist.shift() }
  f.waypointLeft -= dt
  const calmStart = st.calm ? st.calm.since : null
  if (f.calmSince !== calmStart) { f.calmSince = calmStart; f.wp = null }
  if (!f.wp || f.waypointLeft <= 0 || Math.hypot(f.wp.x - f.x, f.wp.y - f.y) < WAYPOINT.reachXL * f.L) { if (isArriving(f)) f.trip = null; pickWaypoint(st, f) }
  f.wander = clamp(f.wander + (-STEER.wander.decayPerS * f.wander + (rand() - 0.5) * STEER.wander.noisePerS) * dt, -STEER.wander.max, STEER.wander.max)
  const wanderAngle = Math.atan2(f.wp.y - f.y, f.wp.x - f.x) + f.wander
  const roamPull = isArriving(f) ? STEER.arrivePull : STEER.roamPull
  const roamWeight = f.rest && f.rest.phase !== 'depart' ? 0 : roamPull
  s.dx = Math.cos(f.heading) + roamWeight * Math.cos(wanderAngle)
  s.dy = Math.sin(f.heading) + roamWeight * Math.sin(wanderAngle)
  if (isArriving(f)) s.speedX = lerp(ARRIVAL.cruiseSpeedX.near, ARRIVAL.cruiseSpeedX.far, clamp(Math.hypot(f.wp.x - f.x, f.wp.y - f.y) / ARRIVAL.cruiseRampPx, 0, 1))
}

function steerToFood(s) {
  const { f } = s
  if (!s.chasing) return
  const d = distTo(f, f.target) || 1
  s.dx += (FEED.chasePull * (f.target.x - f.x)) / d; s.dy += (FEED.chasePull * (f.target.y - f.y)) / d
  s.turnCapRad = lerp(FEED.chaseTurnCapRad.far, FEED.chaseTurnCapRad.near, s.closing)
  s.hardCap = true
  s.speedX = lerp(FEED.chaseSpeedX.far, FEED.chaseSpeedX.near, s.closing)
}

function fleeOrCurious(s) {
  const { st, f, calmWeight, calmRect } = s
  const ptr = st.pointer
  if (f.startle > 0 && f.fleeFrom) {
    const fx = f.x - f.fleeFrom.x, fy = f.y - f.fleeFrom.y, d = Math.hypot(fx, fy) || 1
    const w = STARTLE.fleePull * (f.startle / STARTLE.durS)
    s.dx += (w * fx) / d; s.dy += (w * fy) / d
    s.turnCapRad = STARTLE.turnCapRad
    s.speedX = STARTLE.speedX; s.blend = KOI.speedBlendPerS.startled
  } else if (ptr && !s.chasing && !isLeaving(f) && !(calmWeight > 0 && rectGap(calmRect, CALM.keepOutXL * f.L, f.x, f.y) < 0)) {
    const px = ptr.x - f.x, py = ptr.y - f.y, d = Math.hypot(px, py)
    const ahead = Math.cos(angDiff(f.heading, Math.atan2(py, px))) > CURIOUS.aheadCos
    if (!f.engaged && d < f.notice && (ahead || d < CURIOUS.behindNoticeShare * f.notice)) f.engaged = true
    else if (f.engaged && d > CURIOUS.loseNoticeShare * f.notice) f.engaged = false
    if (f.engaged && d > MIN_PULL_DIST_PX) {
      const k = clamp(1 - d / (f.L * CURIOUS.tangentXL), 0, 1)
      const a = Math.atan2(py, px) + f.circle * k * (Math.PI / 2)
      const w = lerp(CURIOUS.pull.far, CURIOUS.pull.near, clamp(1 - d / (CURIOUS.pullRangeShare * f.notice), 0, 1))
      s.dx += w * Math.cos(a); s.dy += w * Math.sin(a)
      s.turnCapRad = CURIOUS.turnCapRad; s.speedX = lerp(CURIOUS.speedX.near, CURIOUS.speedX.far, clamp((d - CURIOUS.speedRampFromXL * f.L) / f.L, 0, 1))
    }
  }
}

function pushFromPanel(s) {
  const { f, calmWeight, calmRect } = s, L = f.L
  if (!(calmWeight > 0 && !isLeaving(f) && f.trip?.kind !== 'entering')) return
  const d = rectGap(calmRect, CALM.keepOutXL * L, f.x, f.y)
  f.calmPush = 0
  if (d < CALM.pushZoneXL * L) {
    let awayX = f.x - calmRect.x - calmRect.w / 2, awayY = f.y - calmRect.y - calmRect.h / 2
    if (d < 0) {
      const edge = nearestEdge(calmRect, CALM.keepOutXL * L, f.x, f.y)
      awayX = edge.dx; awayY = edge.dy
    }
    const len = Math.hypot(awayX, awayY) || 1
    f.calmPush = Math.min(CALM.maxPush, 1 - d / (CALM.pushZoneXL * L))
    const w = CALM.pushPull * calmWeight * f.calmPush
    s.dx += (w * awayX) / len; s.dy += (w * awayY) / len
    if (!s.chasing && s.turnCapRad < CALM.minTurnCapRad) s.turnCapRad = CALM.minTurnCapRad
  }
}

const startRestCooldown = (f, rand) => { f.restT = between(rand, REST.cooldownS) }
const endRest = (f, rand) => { f.rest = null; startRestCooldown(f, rand) }
const within = (spot, x, y, k) => (spot.w ? x > spot.x && x < spot.x + spot.w && y > spot.y && y < spot.y + spot.h : Math.hypot(x - spot.x, y - spot.y) < spot.r * k)

function pickRest(st, f) {
  const { rand } = st
  const spot = st.shade[Math.floor(rand() * st.shade.length)], life = between(rand, REST.lifeS)
  if (spot.w) {
    const ix = Math.min(REST.rectInsetXL * f.L, spot.w / 2 - 1), iy = Math.min(REST.rectInsetXL * f.L, spot.h / 2 - 1)
    return { spot, phase: 'seek', offsetX: ix + rand() * (spot.w - 2 * ix) - spot.w / 2, offsetY: iy + rand() * (spot.h - 2 * iy) - spot.h / 2, t: 0, life }
  }
  const d = REST.padDepth.min * spot.r + rand() * REST.padDepth.spread * spot.r
  return { spot, phase: 'seek', offsetX: -Math.cos(spot.out) * d, offsetY: -Math.sin(spot.out) * d, heading: spot.out + Math.PI, t: 0, life }
}

function rest(s) {
  const { st, f, dt, calmWeight } = s, L = f.L
  const { rand } = st
  const busy = s.chasing || f.startle > 0 || f.engaged || f.trip || calmWeight > 0 || st.pellets.length > 0
  if (f.rest && busy) endRest(f, rand)
  else if (!f.rest && st.shade.length && !busy) {
    if (f.restT == null) f.restT = between(rand, REST.firstWaitS)
    if ((f.restT -= dt) <= 0) {
      startRestCooldown(f, rand)
      if (rand() < REST.chance && st.koi.filter((k) => k.rest).length < REST.maxResting) f.rest = pickRest(st, f)
    }
  }
  if (f.rest) {
    const r = f.rest, spot = r.spot, centreX = spot.w ? spot.x + spot.w / 2 : spot.x, centreY = spot.w ? spot.y + spot.h / 2 : spot.y
    const goalX = centreX + r.offsetX, goalY = centreY + r.offsetY, inShade = within(spot, f.x, f.y, REST.shadeCoreK), d = Math.hypot(goalX - f.x, goalY - f.y) || 1
    r.t += dt
    if (r.phase === 'seek') {
      s.dx += (REST.seekPull * (goalX - f.x)) / d; s.dy += (REST.seekPull * (goalY - f.y)) / d; s.turnCapRad = Math.max(s.turnCapRad, REST.seekMinTurnCapRad)
      if (d < REST.settleDistXL * L || (inShade && r.t > REST.seekMinS)) { r.phase = 'settle'; r.t = 0 }
      else if (r.t > REST.seekGiveUpS) endRest(f, rand)
    } else if (r.phase === 'settle') {
      if (!within(spot, f.x, f.y, 1)) { r.phase = 'seek'; r.t = 0 }
      const w = inShade ? REST.settlePullIn : REST.settlePullOut
      s.dx += (w * (goalX - f.x)) / d; s.dy += (w * (goalY - f.y)) / d
      if (r.heading !== undefined && inShade) { s.dx += REST.headingPull * Math.cos(r.heading); s.dy += REST.headingPull * Math.sin(r.heading) }
      if ((r.life -= dt) <= 0) { r.phase = 'depart'; r.t = 0 }
    } else {
      const awayX = f.x - centreX, awayY = f.y - centreY, len = Math.hypot(awayX, awayY) || 1
      s.dx += (REST.departPull * awayX) / len; s.dy += (REST.departPull * awayY) / len
      if (!within(spot, f.x, f.y, 1) || r.t > REST.departGiveUpS) endRest(f, rand)
    }
  }
  s.settled = f.rest?.phase === 'settle'
  if (f.rest) s.speedX = REST.speedX[f.rest.phase]
}

function separate(s) {
  const { st, f, chasing } = s, L = f.L
  for (const o of freeSwimmer(f) ? st.koi : []) {
    if (o === f || o.small !== f.small) continue
    if ((o.rest?.phase === 'settle') !== s.settled) continue
    const depthOverlap = Math.max(0, 1 - Math.abs(o.z - f.z) * SEP.depthScale)
    let nearestDist = Infinity, nearestNode = null
    for (let i = 0; i < N; i += SEP.nodeStride) { const d = Math.hypot(o.nodes[i].x - f.x, o.nodes[i].y - f.y); if (d < nearestDist) { nearestDist = d; nearestNode = o.nodes[i] } }
    const range = (chasing ? SEP.chasingRangeXL : SEP.rangeXL) * L
    if (nearestDist < range && depthOverlap > 0) {
      const w = (isArriving(f) ? SEP.arrivingPush : SEP.push) * (1 - nearestDist / range) * depthOverlap
      s.dx += (w * (f.x - nearestNode.x)) / (nearestDist || 1); s.dy += (w * (f.y - nearestNode.y)) / (nearestDist || 1)
    }
    if (Math.hypot(o.x - f.x, o.y - f.y) < SEP.alignRangeXL * L) { s.dx += SEP.alignPull * Math.cos(o.heading); s.dy += SEP.alignPull * Math.sin(o.heading) }
  }
}

function pullIntoPond(s) {
  const { st: { bounds }, f } = s
  if (freeSwimmer(f) && !inside(bounds, f.x, f.y, -KOI.bounds.slackXL * f.L)) {
    const toX = bounds.width / 2 - f.x, toY = bounds.height / 2 - f.y, d = Math.hypot(toX, toY) || 1
    s.dx += (KOI.bounds.pull * toX) / d; s.dy += (KOI.bounds.pull * toY) / d
  }
}

// Turn toward the steering vector, at most `s.turnCapRad` rad/s (less when cruising slowly), and track the turn rate for banking.
function turn(s) {
  const { f, dt } = s
  const maxTurn = dt * (s.hardCap ? s.turnCapRad : Math.min(s.turnCapRad, (KOI.turnLengthsPerS * Math.max(f.speed, cruiseSpeed(f.L))) / f.L))
  const da = clamp(angDiff(f.heading, Math.atan2(s.dy, s.dx)), -maxTurn, maxTurn)
  f.heading += da
  f.turnRate += (da / dt - f.turnRate) * KOI.turnRateBlend
}

function move(s) {
  const { f, dt, chasing } = s
  const calmed = s.calmWeight > 0 && !chasing && !isLeaving(f) && f.startle <= 0
  const targetSpeed = s.targetSpeed ?? s.cruise * (calmed ? s.speedX + (CALM.speedBaseX + CALM.speedPushX * f.calmPush - s.speedX) * Math.min(1, CALM.speedBlendPerS * s.calmWeight) : s.speedX)
  const blend = KOI.speedBlendPerS
  f.speed += (targetSpeed - f.speed) * Math.min(1, (s.blend ?? (targetSpeed > f.speed ? blend.speedingUp : blend.slowingDown)) * dt)
  const leaveBurst = isLeaving(f) && f.trip.phase !== 'drift'
  const swimming = (f.bursting && !s.settled) || f.rest?.phase === 'seek' || isArriving(f) || chasing || f.startle > 0 || leaveBurst
  const beatTarget = calmed && f.calmPush > 1 ? 1 : swimming ? 1 - (calmed ? s.calmWeight : 0) : 0
  f.beat += (beatTarget - f.beat) * Math.min(1, KOI.beatBlendPerS * dt)
  f.phase += dt * (KOI.stroke.idleRate + f.beat * (KOI.stroke.beatRate + f.speed / KOI.stroke.speedDivisor))
  f.finPhase += KOI.finRate * dt
  f.x += Math.cos(f.heading) * f.speed * dt
  f.y += Math.sin(f.heading) * f.speed * dt
  f.z += ((chasing ? KOI.depth.chasing : s.settled ? KOI.depth.resting : f.depthTarget) - f.z) * Math.min(1, (isLeaving(f) && f.trip.why === 'done' ? KOI.depth.doneBlendPerS : KOI.depth.blendPerS) * dt)
}

function dragBody({ f }) {
  f.nodes[0].x = f.x; f.nodes[0].y = f.y
  let prev = f.heading + Math.PI
  for (let i = 1; i < N; i++) {
    const a = f.nodes[i - 1], b = f.nodes[i]
    const d = prev + clamp(angDiff(prev, Math.atan2(b.y - a.y, b.x - a.x)), -KOI.maxBendPerNode, KOI.maxBendPerNode)
    b.x = a.x + Math.cos(d) * f.seg; b.y = a.y + Math.sin(d) * f.seg
    prev = d
  }
}

function eatOrRemove({ st, f }, gone) {
  if (leftThePond(st, f)) gone.push(f)
  if (f.target && distTo(f, f.target) < FEED.eatXL * f.L + FEED.eatPx) {
    f.target.eaten = true; f.flash = 1; ripple(st, f.x, f.y, FEED.eatRing); f.target = null
  }
}

export function step(st, dt) {
  if (!(dt > 0)) return
  const gone = []
  st.t += dt
  agePellets(st, dt)
  const calm = easeCalm(st, dt)
  const claims = claimPellets(st, calm.weight)
  for (const f of st.koi) {
    if (holdArrival(f, dt)) continue
    const s = { st, f, dt, calmWeight: calm.weight, calmRect: calm.rect, claims, cruise: cruiseSpeed(f.L) * f.temperament, dx: 0, dy: 0, turnCapRad: STEER.baseTurnCapRad, hardCap: false, speedX: 0, targetSpeed: undefined, blend: undefined, settled: false }
    // Each phase writes what it wants into s: the steering (dx, dy), the turn limit (turnCapRad; hardCap when it is not eased by speed),
    // and the pace (speedX of cruise, or targetSpeed outright, and blend). Order matters: rest runs before separate (separate
    // reads s.settled); stepTrip runs after every additive term because it overwrites dx/dy.
    tickTimers(s)
    chooseTarget(s)
    s.chasing = !!f.target
    s.closing = f.target ? clamp(1 - distTo(f, f.target) / FEED.closingPx, 0, 1) : 0
    startleFromPointer(s)
    roam(s)
    steerToFood(s)
    fleeOrCurious(s)
    pushFromPanel(s)
    rest(s)
    separate(s)
    pullIntoPond(s)
    stepTrip(s)
    turn(s)
    move(s)
    dragBody(s)
    eatOrRemove(s, gone)
  }
  if (gone.length) st.koi = st.koi.filter((f) => !gone.includes(f))
}

/**
 * Shade rests: an idle koi sometimes settles under a pad or the quote glass.
 * Places a koi may rest: circles {id, x, y, r, out} (out = angle away from their group) or a rect {id, x, y, w, h}.
 * A rest whose spot id survives carries on against the new geometry; the others end. [] clears every rest.
 */
export function setShade(st, spots) {
  const by = new Map(spots.map((s) => [s.id, s]))
  st.shade = spots
  for (const f of st.koi) {
    if (!f.rest) continue
    const s = by.get(f.rest.spot.id)
    if (s) f.rest.spot = s
    else { f.rest = null; f.restT = null }
  }
}
