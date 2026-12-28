# setting it up

## The site

Repository → Settings → Pages → Source: *GitHub Actions*. Every push to `main`
runs the tests and publishes the site.

## Emails

Emails are optional and need two free parts.

**1. The subscription server** is a Google Apps Script in a Google Sheet. It
keeps the subscribers and sends the confirmation email.

1. Create a Google Sheet, open Extensions → Apps Script and paste
   [`server/Code.gs`](../server/Code.gs).
2. Project Settings → Script properties: add `SITE_URL` (address of your site)
   and `ADMIN_KEY` (a long random text).
3. Deploy → New deployment → Web app. Execute as *Me*, access *Anyone*. Copy the
   address.

After a change in `server/Code.gs`, publish it again: Deploy → Manage deployments
→ Edit → New version.

**2. The daily job** is a GitHub Action ([`notifier/run.mjs`](../notifier/run.mjs)).
Add these under Repository → Settings → Secrets and variables → Actions:

| name | type | value |
| --- | --- | --- |
| `SUBSCRIBE_API_URL` | variable or secret | address of the web app, the site gets it when it is published |
| `SUBSCRIBE_API_KEY` | secret | the same text as `ADMIN_KEY` |
| `SMTP_USER` | secret | the Gmail address that sends |
| `SMTP_PASS` | secret | a Gmail [app password](https://myaccount.google.com/apppasswords) |
| `SITE_URL` | variable, optional | address of the site, if it is not the normal Pages address |

To try it: Actions → *Gece e-postası* → Run workflow with `dry_run` on.

It runs once in the afternoon for the full email and three more times in the
evening (18:00, 21:00 and 00:00 CET) only for the aurora. An aurora email goes
out at most once a night.

Nobody gets an email before clicking the link in the confirmation, and every
email has a link to stop them.
