# SkyTonight

Should you take the telescope out tonight? SkyTonight checks cloud, humidity, wind, seeing,
moonlight and light pollution for your location and gives the night a score from 0 to 100.
It then lists what you can see with your equipment, when, and in which direction.

Available in English, German and Turkish.

## Features

- Two scores per night: Moon & planets, and deep sky, with the reasons behind each.
- Hour-by-hour conditions and a 7-night outlook.
- About 220 objects (Messier, bright NGCs, double stars, bright stars, constellations), rated
  Easy / Moderate / Hard / Not visible for your equipment and sky.
- Directions for each object, a sky dome, an altitude chart and eyepiece suggestions.
- Upcoming events: eclipses, meteor showers, oppositions, elongations, conjunctions.
- Email on good nights, plus one-click email reminders for events.
- Red night mode. Works offline and can be added to the home screen.

## How it works

All sky calculations run in the browser with
[Astronomy Engine](https://github.com/cosinekitty/astronomy). Weather comes from
[Open-Meteo](https://open-meteo.com). The site is static and hosted on GitHub Pages.

Emails need two free pieces:

- a **subscription server**: a Google Apps Script attached to a Google Sheet
  ([`server/Code.gs`](server/Code.gs)). It stores subscribers and sends the confirmation email.
- a **daily GitHub Action** ([`notifier/run.mjs`](notifier/run.mjs)) that reads the confirmed
  subscribers, scores each one's night and sends the emails through Gmail.

Subscribing is double opt-in: nothing is sent until the address owner clicks the confirmation
link. Every email has an unsubscribe link.

## Setup

**1. Site.** Repository → Settings → Pages → Source: *GitHub Actions*. Every push to `main`
runs the tests and publishes the site.

**2. Subscription server.**

1. Create a Google Sheet, then open Extensions → Apps Script and paste `server/Code.gs`.
2. Project Settings → Script properties: add `SITE_URL` (your site's URL) and `ADMIN_KEY`
   (a long random string).
3. Deploy → New deployment → Web app. Execute as *Me*, access *Anyone*. Copy the URL.
4. Put that URL in [`config.json`](config.json) as `subscribeApi` and push.

**3. Daily emails.** Repository → Settings → Secrets and variables → Actions:

| Name | Type | Value |
|---|---|---|
| `SUBSCRIBE_API_URL` | variable | the web app URL |
| `SUBSCRIBE_API_KEY` | secret | the same `ADMIN_KEY` |
| `SMTP_USER` | secret | the sending Gmail address |
| `SMTP_PASS` | secret | a Gmail [app password](https://myaccount.google.com/apppasswords) |
| `SITE_URL` | variable (optional) | the site URL, if not the default Pages URL |

To test: Actions → *Gece e-postası* → Run workflow with `dry_run` on.

## Development

Requires Node.js 20+.

```bash
npm install
```

```bash
npm test
```

```bash
npm run serve
```

UI strings live in `core/locales/`; object descriptions in `data/` (Turkish) and `data/i18n/`
(English, German). The tests fail if a language is missing a key.

## License

Code: [MIT](LICENSE). `data/catalog.json` is derived from
[OpenNGC](https://github.com/mattiaverga/OpenNGC) (CC-BY-SA 4.0). Weather data:
Open-Meteo (CC-BY 4.0).
