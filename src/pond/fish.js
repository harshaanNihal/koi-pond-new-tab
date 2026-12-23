import { KOI } from '../config.js'
import { TAU, between, smooth } from './util.js'

/** Rope nodes along a fish, head first. */
export const N = 20
/** Where the body ends along the fish (0 = nose, 1 = tail tip); the tail fin takes the rest. */
export const BODY_END = 0.74

export const BODY_PROFILE = {
  snoutEnd: 0.12, snoutHalfWidth: 0.11,
  shoulderEnd: 0.3, shoulderSpan: 0.18, shoulderGain: 0.025,
  taperFrom: 0.135, taperDrop: 0.102, taperSpan: 0.44,
  tailRoot: 0.033,
}

// Markings, positions as a fraction of length along the body (s) and across it (d). A patch is an outline with
// radius rs along and rd across; `jitter` and `spread` terms are added with rand(). Tancho: one round red crown.
const MARKINGS = {
  crown: { s: 0.09, d: 0, rs: 0.05, rd: 0.05 },
  head: { odds: 0.65, s: 0.07, d: 0, rs: 0.085, rd: 0.15 },
  saddles: { from: 0.26, fromJitter: 0.05, until: 0.68, step: 0.15, stepJitter: 0.05, dSpread: 0.05, rsMin: 0.055, rsJitter: 0.04, rd: 0.17 },
  spots: { count: 6, s: 0.14, sSpread: 0.5, dSpread: 0.14, rsMin: 0.018, rsJitter: 0.012, rdMin: 0.02, rdJitter: 0.015 },
}

/** Base swim speed (px/s) of a fish of length L. */
export const cruiseSpeed = (L) => KOI.cruise.basePxS + KOI.cruise.perLength * L
export function halfWidth(s) {
  const p = BODY_PROFILE
  if (s <= 0) return 0
  if (s < p.snoutEnd) return p.snoutHalfWidth * Math.sqrt(1 - ((p.snoutEnd - s) / p.snoutEnd) ** 2)
  if (s < p.shoulderEnd) return p.snoutHalfWidth + p.shoulderGain * smooth((s - p.snoutEnd) / p.shoulderSpan)
  if (s < BODY_END) return p.taperFrom - p.taperDrop * smooth((s - p.shoulderEnd) / p.taperSpan)
  return p.tailRoot
}

export function pickVariety(rand) {
  const { kohaku, sanke, tancho } = KOI.varietyWeights
  const r = rand() * (kohaku + sanke + tancho)
  return r < kohaku ? 'kohaku' : r < kohaku + sanke ? 'sanke' : 'tancho'
}

export function makeFish(rand, { L, x, y, heading, z, variety, small = false }) {
  const seg = L / (N - 1)
  const nodes = []
  for (let i = 0; i < N; i++) nodes.push({ x: x - Math.cos(heading) * seg * i, y: y - Math.sin(heading) * seg * i })
  const f = {
    L, seg, small, nodes, x, y, heading, speed: cruiseSpeed(L), wander: 0, wp: null, waypointLeft: 0, hist: [], histT: 0,
    temperament: between(rand, KOI.temperament), beat: 0, bursting: false, timer: between(rand, KOI.firstBurstS),
    phase: rand() * TAU, finPhase: rand() * TAU, turnRate: 0, startle: 0, fleeFrom: null,
    z, depthTarget: z, zTimer: between(rand, KOI.depthRetargetS), flash: 0, target: null, circle: rand() < 0.5 ? 1 : -1,
    notice: L * between(rand, KOI.noticeXL), engaged: false, variety, patches: [],
    todoId: null, trip: null, undoRing: 0, calmSince: null, calmPush: 0, rest: null, restT: null,
  }
  const patch = (s0, d0, rs, rd, kind) => f.patches.push({ s0, d0, rs, rd, kind, ph: [rand() * TAU, rand() * TAU, rand() * TAU] })
  const { crown, head, saddles, spots } = MARKINGS
  if (variety === 'tancho') patch(crown.s, crown.d, crown.rs, crown.rd, 'red')
  else {
    if (rand() < head.odds) patch(head.s, head.d, head.rs, head.rd, 'red')
    for (let s = saddles.from + rand() * saddles.fromJitter; s < saddles.until; s += saddles.step + rand() * saddles.stepJitter) {
      patch(s, (rand() - 0.5) * saddles.dSpread, saddles.rsMin + rand() * saddles.rsJitter, saddles.rd, 'red')
    }
    if (variety === 'sanke') {
      for (let i = 0; i < spots.count; i++) {
        patch(spots.s + rand() * spots.sSpread, (rand() - 0.5) * spots.dSpread, spots.rsMin + rand() * spots.rsJitter, spots.rdMin + rand() * spots.rdJitter, 'black')
      }
    }
  }
  return f
}
