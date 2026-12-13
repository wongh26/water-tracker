# Water tracker

A small, installable web app that tracks how much water you drink and reminds you to drink more.

**Live app:** https://water-tracker.pages.dev/

<img src="icons/icon-192.png" alt="Water tracker icon" width="96">

## Features

- **Log with one tap.** Add a glass or a bottle (sizes you choose), or type in any amount. Undo or delete any entry.
- **See progress at a glance.** A drawn glass fills toward your daily goal. A 7-day bar chart shows each day against its goal, plus your streak of days at goal.
- **Reminders.** A reminder pops up on a set interval (30 min to 2 h), counted from your last drink, and only during the hours you choose. You can log a glass from the reminder or snooze it for 15 minutes. It plays a soft chime and, if you allow it, sends a system notification.
- **Installable and offline.** It's a Progressive Web App with a web app manifest and a service worker, so you can add it to your home screen and it opens with no connection.
- **Private by design.** Everything is stored in `localStorage` on your device. There are no accounts, no servers and no tracking.
- **Export.** You can download your full history as CSV (`date,time,ml,goal_ml`) to analyse it in pandas, Excel or anything else.

## Tech

| Part | Choice |
| --- | --- |
| UI | Vanilla HTML, CSS and JavaScript (ES modules), no framework and no build step |
| Graphics | Inline SVG with a CSS-animated water surface |
| Storage | `localStorage` |
| Offline / install | Service worker (`sw.js`) and `manifest.webmanifest` |
| Tests | Node's built-in test runner (`node --test`) |
| CI / hosting | GitHub Actions runs the tests; Cloudflare Pages deploys every push to `main` |

## Project structure

```
index.html              markup
css/styles.css          styles (light and dark themes)
js/logic.js             pure functions: dates, totals, reminder schedule, streaks, CSV
js/app.js               DOM, storage, reminders, notifications, install prompt
sw.js                   service worker: offline cache, notification clicks
manifest.webmanifest    PWA manifest
icons/                  app icons (SVG, PNG, maskable)
tests/logic.test.js     unit tests for js/logic.js
_headers                Cloudflare Pages cache rules (service worker never cached)
```

All the logic that decides *when* to remind you sits in `js/logic.js`. Those functions take plain data and return plain data, with no DOM or clock side effects, so they can be unit tested in Node without a browser.

### How reminders are scheduled

```
next = max(last drink, last reminder, window start − interval) + interval
```

If you snooze, the snooze time takes over. No reminder fires before the window opens or after it closes, and none fire once you reach the day's goal.

## Run it locally

You need any static file server. Service workers need `http://localhost` or HTTPS, so opening the file directly won't work.

```bash
git clone https://github.com/wongh26/water-tracker.git
cd water-tracker
npx serve .          # or: python3 -m http.server 8000
```

Run the tests (Node 18 or newer):

```bash
npm test
```

## Deploy

The site is static with no build step. On Cloudflare Pages, connect the repo with the build command left empty and the build output directory set to `/`. Every push to `main` then deploys automatically. `_headers` stops the service worker and page from being cached, so updates reach users quickly.

## Install on your phone

- **iPhone (Safari):** tap Share, then Add to Home Screen. On iOS 16.4 and later, notifications only work from the installed app.
- **Android (Chrome):** tap **Install app** in Settings inside the app, or use the browser menu and choose Install app.

## Limitations and next steps

- Browsers pause JavaScript timers for apps that are closed or have been in the background for a while. That means reminders are reliable while the app is open and best effort otherwise. Guaranteed background reminders would need Web Push with a small server, or a native app with scheduled local notifications.
- Data lives on one device. Sync would need an account and a backend.
- Ideas: drink types (tea, coffee), adjusting the goal by weather or exercise, and a monthly heatmap.

## License

MIT
