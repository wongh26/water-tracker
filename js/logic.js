// Pure functions with no DOM access, so they can be unit tested in Node.

export const DEFAULTS = Object.freeze({
  goal: 2500, // ml per day
  every: 60, // minutes between reminders
  from: '08:00', // reminders start
  to: '21:00', // reminders stop
  on: true, // reminders enabled
  sound: true, // chime with reminders
  cup: 250, // ml, quick-add glass
  bottle: 500, // ml, quick-add bottle
});

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD (never UTC). */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Epoch ms for HH:MM on the same local day as `base`. */
export function atTime(hhmm, base = new Date()) {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  const d = new Date(base);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}

/** Total ml logged on a given day. */
export function dayTotal(days, key) {
  return (days[key]?.entries || []).reduce((sum, e) => sum + e.ml, 0);
}

/** Clamp a number to a range, falling back when it is not valid. */
export function clampInt(value, min, max, fallback) {
  const v = Math.round(Number(value));
  return Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}

/**
 * When the next reminder is due.
 * Reminders are counted from the later of the last drink or the last nudge,
 * never earlier than the start of the reminder window.
 * Returns { at, state } where state is one of:
 *   'off'   reminders disabled
 *   'done'  goal already reached today
 *   'later' next reminder would fall after today's window closes
 *   'due'   at <= now
 *   'wait'  scheduled in the future
 */
export function nextReminder({ settings, days, now = Date.now(), lastNudge = 0, snoozeUntil = 0 }) {
  const today = dateKey(new Date(now));
  if (!settings.on) return { at: null, state: 'off' };
  if (dayTotal(days, today) >= settings.goal) return { at: null, state: 'done' };

  const entries = days[today]?.entries || [];
  const lastDrink = entries.length ? entries[entries.length - 1].t : 0;
  const start = atTime(settings.from, new Date(now));
  const end = atTime(settings.to, new Date(now));
  const gap = settings.every * 60_000;

  let at = Math.max(lastDrink, lastNudge, start - gap) + gap;
  if (snoozeUntil > now) at = snoozeUntil;

  if (at > end) return { at, state: 'later' };
  if (at <= now && now >= start) return { at, state: 'due' };
  return { at, state: 'wait' };
}

/**
 * Consecutive days at or above goal, counting back from today.
 * Today only counts once its goal is met, so an unfinished today
 * does not break a streak.
 */
export function streak(days, settings, now = Date.now()) {
  let count = 0;
  const d = new Date(now);
  for (let i = 0; i < 366; i++) {
    const key = dateKey(d);
    const goal = days[key]?.goal || settings.goal;
    const met = dayTotal(days, key) >= goal;
    if (met) count++;
    else if (i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

/** The last `n` days (oldest first) with totals and that day's goal. */
export function lastDays(days, settings, n = 7, now = Date.now()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    out.push({ key, date: d, total: dayTotal(days, key), goal: days[key]?.goal || settings.goal });
  }
  return out;
}

/** Every logged drink as CSV: date,time,ml,goal_ml. */
export function toCSV(days) {
  const rows = ['date,time,ml,goal_ml'];
  for (const key of Object.keys(days).sort()) {
    for (const e of days[key].entries) {
      const t = new Date(e.t);
      rows.push(`${key},${pad(t.getHours())}:${pad(t.getMinutes())},${e.ml},${days[key].goal}`);
    }
  }
  return rows.join('\n') + '\n';
}

/** Keep only the most recent `keep` days so storage stays small. */
export function prune(days, keep = 400) {
  const out = {};
  for (const k of Object.keys(days).sort().slice(-keep)) out[k] = days[k];
  return out;
}
