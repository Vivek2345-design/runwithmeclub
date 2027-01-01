# RunWithMeClub

A complete running-club website and management platform: public site, member app and admin area.

**Stack:** Next.js 16 (App Router), TypeScript, Tailwind 4, Prisma 6 with PostgreSQL, zod, lucide icons.

## What's in it

**Public site** - home (live club stats), about, events (RSVP, waitlist, add-to-calendar), training programs, public leaderboard, news, membership plans, FAQ, contact form, privacy / terms / code of conduct, SEO (metadata, sitemap, robots, Open Graph image, event structured data), dark and light themes.

**Member area** - dashboard (fitness / fatigue / form, weekly volume, streak), activity log (manual entry and GPX upload), calendar, coach-assigned training plan, my events, challenges, goals with progress rings, personal records, announcements, profile (details, heart-rate/FTP settings, password, optional Strava, delete account).

**Admin area (staff roles, each with its own screens)** - club overview, members (search, filters, CSV export, plan and membership dates, pace groups, private notes, suspend, role changes, one-time password reset, delete), events (create/edit, registrations, waitlist promotion, check-in, attendee CSV), training plans (assign to one member, a pace group, or everyone), pace groups, challenges, announcements (members only or public), contact inbox, activity log, and a system page (switches, errors, failed jobs, page speed).

**Accounts and privacy** - two-step sign-in, signed-in devices, data download, account deletion, hidden name on public lists, parental consent under 18.

**Email buttons** - admins can email members about an announcement, an event (everyone or only registrants) or a pace group, with a test-to-me option, confirmation, duplicate guard and a send log.

**New-event announcements** - creating an event can email all members and show them a one-time popup (opt-out in Profile or via the email unsubscribe link).

**Optional Strava** - members can link Strava in their profile; the site works fully without it.

## Run locally

```bash
export PATH="$HOME/.local/node/bin:$PATH"   # if node is not on your PATH
npm install
npm run seed                                  # demo data; logins are written to .dev-credentials.txt
npm run dev                                   # starts a local Postgres + the site at http://localhost:3000
```

No Docker or Postgres install is needed: `npm run dev` runs an embedded local Postgres (data in `.pgdata/`, port 54329). Production uses Railway's managed Postgres.

`npm run seed` wipes the **local** database and loads sample members, runs, events and a challenge. It refuses to run against any non-local database. **Sample data only.**
To start clean with your own data: `node --env-file=.env scripts/seed-dev.mjs --clear`, then sign up. The first account on an empty database becomes the admin.

In development, emails (password reset, welcome, event confirmations) are printed to the terminal running `npm run dev` instead of being sent.

New database migration after editing `prisma/schema.prisma`: `npm run db:migrate -- --name what_changed`.

## Checks

```bash
npm test          # unit and integration tests against a real, throwaway Postgres
npm run typecheck
npm run lint
npm run build
npm run smoke     # drives the built site over HTTP: sign up, create an event, register, log a run
```

GitHub runs the same checks on every push (`.github/workflows/ci.yml`). Releasing, rolling back, backups and monitoring are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Documents

[Roadmap](docs/DEVELOPMENT_ROADMAP.md) · [Feature tracker](docs/FEATURE_TRACKER.md) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE_SCHEMA.md) · [Security](docs/SECURITY_AUDIT.md) · [Testing](docs/TESTING_REPORT.md) · [Setup](docs/ENVIRONMENT_SETUP.md) · [Changelog](docs/CHANGELOG.md)

## Make it yours (edit before launch)

- `src/lib/brand.ts` - name, tagline, contact email, **membership plan names and prices (currently placeholders)**.
- `src/lib/programs.ts` - the training programs shown on the site.
- `src/app/(site)/faq/page.tsx` - FAQ answers. `about/page.tsx` - values and story.
- Legal pages (`privacy`, `terms`, `conduct`) are **templates**: have a lawyer review them (India's DPDP Act applies).

## Going live

See **[DEPLOY.md](DEPLOY.md)** for the step-by-step Railway guide (GitHub, Postgres, domain `runwithme.club`, Resend email, first admin, backups, monitoring).
