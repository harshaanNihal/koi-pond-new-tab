import { startPond } from './pond/pond.js';
import { createStore, memoryStorage, webStorage } from './state/store.js';
import { mountClock } from './ui/clock.js';
import { mountGreeting } from './ui/greeting.js';
import { mountQuote } from './ui/quote.js';
import { mountTodos } from './ui/todos/index.js';
import { mountFocus } from './ui/focus.js';
import { bindShortcuts } from './ui/shortcuts.js';
import { nextWeekDone, dayNumber, weekDoneDays } from './state/model.js';
import quotes from './data/quotes.js';
import { STORAGE } from './config.js';
import { isTyping } from './ui/dom.js';

const $ = (sel) => document.querySelector(sel);

// Chrome sync in the extension, localStorage when index.html is opened directly, memory as a last resort.
function pickStorage() {
  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    return { area: chrome.storage.sync, onChanged: chrome.storage.onChanged };
  }
  try {
    return webStorage(window.localStorage, window);
  } catch {
    return memoryStorage();
  }
}

const GLASS = '.glass';
const HERO = '.clock, .greeting';
const PANELS = `${GLASS}, ${HERO}`;
const FEED_BLOCKERS = `${PANELS}, button, input, textarea, select, label, a, form, [contenteditable], [role="button"]`;
const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
const shown = (sel) => Array.from(document.querySelectorAll(sel)).filter((el) => !el.closest('[inert]'));
const page = {
  feedable: (el) => !el.closest(FEED_BLOCKERS) && !!document.getSelection()?.isCollapsed, // a drag-select must not drop food
  panels: () => {
    const glass = shown(GLASS);
    const quote = glass.find((el) => el.matches('.quote'));
    return { glass: glass.map(rectOf), hero: shown(HERO).map(rectOf), quote: quote ? rectOf(quote) : null };
  },
  typingRect: () => {
    const el = document.activeElement;
    const panel = isTyping(el) && el.closest('.todos');
    return panel ? rectOf(panel) : null;
  },
  watchPanels: (onChange) => {
    const observer = new ResizeObserver(onChange);
    document.querySelectorAll(PANELS).forEach((el) => observer.observe(el));
  },
};

function arrivalDue() {
  try {
    const today = new Date().toLocaleDateString('sv-SE');
    const due = localStorage.getItem(STORAGE.arrivalDay) !== today;
    localStorage.setItem(STORAGE.arrivalDay, today);
    return due;
  } catch {
    return true;
  }
}

const pondDay = ({ name, todos, weekDone }) => {
  const today = dayNumber();
  return { name, todos, buds: weekDoneDays(weekDone, today).filter((d) => d !== today).length };
};

async function start() {
  // The pond is decoration: if it cannot start (no 2D canvas, GPU lost), the todos and clock still must.
  let pond = { setDay() {} };
  try {
    pond = startPond({
      codeCanvas: $('.pond__code'),
      koiCanvas: $('.pond__koi'),
      page,
      arrive: arrivalDue(),
    });
  } catch (e) { console.error('pond failed to start', e); }
  mountClock($('.clock'));
  const quote = mountQuote($('.quote'), quotes);

  // Storage errors get their own line in the todo panel, never an alert.
  const errorLine = $('.todos__error');
  const onError = (msg) => { if (msg) console.error(msg); errorLine.textContent = msg; errorLine.hidden = !msg; };

  const { area, onChanged } = pickStorage();
  const store = await createStore(area, onChanged, { onError });
  quote.connect(store);
  mountGreeting($('.greeting'), store);
  const todoPanel = mountTodos($('.todos'), store);
  bindShortcuts(document, { quote, focus: mountFocus(document), todos: todoPanel });
  pond.setDay(pondDay(store.getState()));
  // Record the days every todo was done (this ISO week only); a Monday or a stale tab prunes older entries.
  const recordWeek = ({ todos, weekDone }) => store.update({ weekDone: nextWeekDone(todos, weekDone) });
  store.subscribe((state) => { pond.setDay(pondDay(state)); recordWeek(state); });
  recordWeek(store.getState());
}

start();
