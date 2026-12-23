import { UI } from '../config.js';
import { pauseWhileHidden } from './dom.js';

// Built on every call, not cached: a formatter keeps the time zone it was made in, and the clock must follow a zone change.
const timeFormat = (locale) => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
const dateFormat = (locale) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });

export function formatClock(date, locale) {
  const parts = timeFormat(locale).formatToParts(date);
  const period = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toLowerCase();
  const time = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  return { time, period };
}

export function isPeriodFirst(date, locale) {
  const types = timeFormat(locale).formatToParts(date).map((p) => p.type);
  return types.indexOf('dayPeriod') !== -1 && types.indexOf('dayPeriod') < types.indexOf('hour');
}

const pad = (n) => String(n).padStart(2, '0');

// ISO-8601 week: the week holds its Thursday, so shift to that Thursday and count from Jan 1 of its year.
export function isoWeek(date) {
  const t = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}

export function formatDateLine(date, locale) {
  const day = dateFormat(locale)
    .format(date).replace(/[,\u060c]/g, '').replace(/\s+/g, ' ').trim(); // commas drop; the locale's own spacing and dots stay
  return `${day} · Week ${isoWeek(date)}`;
}

export function mountClock(root) {
  const timeEl = root.querySelector('.clock__time');
  const periodEl = root.querySelector('.clock__period');
  const dateEl = root.querySelector('.clock__date time');
  function tick() {
    const now = new Date();
    const { time, period } = formatClock(now);
    const line = formatDateLine(now);
    if (dateEl.textContent !== line) {
      dateEl.textContent = line;
      dateEl.setAttribute('datetime', `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
    }
    const periodFirst = isPeriodFirst(now);
    if (timeEl.textContent !== time) {
      timeEl.textContent = time;
      timeEl.setAttribute('datetime', `${pad(now.getHours())}:${pad(now.getMinutes())}`);
    }
    if (periodFirst) timeEl.before(periodEl); else timeEl.after(periodEl);
    if (periodEl.textContent !== period) periodEl.textContent = period;
  }
  pauseWhileHidden(tick, UI.clockTickMs, root.ownerDocument);
}
