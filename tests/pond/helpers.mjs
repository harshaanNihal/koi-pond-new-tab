// Shared by the pond tests: a seeded PRNG, a recording canvas, the viewports the page lays out, and a todo.
import { createHash } from 'node:crypto'
import { T as shared } from '../helpers.mjs'

export const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)
export const r3 = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)
export const mulberry = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

// The sim tests' tolerances were tuned on this one; mulberry (the replay's) draws different seeds.
export const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)

export const T = (id, task, done) => shared(id, task, done, 20777)

// Quote bottom-left, todo panel top-right, clock and greeting top-left, as the real page lays them out.
export const VIEWPORTS = [
  { b: { width: 1440, height: 900 }, quote: { x: 64, y: 700, w: 600, h: 136 }, todos: { x: 996, y: 64, w: 380, h: 430 }, hero: { x: 64, y: 64, w: 520, h: 200 } },
  { b: { width: 1920, height: 1080 }, quote: { x: 64, y: 880, w: 600, h: 136 }, todos: { x: 1476, y: 64, w: 380, h: 430 }, hero: { x: 64, y: 64, w: 520, h: 200 } },
  { b: { width: 1024, height: 768 }, quote: { x: 51, y: 580, w: 600, h: 136 }, todos: { x: 593, y: 51, w: 380, h: 430 }, hero: { x: 51, y: 51, w: 480, h: 180 } },
]

/** Every call and property write on a recorder lands here as [tag, name, ...rounded args]; a Path2D argument becomes the hash of its ops. */
export const calls = []
export class RecordedPath { constructor() { this.ops = [] } }
for (const op of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'ellipse', 'rect', 'closePath']) RecordedPath.prototype[op] = function (...a) { this.ops.push([op, ...a.map(r3)]) }
RecordedPath.prototype.addPath = function (p) { this.ops.push(['addPath', ...(p?.ops ?? [])]) }
const arg = (x) => (x instanceof RecordedPath ? hash(x.ops) : typeof x === 'object' ? (x?.canvas ? 'canvas' : x?.constructor?.name ?? null) : r3(x))

/** A 2D context that accepts anything. `on(tag, name, rawArgs)` sees each call before it is recorded. */
export const recorder = (tag, canvas = { width: 1440, height: 900 }, on) => new Proxy({ canvas }, {
  get(o, k) {
    if (k in o) return o[k]
    if (k === 'measureText') return (s) => ({ width: String(s).length * 4.2 })
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} })
    if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) })
    return (...a) => { on?.(tag, k, a); calls.push([tag, k, ...a.map(arg)]) }
  },
  set(o, k, v) { calls.push([tag, '=' + String(k), typeof v === 'object' ? 'obj' : r3(v)]); o[k] = v; return true },
})
