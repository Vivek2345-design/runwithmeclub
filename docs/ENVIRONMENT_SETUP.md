# Environment setup

How to run the site on your computer, which settings it reads, and what each outside service needs. The first deployment to Railway is in [DEPLOY.md](../DEPLOY.md); day-to-day running is in [OPERATIONS.md](OPERATIONS.md).

> Keys, passwords and database addresses go only in your local `.env` file (never committed) or in Railway's **Variables** tab. Do not paste them into chat, email or code.

## Run it locally

You need Node.js 22 or newer. No Docker or Postgres install: a local Postgres is started for you.

```bash
npm install
```

```bash
cp -n .env.example .env
```

```bash
npm run seed
```

```bash
npm run dev
```

The site is at `http://localhost:3000`. `npm run seed` **erases the local database** and loads sample data; it refuses to run against any other database. Sample logins are written to `.dev-credentials.txt`, which is not committed. With no email key, messages are printed in the terminal instead of being sent.

Checks, the same ones GitHub runs:

```bash
npm run typecheck && npm run lint && npm test && npm run build && npm run smoke
```

## Settings

| Name | Needed | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL address |
| `APP_URL` | Yes | The site's address, `https://` on the live site, no trailing slash |
| `SESSION_SECRET` | Yes | 32 or more random characters. Signs sign-in cookies and encrypts stored tokens |
| `RESEND_API_KEY` | For email | Without it no email is sent |
| `EMAIL_FROM` | No | Sender shown on emails |
| `ADMIN_EMAILS` | No | Addresses that become admin at signup. Leave empty on the live site |
| `REQUIRE_ADMIN_2FA` | No | `true` makes staff set up two-step sign-in before using the admin area |
| `REPORT_EMAILS` | No | Who gets the daily registration report (default: the club's support address). `off` stops it |
| `DATABASE_POOL_SIZE` | No | Database connections per server (default 15) |
| `CSP_REPORT_ONLY` | No | `true` logs blocked content instead of blocking it |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | For Razorpay | Online payment is off without the first two |
| `PHONEPE_CLIENT_ID`, `PHONEPE_CLIENT_SECRET`, `PHONEPE_CLIENT_VERSION`, `PHONEPE_ENV`, `PHONEPE_WEBHOOK_USERNAME`, `PHONEPE_WEBHOOK_PASSWORD` | For PhonePe | Used only when the Razorpay keys are empty. Real money only when `PHONEPE_ENV=production` |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_WEBHOOK_VERIFY_TOKEN` | For Strava | Members can link Strava |
| `REQUIRE_STRAVA` | No | While Strava keys are set, members must connect it unless this is `false`. Staff are exempt |
| `BACKUP_PASSPHRASE`, `RESTORE_DATABASE_URL` | Backups only | Set in your terminal for the backup and restore commands, not on the server |

The live server refuses to start with a missing or weak `SESSION_SECRET`, an `APP_URL` that is not `https`, or a local database address.

## Feature switches

Not environment settings: they are under **Admin, System** on the running site and take effect without a deploy.

## Staging (not set up)

A staging copy lets a release be tried before members see it. It costs a second Railway service and database, so it needs your approval.

1. In the Railway project, add an environment called `staging`, with its own Postgres.
2. Give it its own `SESSION_SECRET` and `APP_URL`, and test keys only. Never copy live keys or live members' data into it.
3. Deploy it from a `staging` branch, and merge to `main` only after checking it.

## Outside services

| Service | State | What is needed |
| --- | --- | --- |
| Razorpay (one-off payments) | Working | Keys and webhook (see DEPLOY.md) |
| PhonePe | Built, used only if its keys are set | Business account with Payment Gateway |
| Resend (email) | Working | Verified domain and key. The free plan limits daily sends |
| Strava | Built | Keys; a higher athlete limit from Strava before opening to many members |
| Razorpay Subscriptions, international cards | Not built | Ask Razorpay to switch both on |
| Google sign-in | Not built | A Google Cloud OAuth client for `runwithme.club` |
| Phone codes | Not built | A text message provider (paid); in India, DLT registration |
| Weather and air quality | Not built | A data provider and key |
| Polar | Not built | A Polar AccessLink client |
| Garmin, COROS | Not built | Approval in their developer programmes |
| Push notifications | Not built | Keys the site generates itself (free) |
| File storage | Not built | A storage provider (paid by use) |
| WhatsApp reminders | Not built | A WhatsApp Business account and approved message templates |
| Uptime monitor | Not confirmed | A free monitor on `/api/health` |

Nothing in this table that is not built appears anywhere on the site.
