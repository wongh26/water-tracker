import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, dateKey, atTime, dayTotal, clampInt, nextReminder, streak, lastDays, toCSV, prune } from '../js/logic.js';

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const day = (key, goal, ...pairs) => ({ date: key, goal, entries: pairs.map(([t, ml], i) => ({ id: String(i), t, ml })) });
const S = { ...DEFAULTS };

test('dateKey uses the local date', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('atTime sets the clock on the same day', () => {
  assert.equal(atTime('08:30', new Date(at(2026, 3, 1, 15))), at(2026, 3, 1, 8, 30));
});

test('dayTotal sums entries and handles missing days', () => {
  const days = { '2026-03-01': day('2026-03-01', 2500, [1, 250], [2, 500]) };
  assert.equal(dayTotal(days, '2026-03-01'), 750);
  assert.equal(dayTotal(days, '2026-03-02'), 0);
});

test('clampInt rejects out-of-range values', () => {
  assert.equal(clampInt('300', 50, 2000, 250), 300);
  assert.equal(clampInt('9999', 50, 2000, 250), 250);
  assert.equal(clampInt('abc', 50, 2000, 250), 250);
});

test('reminder is counted from the last drink', () => {
  const days = { '2026-03-01': day('2026-03-01', 2500, [at(2026, 3, 1, 10), 250]) };
  const r = nextReminder({ settings: S, days, now: at(2026, 3, 1, 10, 30) });
  assert.equal(r.state, 'wait');
  assert.equal(r.at, at(2026, 3, 1, 11));
  assert.equal(nextReminder({ settings: S, days, now: at(2026, 3, 1, 11, 1) }).state, 'due');
});

test('no reminders before the window opens', () => {
  const r = nextReminder({ settings: S, days: {}, now: at(2026, 3, 1, 6) });
  assert.equal(r.state, 'wait');
  assert.equal(r.at, at(2026, 3, 1, 8));
});

test('no reminders after the window closes', () => {
  const days = { '2026-03-01': day('2026-03-01', 2500, [at(2026, 3, 1, 20, 30), 250]) };
  assert.equal(nextReminder({ settings: S, days, now: at(2026, 3, 1, 20, 45) }).state, 'later');
});

test('snooze, goal reached and off states', () => {
  const now = at(2026, 3, 1, 12);
  assert.equal(nextReminder({ settings: S, days: {}, now, snoozeUntil: now + 900_000 }).at, now + 900_000);
  const full = { '2026-03-01': day('2026-03-01', 2500, [now, 2500]) };
  assert.equal(nextReminder({ settings: S, days: full, now }).state, 'done');
  assert.equal(nextReminder({ settings: { ...S, on: false }, days: {}, now }).state, 'off');
});

test('streak ignores an unfinished today', () => {
  const days = {
    '2026-03-01': day('2026-03-01', 2000, [1, 2000]),
    '2026-03-02': day('2026-03-02', 2000, [1, 2100]),
    '2026-03-03': day('2026-03-03', 2000, [1, 500]),
  };
  assert.equal(streak(days, S, at(2026, 3, 3, 12)), 2);
  days['2026-03-03'].entries.push({ id: 'x', t: 2, ml: 1500 });
  assert.equal(streak(days, S, at(2026, 3, 3, 12)), 3);
});

test('lastDays returns n days oldest first', () => {
  const r = lastDays({}, S, 7, at(2026, 3, 7, 12));
  assert.equal(r.length, 7);
  assert.equal(r[0].key, '2026-03-01');
  assert.equal(r[6].key, '2026-03-07');
});

test('toCSV writes one row per drink', () => {
  const days = { '2026-03-01': day('2026-03-01', 2500, [at(2026, 3, 1, 9, 5), 250]) };
  assert.equal(toCSV(days), 'date,time,ml,goal_ml\n2026-03-01,09:05,250,2500\n');
});

test('prune keeps the newest days', () => {
  const days = { '2026-01-01': {}, '2026-01-02': {}, '2026-01-03': {} };
  assert.deepEqual(Object.keys(prune(days, 2)), ['2026-01-02', '2026-01-03']);
});
