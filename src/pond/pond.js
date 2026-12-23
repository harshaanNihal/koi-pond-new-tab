// The reveal (lettering clipped by a moving mask) follows DeepSeek Harness home-whale/code-fill.ts
// (MIT, © 2026 DeepSeek); see THIRD_PARTY_NOTICES.md.
import phrases, { personalPhrases } from './phrases.js'
import { renderLettering, letteringFont } from './lettering.js'
import { pixelRatio, hexRgb } from './util.js'
import { createPond, resizePond, step, setCalm, setShade, startArrival } from './sim.js'
import { syncDay } from './todo-fish.js'
import { feed, pointerMoved, pointerLeft, fadePointer } from './ripples.js'
import { createDecor, setTodos, setBuds, stepDecor } from './pads.js'
import { layoutDecor } from './layout.js'
import { renderPond } from './render.js'
import { LOOP, TOKEN_FALLBACKS } from '../config.js'

/**
 * Start the pond on two stacked canvases. `codeCanvas` shows the faint lettering and is also the
 * bitmap the koi reveal; `koiCanvas` gets the koi, ripples and food. `arrive`: play the morning swim-in on the first setDay.
 * `page` is everything the pond needs to know about the page around it; rects are { x, y, w, h } in CSS px:
 *   feedable(target)      whether a click on `target` is empty space that should drop food (not on a control, not ending a text selection)
 *   panels()              { glass: rect[], hero: rect[], quote: rect | null } as they are now, with hidden (inert) panels left out
 *   typingRect()          the todo panel's rect while someone types in it, else null
 *   watchPanels(onChange) calls onChange when a panel is resized
 * @returns { setDay } — setDay({ name, todos, buds }) keeps one
 * small fish per active todo, shows `buds` closed buds and weaves the name and todo text into the lettering.
 */
export function startPond({ codeCanvas, koiCanvas, page, arrive }) {
  const make = () => document.createElement('canvas').getContext('2d')
  const layers = { ctx: koiCanvas.getContext('2d'), codeCanvas, mctx: make(), cctx: make(), sctx: make() }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const decor = createDecor((Math.random() * 2 ** 32) >>> 0, still)
  const tokens = { ...TOKEN_FALLBACKS, leaf: hexRgb(TOKEN_FALLBACKS.leaf), lotus: hexRgb(TOKEN_FALLBACKS.lotus) }
  let pond = null
  let dpr = pixelRatio()
  let last = 0
  let raf = 0
  let layoutFrame = 0
  let placeFrame = 0
  let lastInput = 0
  let day = null
  let daySynced = false
  let personal = []
  let personalKey = '[]'
  let letteringTimer = 0
  let calmFreeAt = 0

  function readTokens() {
    const style = getComputedStyle(koiCanvas)
    tokens.ink = parseFloat(style.getPropertyValue('--koi-ink')) || tokens.ink
    tokens.accent = style.getPropertyValue('--accent').trim() || tokens.accent
    tokens.text = style.getPropertyValue('--text').trim() || tokens.text
    tokens.leaf = hexRgb(style.getPropertyValue('--pond-leaf'), TOKEN_FALLBACKS.leaf)
    tokens.lotus = hexRgb(style.getPropertyValue('--lotus-pink'), TOKEN_FALLBACKS.lotus)
    tokens.mono = style.getPropertyValue('--font-mono').trim() || tokens.mono
  }

  function draw() {
    if (pond) renderPond(layers, pond, tokens, dpr, decor)
  }

  function renderCode() {
    dpr = renderLettering(codeCanvas, { phrases, personal, fontFamily: tokens.mono, ink: tokens.text })
  }

  function applyDay() {
    if (!pond || !day) return
    const firstSync = !daySynced
    syncDay(pond, day.todos, { initial: firstSync || still })
    daySynced = true
    setTodos(decor, day.todos, pond.t, { initial: firstSync || still })
    setBuds(decor, day.buds)
    if (firstSync) {
      if (still) for (let i = 0; i < LOOP.stillSettleSteps; i++) step(pond, LOOP.frameMs / 1000)
      else if (arrive) startArrival(pond)
    }
    const next = personalPhrases(day)
    const key = JSON.stringify(next)
    if (key !== personalKey) {
      personal = next
      personalKey = key
      clearTimeout(letteringTimer)
      letteringTimer = setTimeout(resize, firstSync ? 0 : LOOP.letteringDebounceMs)
    }
  }

  const offscreen = () => [layers.mctx.canvas, layers.cctx.canvas, layers.sctx.canvas]

  function resize() {
    if (document.visibilityState === 'hidden') return
    const bounds = { width: koiCanvas.clientWidth, height: koiCanvas.clientHeight }
    if (!bounds.width || !bounds.height) return
    readTokens()
    if (day && !daySynced) {
      personal = personalPhrases(day)
      personalKey = JSON.stringify(personal)
    }
    renderCode()
    koiCanvas.width = codeCanvas.width
    koiCanvas.height = codeCanvas.height
    for (const c of offscreen()) {
      c.width = Math.ceil(bounds.width)
      c.height = Math.ceil(bounds.height)
    }
    if (pond) {
      resizePond(pond, bounds)
    } else {
      pond = createPond(Math.random, bounds)
      applyDay()
      wake()
    }
    place()
    draw()
  }

  function place() {
    if (!pond) return false
    const spots = layoutDecor(decor, pond.bounds, page.panels())
    if (spots) setShade(pond, spots)
    return !!spots
  }

  function schedulePlace() {
    if (placeFrame) return
    placeFrame = requestAnimationFrame(() => {
      placeFrame = 0
      if (place()) invalidate()
    })
  }

  function scheduleResize() {
    if (layoutFrame) return
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0
      resize()
    })
  }

  function tick(now) {
    raf = 0
    if (now - lastInput > LOOP.idleMs) return
    raf = requestAnimationFrame(tick)
    if (now - last < LOOP.frameMs - LOOP.frameSlackMs) return
    const dt = last ? Math.min(LOOP.maxStepS, (now - last) / 1000) : 0
    last = now
    if (pixelRatio() !== dpr) resize()
    if (!pond) return
    releaseCalm(now)
    fadePointer(pond)
    step(pond, dt)
    stepDecor(decor, pond.t, pond.koi)
    draw()
  }

  const invalidate = () => (still ? draw() : wake())

  function wake() {
    lastInput = performance.now()
    if (!raf && !still && document.visibilityState !== 'hidden') {
      last = 0
      raf = requestAnimationFrame(tick)
    }
  }

  function onClick(event) {
    if (!pond || event.button !== 0 || !page.feedable(event.target)) return
    feed(pond, event.clientX, event.clientY)
    invalidate()
  }

  function onPointerMove(event) {
    if (pond) pointerMoved(pond, event.clientX, event.clientY, performance.now())
    wake()
  }

  function onPointerLeave() {
    if (pond) pointerLeft(pond)
  }

  // The koi keep clear of the todo panel while someone types in it, and return a moment after. Polled instead of relying
  // on focusout, which never fires when the focused input is removed.
  function releaseCalm(now) {
    if (!pond.calm) return
    const rect = page.typingRect()
    if (rect) { calmFreeAt = 0; setCalm(pond, rect) }
    else if (!calmFreeAt) calmFreeAt = now
    else if (now - calmFreeAt >= LOOP.calmReleaseMs) { setCalm(pond, null); calmFreeAt = 0 }
  }

  function onFocusIn() {
    const rect = page.typingRect()
    if (!pond || !rect) return
    calmFreeAt = 0
    setCalm(pond, rect)
    invalidate()
  }

  function onVisible() {
    if (document.visibilityState === 'visible') { if (pond) resize(); wake(); return }
    cancelAnimationFrame(raf)
    raf = 0
    for (const c of offscreen()) c.width = c.height = 0
  }

  const observer = new ResizeObserver(scheduleResize)

  readTokens()
  document.fonts.load(letteringFont(tokens.mono)).catch(() => {}).finally(() => {
    observer.observe(koiCanvas)
    page.watchPanels(schedulePlace)
    if (still) return
    window.addEventListener('click', onClick)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('keydown', wake)
    window.addEventListener('focus', wake)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('visibilitychange', onVisible)
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    wake()
  })

  return {
    setDay(next) {
      day = next
      applyDay()
      invalidate()
    },
  }
}
