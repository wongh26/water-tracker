import { DEFAULTS, dateKey, atTime, dayTotal, clampInt, nextReminder, streak, lastDays, toCSV, prune } from './logic.js';

/* ---------- storage (localStorage only, nothing leaves the device) ---------- */
const store = {
  get(k, fallback) {
    try { const v = localStorage.getItem('water.' + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(k, v) {
    try { localStorage.setItem('water.' + k, JSON.stringify(v)); return true; } catch { return false; }
  },
};

let S = { ...DEFAULTS, ...store.get('settings', {}) };
let days = store.get('days', {});
let lastNudge = store.get('nudge', 0) || Date.now() - S.every * 60_000 + 120_000;
let snoozeUntil = 0;
let sheetOpen = false;
let lastAdded = null;
let today = dateKey();

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString();
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function saveDays() {
  days = prune(days);
  $('sync').textContent = store.set('days', days) ? 'Saved on this device.' : 'Could not save: storage is full or blocked in this browser.';
}
function getDay(k) {
  return days[k] || (days[k] = { date: k, goal: S.goal, entries: [] });
}

/* ---------- rendering ---------- */
function render() {
  const total = dayTotal(days, today);
  const goal = S.goal;
  const p = Math.min(total / goal, 1);
  const left = goal - total;

  $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('amt').textContent = fmt(total) + ' ml';
  $('of').textContent = 'of ' + fmt(goal) + ' ml today';
  $('msg').textContent =
    total === 0 ? 'Tap a glass to log your first drink.'
    : left > 0 ? `${fmt(left)} ml to go. ${p >= 0.75 ? 'Nearly there.' : p >= 0.5 ? 'Past halfway.' : 'Keep sipping.'}`
    : left === 0 ? 'Goal reached. Nice work.'
    : `Goal reached, ${fmt(-left)} ml over.`;

  // Water surface moves between y=282 (empty) and y=34 (full) in the SVG.
  $('wl').style.transform = `translateY(${p === 0 ? 292 : 282 - p * 248 - 8}px)`;
  $('ticks').innerHTML = [0.25, 0.5, 0.75, 1].map((f) => {
    const y = 282 - f * 248;
    const x = 178 - 17 * (1 - f);
    return `<path d="M${x + 4} ${y}h12" stroke="#fff" stroke-width="2" opacity=".7"/><text x="${x + 22}" y="${y + 4}" opacity=".85">${(goal * f / 1000).toFixed(1)}L</text>`;
  }).join('');
  $('cupL').textContent = fmt(S.cup);
  $('botL').textContent = fmt(S.bottle);

  const entries = days[today]?.entries || [];
  $('logged').textContent = entries.length
    ? `${entries.length} ${entries.length === 1 ? 'drink' : 'drinks'}, last at ${time(entries.at(-1).t)}`
    : '';
  $('undo').hidden = !lastAdded || !entries.some((e) => e.id === lastAdded);

  // Today's log
  const log = $('log');
  log.textContent = '';
  if (!entries.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Nothing logged yet today.';
    log.append(li);
  }
  for (const e of [...entries].reverse()) {
    const li = document.createElement('li');
    const when = document.createElement('span');
    when.textContent = time(e.t);
    const amount = document.createElement('b');
    amount.textContent = fmt(e.ml) + ' ml';
    const del = document.createElement('button');
    del.className = 'x';
    del.textContent = '×';
    del.setAttribute('aria-label', `Remove ${fmt(e.ml)} ml at ${time(e.t)}`);
    del.onclick = () => removeEntry(today, e.id);
    li.append(when, amount, del);
    log.append(li);
  }

  // Last 7 days
  const week = lastDays(days, S, 7);
  const max = Math.max(...week.map((r) => Math.max(r.total, r.goal)));
  $('week').innerHTML = week.map((r) => {
    const isToday = r.key === today;
    const label = isToday ? 'Today' : r.date.toLocaleDateString(undefined, { weekday: 'short' });
    return `<li><span class="${isToday ? 't' : ''}">${label}</span>` +
      `<div class="bar" title="${fmt(r.total)} of ${fmt(r.goal)} ml"><i class="${r.total >= r.goal ? 'met' : ''}" style="width:${(r.total / max * 100).toFixed(1)}%"></i>` +
      `<span style="position:absolute;top:0;bottom:0;left:${(r.goal / max * 100).toFixed(1)}%;border-left:2px dashed var(--coral)"></span></div>` +
      `<small>${(r.total / 1000).toFixed(1)} L</small></li>`;
  }).join('');
  const s = streak(days, S);
  $('streak').textContent = (s ? `${s} ${s === 1 ? 'day' : 'days'} in a row at goal. ` : '') + "The dashed line marks each day's goal.";

  renderNext();
}

function renderNext() {
  const dot = $('dot');
  const txt = $('nextTxt');
  const r = nextReminder({ settings: S, days, lastNudge, snoozeUntil });
  dot.className = r.state === 'wait' || r.state === 'due' ? 'dot' : 'dot off';
  if (r.state === 'off') txt.textContent = 'Reminders are off. Turn them on in Settings.';
  else if (r.state === 'done') txt.textContent = 'Goal reached, so no more reminders today.';
  else if (r.state === 'later') txt.textContent = `No more reminders today. They start again at ${time(atTime(S.from))} tomorrow.`;
  else {
    const mins = Math.max(0, Math.round((r.at - Date.now()) / 60_000));
    const inText = mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
    txt.textContent = mins < 1 ? 'Reminder due now.' : `Next reminder in ${inText}, at ${time(r.at)}.`;
  }
}

/* ---------- logging drinks ---------- */
function addDrink(ml) {
  ml = Math.round(Number(ml));
  if (!(ml > 0 && ml <= 5000)) return;
  unlockAudio();
  const d = getDay(today);
  d.goal = S.goal;
  const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), ml };
  d.entries = [...d.entries, entry];
  lastAdded = entry.id;
  snoozeUntil = 0;
  closeSheet();
  try { navigator.vibrate?.(15); } catch { /* not supported */ }
  saveDays();
  render();
}
function removeEntry(k, id) {
  const d = days[k];
  if (!d) return;
  d.entries = d.entries.filter((e) => e.id !== id);
  if (lastAdded === id) lastAdded = null;
  saveDays();
  render();
}

$('addCup').onclick = () => addDrink(S.cup);
$('addBottle').onclick = () => addDrink(S.bottle);
$('addOther').onclick = () => {
  $('other').classList.toggle('on');
  if ($('other').classList.contains('on')) $('otherMl').focus();
};
$('other').onsubmit = (ev) => {
  ev.preventDefault();
  const v = $('otherMl').value;
  if (Number(v) > 0) {
    addDrink(v);
    $('otherMl').value = '';
    $('other').classList.remove('on');
  }
};
$('undo').onclick = () => lastAdded && removeEntry(today, lastAdded);

/* ---------- reminders ---------- */
let audio = null;
function unlockAudio() {
  try {
    if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (A) audio = new A(); }
    if (audio?.state === 'suspended') audio.resume();
  } catch { /* audio unavailable */ }
}
function chime() {
  if (!S.sound || !audio) return;
  try {
    const t0 = audio.currentTime;
    [659, 880].forEach((freq, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      const t = t0 + i * 0.18;
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
  } catch { /* ignore */ }
}

function openSheet() {
  sheetOpen = true;
  const entries = days[today]?.entries || [];
  $('shP').textContent = `You're on ${fmt(dayTotal(days, today))} of ${fmt(S.goal)} ml.` + (entries.length ? ` Last drink at ${time(entries.at(-1).t)}.` : '');
  $('shGo').textContent = `Log ${fmt(S.cup)} ml`;
  $('sheet').classList.add('on');
}
function closeSheet() {
  sheetOpen = false;
  $('sheet').classList.remove('on');
}
$('shGo').onclick = () => addDrink(S.cup);
$('shLater').onclick = () => { snoozeUntil = Date.now() + 15 * 60_000; closeSheet(); render(); };
$('shSkip').onclick = () => { closeSheet(); render(); };

async function notify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const body = `${fmt(dayTotal(days, today))} of ${fmt(S.goal)} ml so far today.`;
  const opts = { body, tag: 'water', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification('Time for some water', opts);
    else new Notification('Time for some water', opts);
  } catch { /* blocked */ }
}

function fire() {
  lastNudge = Date.now();
  store.set('nudge', lastNudge);
  openSheet();
  chime();
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
  if (document.hidden || !document.hasFocus()) notify();
}

function tick() {
  const k = dateKey();
  if (k !== today) { today = k; lastAdded = null; render(); }
  if (!sheetOpen && nextReminder({ settings: S, days, lastNudge, snoozeUntil }).state === 'due') fire();
  renderNext();
}
setInterval(tick, 15_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
document.addEventListener('pointerdown', unlockAudio, { once: true });

function alertStatus() {
  const n = $('alertNote');
  const btn = $('alertBtn');
  if (!('Notification' in window)) {
    btn.hidden = true;
    n.textContent = 'This browser has no notifications here. On iPhone, add the app to your home screen first. Reminders still pop up in the app with a chime.';
  } else if (Notification.permission === 'granted') {
    btn.textContent = 'Phone alerts are on';
    n.textContent = 'You will get a notification when a reminder is due and the app is in the background.';
  } else if (Notification.permission === 'denied') {
    n.textContent = 'Notifications are blocked for this site. You can allow them in your browser settings. Reminders still pop up in the app with a chime.';
  }
}
$('alertBtn').onclick = async () => {
  unlockAudio();
  try { await Notification.requestPermission(); } catch { /* ignore */ }
  alertStatus();
};

/* ---------- settings ---------- */
const setSwitch = (id) => $(id).setAttribute('aria-checked', String(!!S[id]));
function fillSettings() {
  for (const id of ['goal', 'every', 'from', 'to', 'cup', 'bottle']) $(id).value = S[id];
  setSwitch('on');
  setSwitch('sound');
  $('goalPills').innerHTML = [2000, 2500, 3000, 3500].map((v) => `<button type="button" data-g="${v}">${(v / 1000).toFixed(1)} L</button>`).join('');
}
function settingsChanged() {
  store.set('settings', S);
  render();
}
$('goal').onchange = (e) => { S.goal = clampInt(e.target.value, 500, 6000, S.goal); e.target.value = S.goal; settingsChanged(); };
$('every').onchange = (e) => { S.every = Number(e.target.value); settingsChanged(); };
$('from').onchange = (e) => { if (e.target.value) { S.from = e.target.value; settingsChanged(); } };
$('to').onchange = (e) => { if (e.target.value) { S.to = e.target.value; settingsChanged(); } };
$('cup').onchange = (e) => { S.cup = clampInt(e.target.value, 50, 2000, S.cup); e.target.value = S.cup; settingsChanged(); };
$('bottle').onchange = (e) => { S.bottle = clampInt(e.target.value, 50, 3000, S.bottle); e.target.value = S.bottle; settingsChanged(); };
$('goalPills').onclick = (e) => {
  const g = e.target.closest('button')?.dataset.g;
  if (g) { S.goal = Number(g); $('goal').value = g; settingsChanged(); }
};
for (const id of ['on', 'sound']) {
  $(id).onclick = () => {
    S[id] = !S[id];
    setSwitch(id);
    if (id === 'sound' && S.sound) { unlockAudio(); chime(); }
    settingsChanged();
  };
}

/* ---------- export ---------- */
$('exportBtn').onclick = () => {
  const blob = new Blob([toCSV(days)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `water-log-${today}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* ---------- install (PWA) ---------- */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $('installBtn').hidden = false;
  $('installNote').textContent = 'Install it to open from your home screen and use it offline.';
});
$('installBtn').onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('installBtn').hidden = true;
};
window.addEventListener('appinstalled', () => {
  $('installBtn').hidden = true;
  $('installNote').textContent = 'Installed. Open it from your home screen.';
});
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
  $('installNote').textContent = 'You are using the installed app.';
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
}

fillSettings();
alertStatus();
render();
