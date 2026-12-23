// Units are in the name or the comment:
//   Ms = milliseconds, S = seconds, Px = CSS pixels, Rad = radians, PerS = per second,
//   xL = times the fish's body length, X = multiple of the fish's cruise speed, XR = times the pad's (or lotus's) radius,
//   XW = times the viewport width, K = a plain unitless multiplier, Share = a fraction 0..1 of something named beside it,
//   turnCapRad = a turn limit in rad/s.
// A drawn value is { min, spread }: min + random * spread. A ramp is { near, far } (or { far, near }): its two ends.

export const UI = {
  fadeMs: 160, // crossfades, slides, the drag settle and the focus hint fade; matches --dur in css/tokens.css
  ease: 'cubic-bezier(.16, 1, .3, 1)', // matches --ease in css/tokens.css
  undoMs: 6000,
  focusHintMs: 4000,
  saveDelayMs: 500,
  clockTickMs: 1000,
  greetingTickMs: 60000,
  greetingHours: { morning: 5, afternoon: 12, evening: 17 },
  ageBadge: {
    showAfterDays: 3,
    weeksAfterDays: 14,
  },
};

export const LIMITS = {
  nameChars: 40,
  taskChars: 200,
  syncBytes: 7500, // a todo list may not grow past this; Chrome sync caps one item at 8,192
};

// Changing a key means updating the shortcut list in index.html (the help panel) and the spoken
// "Press Command or Control Z to undo" in src/ui/todos/index.js to match.
export const KEYS = {
  add: '/',
  focus: 'f',
  help: '?',
  edit: 'e',
  undo: 'z',
  delete: ['Delete', 'Backspace'],
};

// Renaming a stored key orphans the data already saved under the old name: nothing migrates it.
const WEB_PREFIX = 'newtab:';
export const STORAGE = {
  extName: 'extName',
  todos: 'toDoListExtension',
  keptQuote: 'keptQuote',
  weekDone: 'weekDone',
  webPrefix: WEB_PREFIX,
  filter: `${WEB_PREFIX}filter`,
  arrivalDay: 'koi-arrival-day',
};

export const LOOP = {
  frameMs: 1000 / 30, // 30 fps cap
  frameSlackMs: 0.5, // a frame may come this early
  idleMs: 90_000,
  maxStepS: 0.05, // longest simulated step, so a stalled tab does not jump
  dprCap: 2,
  calmReleaseMs: 1000,
  letteringDebounceMs: 300,
  stillSettleSteps: 60,
};

export const KOI = {
  big: [
    { lengthPx: 250, variety: 'kohaku' },
    { lengthPx: 225, variety: 'sanke' },
    { lengthPx: 205, variety: 'tancho' },
  ],
  start: { // where the big koi first appear, as shares of the viewport
    x: {
      min: 0.2,
      step: 0.3, // x = min + step * (koi index) + random up to spread
      spread: 0.1,
    },
    y: { min: 0.25, spread: 0.5 },
    depth: { min: 0.3, spread: 0.6 }, // depth 0 (deep) to 1 (surface)
  },
  varietyWeights: { // odds for small fish; the three names are fixed in fish.js, only the weights are tunable
    kohaku: 3,
    sanke: 2,
    tancho: 1,
  },
  cruise: { // cruise speed = basePxS + perLength * L
    basePxS: 18,
    perLength: 0.06,
  },
  temperament: { min: 0.8, spread: 0.45 },
  noticeXL: { min: 0.8, spread: 0.9 },
  firstBurstS: { min: 0, spread: 3 },
  burstS: { min: 0.7, spread: 0.9 },
  glideS: { min: 1.2, spread: 2.8 },
  burstSpeedX: 1.35,
  glideSpeedX: 0.6,
  depthRetargetS: { min: 8, spread: 12 },
  depth: {
    chasing: 0.95,
    resting: 0.5,
    blendPerS: 0.4,
    doneBlendPerS: 4,
  },
  flashFadePerS: 3,
  history: { // positions remembered, so a new waypoint avoids where it was about keep * everyS seconds ago
    everyS: 1,
    keep: 10,
  },
  maxBendPerNode: 0.16, // rad: how sharply the body may bend at each rope node
  turnLengthsPerS: 4, // turning is limited to this many body lengths per second of travel
  turnRateBlend: 0.1,
  speedBlendPerS: {
    leaving: 6,
    startled: 4,
    returning: 1.6,
    speedingUp: 1.6,
    slowingDown: 0.35,
  },
  beatBlendPerS: 2.5,
  stroke: { // body wave rate = idleRate + beat * (beatRate + speed / speedDivisor)
    idleRate: 0.6,
    beatRate: 2.2,
    speedDivisor: 11,
  },
  finRate: 2.4,
  steering: {
    baseTurnCapRad: 0.7,
    roamPull: 1.5,
    arrivePull: 2.5,
    wander: { // slow random heading drift (rad)
      decayPerS: 0.6,
      noisePerS: 1.6,
      max: 0.7,
    },
  },
  waypoint: {
    candidates: 6,
    candidatesCalm: 14,
    area: { min: 0.07, spread: 0.86 }, // candidates are drawn within this share of the viewport
    crowdCapPx: 600,
    pastWeight: 1.2,
    hereWeight: 0.8,
    centreWeight: 1.5,
    noisePx: 80,
    calmWeight: 0.8,
    lifeS: { min: 10, spread: 10 },
    reachXL: 0.3,
  },
  separation: {
    nodeStride: 3,
    depthScale: 2.5, // koi this far apart in depth (1 / depthScale) no longer push
    rangeXL: 1,
    chasingRangeXL: 0.45,
    push: 2.4,
    arrivingPush: 0.8,
    alignRangeXL: 2,
    alignPull: 0.18,
  },
  bounds: {
    slackXL: 0.25,
    pull: 4,
  },
};

export const POINTER = {
  decayPerFrame: 0.9,
  speedBlend: 0.5, // share of the newest sample in the smoothed speed
  stir: {
    minGapS: 0.18,
    minMovePx: 32,
    ring: { radius: 30, strength: 0.6, durS: 0.8, widthPx: 6 },
  },
  startle: {
    afterClickS: 2,
    pointerPxS: 900,
    radiusXL: 1.2,
    durS: 1.2,
    fleePull: 4,
    turnCapRad: 3,
    speedX: 5,
  },
  curious: {
    aheadCos: -0.3, // the pointer counts as in front when cos(angle to it) is above this
    behindNoticeShare: 0.5, // engage behind it only within this share of the notice range
    loseNoticeShare: 1.5, // lose interest past this multiple of the notice range
    tangentXL: 0.6,
    pull: { far: 0.8, near: 3.2 },
    pullRangeShare: 1.5, // the pull fades out over this multiple of the notice range
    turnCapRad: 1.6,
    speedX: { near: 0.9, far: 3 },
    speedRampFromXL: 0.5,
  },
};

export const FEED = {
  count: { min: 5, spread: 3 }, // pellets per click: floor(min + random * spread), so 5 to 7
  scatterPx: 34, // pellets land within this radius of the click
  driftPxS: { min: 2, spread: 4 },
  rings: [ // delayS: after the click
    { radius: 78, strength: 0.9, delayS: 0 },
    { radius: 56, strength: 0.65, delayS: 0.16 },
    { radius: 34, strength: 0.45, delayS: 0.32 },
  ],
  ringDurS: 1.5,
  ringWidthPx: 8,
  pellet: {
    lifeS: 14,
    edibleS: 11,
    landDelayS: { min: 0.15, spread: 0.3 },
    landRing: { radius: 14, strength: 0.5 },
    radiusPx: 2.5,
    alpha: 0.85,
    fadeS: 5, // fades over its last fadeS seconds; keep below lifeS
  },
  takeoverRatio: 0.5,
  closingPx: 260,
  chasePull: 3,
  chaseTurnCapRad: { far: 1.9, near: 2.9 },
  chaseSpeedX: { far: 1.9, near: 2.9 },
  eatXL: 0.08, // a fish eats a pellet within eatXL body lengths plus eatPx
  eatPx: 6,
  eatRing: { radius: 26, strength: 0.7 },
};

export const RIPPLES = {
  durS: 1.3,
  widthPx: 2,
  fadePower: 1.5, // alpha = (1 - p) ^ fadePower; radius = 1 - (1 - p) ^ growPower; p = age / duration. The pad rock ring shares both.
  growPower: 3,
};

export const TODO_FISH = {
  maxSmall: 6,
  lengthPx: 105, // length = lengthPx - (i % sizeSteps) * sizeStepPx
  sizeSteps: 3,
  sizeStepPx: 12,
  depth: { min: 0.4, spread: 0.5 },
  spawn: { min: 0.15, spread: 0.7 },
  removeGraceS: 0.5, // a deleted todo's fish is parked offscreen this long after the undo window ends, then removed
  doneRing: { radius: 20, strength: 0.55 },
  undoRing: {
    risePerS: 4,
    fadePerS: 1.2,
    minStrength: 0.01,
    widthPx: 1,
    pulsePerS: 3.2,
    alphaBase: 0.3,
    alphaPulse: 0.18,
    radiusXL: 0.5,
    radiusPulsePx: 4,
  },
  enter: {
    startOutsidePx: 6,
    turnCapRad: 1.2,
    speedX: 1.3,
    ring: { radius: 18, strength: 0.45 },
  },
  leave: {
    edgeSlackPx: 4,
    doneBurstDelayS: 0.45,
    burstCruiseX: 3,
    idleCruiseX: 0.3,
    doneExitS: 1.3,
    deleteExitS: 3.2,
    maxPxS: 700,
    turnCapRad: 5,
    giveUpS: 6,
  },
  undo: {
    insetXL: 1.3,
    insetPx: 60,
    momentum: 0.5, // share of its leaving speed it keeps
    minSpeedPxS: 40,
    aimJitterPx: 60,
    waypointS: 12,
  },
  returnArc: {
    minS: 0.8,
    headingTolRad: 0.5,
    edgeXL: 0.7,
    turnCapRad: 1.8,
    ring: { radius: 18, strength: 0.4 },
    onscreenSpeedX: 3, // multiples of cruise speed (the arrival's own rush is ARRIVAL.speedX)
    offscreenSpeedX: 4.5,
  },
};

export const REST = {
  maxResting: 2,
  chance: 0.35,
  firstWaitS: { min: 4, spread: 12 },
  cooldownS: { min: 10, spread: 20 },
  lifeS: { min: 8, spread: 10 },
  rectInsetXL: 0.3,
  padDepth: { min: 0.22, spread: 0.14 }, // rest spot on a pad: head depth inside it, as a share of its radius
  shadeCoreK: 0.7, // inside this share of a pad's radius counts as in the shade
  seekPull: 3,
  seekMinTurnCapRad: 1,
  settleDistXL: 0.15,
  seekMinS: 2,
  seekGiveUpS: 40,
  settlePullIn: 1,
  settlePullOut: 4,
  headingPull: 1.5,
  departPull: 2,
  departGiveUpS: 10,
  speedX: { seek: 1, settle: 0.3, depart: 0.6 },
};

export const CALM = {
  fadeS: 1.5,
  keepOutXL: 1.4,
  pushZoneXL: 0.8,
  maxPush: 1.6,
  pushPull: 3.5,
  minTurnCapRad: 1,
  speedBaseX: 0.6, // speed multiple = speedBaseX + speedPushX * push
  speedPushX: 1.4,
  speedBlendPerS: 3,
};

export const ARRIVAL = {
  sweepRadiusXW: 0.12,
  slot: { // where along an edge each fish enters (shares of that edge)
    from: 0.2,
    span: 0.6,
    jitter: { min: 0.15, spread: 0.7 },
  },
  startOutsidePx: 20,
  staggerS: { min: 0, spread: 1.5 },
  speedX: 4.5, // multiple of cruise speed
  burstS: 6,
  beat: 0.8, // tail-beat level (0..1) it starts with
  waypointS: 25,
  cruiseSpeedX: { near: 1.5, far: 2.5 },
  cruiseRampPx: 400,
};

export const PADS = {
  keepOutPx: 24,
  gapPx: 14,
  restMinRadiusPx: 36,
  spriteMarginPx: 6,
  fainterAlpha: 0.55,
  seeThroughAlpha: 0.45,
  underMarginPx: 2,
  underTint: 'rgb(2,8,5)',
  bobPerS: 0.9, // bobbing rate in rad/s (about a pixel)
  // Sizes and spots of the pad groups, in px unless noted.
  layout: {
    centreFreeShare: 0.2, // main and left pads stay clear of the middle, as a share of the short side
    main: {
      big: { min: 46, spread: 10 },
      middle: { min: 34, spread: 8 },
      small: { min: 22, spread: 6 },
      bigGap: 6,
      bigAlong: { min: 0, spread: 10 },
      bigDown: { min: 0.2, spread: 0.5 - 0.2 },
      middleOver: { min: 0, spread: 40 },
      middleGap: 4,
      middleUp: { min: 0, spread: 8 },
      tuck: { min: 1.5, spread: 2.2 - 1.5 }, // small pad: angle round the big pad (rad, up and toward the corner)
      tuckReach: 0.3, // ... and how deep into the big pad's rim (share of its own radius)
    },
    left: {
      oddsOfTwo: 0.6,
      radius: { min: 16, spread: 6 },
      minRadius: 10,
      stripPad: 4, // radius is capped to fit the strip, less this
      wobble: { min: -4, spread: 8 },
      inset: 2,
      firstY: 0.15,
      stepY: 0.5,
      jitterY: { min: 0, spread: 0.25 },
    },
    stray: {
      oddsOfTwo: 0.5,
      radius: { min: 26, spread: 14 },
      tries: 60,
      edgeGap: 8,
      glassGap: 4,
      centreFreeShare: 0.28, // clear of the middle, as a share of the short side
    },
  },
  rock: {
    headXR: 0.85, // the head counts as under the pad inside this share of its radius
    cooldownS: 2,
    durS: 1.2,
    decayPower: 2,
    wobblePerS: 6,
    shiftPx: 1.5,
    tiltRad: 0.026,
    ring: { // uses the ripple fade and growth curves (RIPPLES.fadePower / growPower)
      durS: 1.8,
      alpha: 0.22,
      widthPx: 1.2,
      tint: 0.5,
      startPx: 6,
      growPx: 20,
    },
  },
  buds: {
    max: 6,
    alpha: 0.95,
    size: { base: 4.5, perRadius: 0.11, max: 10 }, // px
    // One slot per padPerSlotPx of radius; rim = share of the pad radius.
    slots: {
      padPerSlotPx: 20,
      lotusPadRim: 0.84,
      bigPadPx: 30,
      bigPadRim: 0.52,
      smallPadRim: 0.3,
      stagger: 0.4,
      turn: 1.1,
    },
  },
  glassShade: {
    silhouetteAlpha: 0.55,
    // Stacked rects: about 7% darker in all, the edge fading out over spreadPx.
    layerAlpha: 0.014,
    layers: 5,
    spreadPx: 16,
    stepPx: 4,
  },
};

// The pad look the user tuned: fill opacity centre, then at fillMidStop of the radius, then the edge; blur, outline and vein width and opacity.
export const PAD_STYLE = {
  fill: [0.08, 0.1, 0.12],
  fillMidStop: 0.7,
  blurPx: 1.8,
  washScale: 0.97,
  lineTint: 0.3,
  outlineWidthPx: 0.8,
  outlineAlpha: 0.2,
  veinWidthPx: 0.8,
  veinAlpha: 0.15,
};

export const HERO_DIM = {
  strength: 0.3,
  featherPx: 8,
  padPx: 8,
};

export const LOTUS = {
  openS: 3,
  closeS: 1.5,
  minOpen: 0.005,
  sizeXR: 0.55, // radius as a share of its pad's
  // Colours the lotus draws that are not CSS tokens, as [r, g, b].
  paleTip: [251, 228, 236],
  peachTip: [255, 214, 190],
  stamenPeach: [255, 190, 110],
  lily: {
    alphaScale: 0.6,
    shadow: {
      alpha: 0.1,
      dropXR: 0.06,
      squash: 0.92,
    },
    openGain: 1.35,
    ringStagger: 0.16,
    angleJitter: 0.14,
    sway: 0.012,
    swayRate: 0.18,
    lengthJitter: 0.09,
    startLength: 0.3,
    startWidth: 0.75,
    unfurl: 0.35, // rad a closed petal is turned from its open angle
    // Each is [cool outer ring, warm inner ring].
    baseAlpha: [0.8, 0.95],
    midStop: [0.4, 0.75],
    midAlpha: [0.55, 0.85],
    tipAlpha: [0.7, 0.85],
    warmTipAbove: 0.6,
    fillGrowth: 1.4,
    fillAlpha: 0.9,
    edgeAlpha: 0.5,
    edgeTint: 0.55,
    lineWidthPx: 0.5,
    ribAlpha: 0.5,
    stamenAlpha: 0.95,
    centre: {
      gain: 1.2,
      delay: 0.1,
      alpha: 0.35,
      radiusXR: 0.15,
    },
  },
  lettering: {
    alphaScale: 0.45,
    openGain: 1.3,
    ringStagger: 0.16,
    angleJitter: 0.1,
    sway: 0.01,
    swayRate: 0.17,
    startLength: 0.35,
    startWidth: 0.7,
    outerRows: 2,
    alphaGrowth: 1.2,
    outline: {
      fillAlpha: 0.1,
      edgeAlpha: 0.28,
      widthPx: 0.5,
      widthScale: 1.25,
    },
    glyphs: {
      from: 0.35,
      span: 0.55,
      power: 0.8,
      pickStep: 5,
      rowStep: 3,
      tilt: 0.25,
      alpha: 0.9,
    },
    centre: {
      gain: 1.2,
      delay: 0.1,
      alpha: 0.9,
    },
  },
  bud: {
    fold: 0.9,
    lengthXR: 1.25, // XR here: times the bud size r
    widthXR: 0.5,
    frontAlpha: 0.62,
    sideAlpha: 0.46,
    edgeAlpha: 0.42,
    lineWidthPx: 0.5,
    shadow: {
      alpha: 0.12,
      dx: 0.5,
      dropXR: 0.18,
      widthXR: 0.62,
      heightXR: 0.5,
    },
    tip: {
      alpha: 0.5,
      atXR: 1.05,
      radiusXR: 0.12,
    },
  },
};

export const LETTERING = {
  fontPx: 7,
  weight: 500,
  lineHeight: 1.1, // line pitch = fontPx * lineHeight
  userShare: 0.25,
  personalMaxChars: 28,
  startShift: 10, // rows start up to this many font sizes left of the edge
  alpha: { min: 0.65, spread: 0.35 },
  gap: { min: 0.3, spread: 0.4 }, // between words, in font sizes
};

export const KOI_LOOK = {
  light: { x: -0.707, y: -0.707 },
  brightness: { // (base + perDepth * depth) * (1 + flashBoost * flash)
    base: 0.55,
    perDepth: 0.45,
    flashBoost: 0.6,
    max: 1.3,
  },
  shadow: {
    base: 0.3,
    perDepth: 0.35,
    offsetXPx: { base: 4, perDepth: 10 },
    offsetYPx: { base: 6, perDepth: 12 },
    tailShare: 0.6, // the tail's shadow is this share of the body's
  },
  finAlpha: 0.4,
  tailAlpha: 0.5,
  levels: [ // [region size across, alpha added]: nested fills stack, so the body is dimmest at the rim and brightest in the core
    [1, 0.5],
    [0.72, 0.4],
    [0.46, 0.4],
    [0.22, 0.3],
  ],
  rim: {
    alpha: 0.4,
    widthPx: 5,
  },
  sheen: { // a pale band sliding down every fish; positions are along the body
    speed: 0.12,
    wrap: 2,
    startOffset: 0.5,
    halfWidth: 0.07,
    widthShare: 0.5,
    alpha: 0.16,
  },
  barbel: { alpha: 0.45, widthPx: 1.2 },
  spotAlpha: 0.72,
  flashCoralAlpha: 0.85,
  eyeAlpha: 0.9,
  inkGain: 1.5, // lettering alpha = ink * inkGain
};

// Used when a design token cannot be read from CSS. Keep in step with css/tokens.css (tests/config.test.mjs checks).
export const TOKEN_FALLBACKS = {
  ink: 0.62,
  accent: '#ff8a65',
  text: '#ececf1',
  leaf: '#6f8c67',
  lotus: '#e0779b',
  mono: 'monospace',
};
