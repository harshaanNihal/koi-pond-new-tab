import { LETTERING } from '../config.js'

const MAX_CHARS = LETTERING.personalMaxChars

const clip = (text) => {
  const clean = String(text).replace(/["\\\n\r]/g, ' ').trim()
  return clean.length > MAX_CHARS ? `${clean.slice(0, MAX_CHARS - 1)}…` : clean
}

/**
 * The user's own lines, written as code: their name and every todo's text (done or not, so ticking
 * a box never reflows the lettering). Only drawn as text; nothing is evaluated.
 */
export function personalPhrases({ name = '', todos = [] } = {}) {
  const lines = []
  if (name.trim()) lines.push(`puts "hi, ${clip(name)}"`, `# ${clip(name)}'s pond`)
  todos.forEach((todo) => {
    const task = clip(todo.task)
    if (task) lines.push(task.length % 2 ? `todo("${task}")` : `todos << "${task}"`)
  })
  return lines
}

export default [
  'koi.each { |k| k.swim }',
  'const koi = pond.spawn()',
  'tasks.reject(&:done?)',
  'todos.filter((t) => !t.done)',
  'puts "good morning, #{name}"',
  'await chrome.storage.sync.get()',
  'Time.now.strftime("%-I:%M %p")',
  'requestAnimationFrame(swim)',
  '3.times { pond << Koi.new }',
  'ripples.push({ x, y, r: 0 })',
  'pellets.min_by { |p| p.distance_to(koi) }',
  'if (hungry) seek(pellet)',
  'def feed(pond) = pond.koi.sample.eat',
  'koi.heading += turn * dt',
  'quotes.sample',
  'quotes.at(-1)',
  'ripple.radius += speed * dt',
  'store.subscribe(render)',
  'case hour when 5..11 then :morning end',
  'return { ...state, todos }',
  '@koi ||= []',
  'let tide = 0',
  'yield ripple if block_given?',
  'Math.hypot(dx, dy) < 14',
  'todos.partition(&:done?)',
  'export function feed(x, y) {',
  'Struct.new(:task, :done)',
  '// take a breath',
  '# slow is smooth',
  'new Intl.DateTimeFormat()',
]
