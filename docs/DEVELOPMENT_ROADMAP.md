# Development roadmap

The order of work, from the Features and Subscription Plan of 31 December 2026. Each feature's state is in [FEATURE_TRACKER.md](FEATURE_TRACKER.md). Last updated 1 January 2027.

**Rule:** release and try each wave before starting to release the next.

## Wave 0: foundation (built, not yet released)

**Built and tested:** plan rules, feature switches, staff roles and activity log, two-step sign-in, sessions that can be ended, consent records, parental consent, data download, name privacy, job queue, error and speed monitoring, safe migrations, documents.

**Still open in Wave 0**

| Item | Who |
| --- | --- |
| Release it, not on an event day ([OPERATIONS.md](OPERATIONS.md)) | Owner |
| Turn on "Wait for CI" and daily database backups in Railway | Owner |
| Set up an uptime monitor | Owner |
| Approve a staging copy (extra Railway cost) | Owner |
| Have a lawyer check privacy, consent and payment wording | Owner |
| Confirm Core Web Vitals after 28 days of real visits | Developer |
| Screen-reader and manual accessibility audit | Developer |
| Stronger password hashing, in its own release | Developer |
| Structured logging for the remaining messages | Developer |

## Wave 1: a professional runner platform

Four tracks that can be built side by side. Suggested order of releases:

| Order | Release | Contains | Waits on |
| --- | --- | --- | --- |
| 1 | **Race day** (track D) | Distance categories, early-bird and coupons, family and group sign-up, bib numbers, QR tickets and check-in, results upload, certificates | Nothing |
| 2 | **Phone-first** (track A) | Bottom navigation, installable app, offline run logging, push notifications, new home page | Nothing |
| 3 | **Joining and Today** (track B) | Short worldwide signup, setup questions, Today screen, Google sign-in, weather and air quality | Google sign-in client, weather data provider, later a text message provider |
| 4 | **Tracking** (track C) | TCX and FIT upload, one run counted once, run page with splits and map, Polar, then Garmin and COROS | Map provider, Polar client, Garmin and COROS approval |

Race day comes first because events are live and take payments, and it needs no outside approval.

## Wave 2: paid plans with real value

Run Passport, training plans and coaching, subscriptions (Free, Plus, Coach, Club Pass), community.

Before it can start: Razorpay Subscriptions and international payments switched on, GST details for invoices, a check of Strava's terms for anything paid that uses Strava data, legal review, and a penetration test.

## Wave 3: worldwide reach

Virtual races, race finder and articles, rewards, shoe tracker, photos, languages, AI summaries (never from Strava data).

Needs first: file storage for photos, translators, and a decision on an AI provider and its cost.

## Decisions for the owner

| Decision | Today | Recommendation |
| --- | --- | --- |
| Must members connect Strava? | Required while Strava keys are set | The 31 December plan says optional: set `REQUIRE_STRAVA=false` |
| Must staff use two-step sign-in? | Optional | Require it once everyone has set it up |
| Are club emails on by default for new members? | On | Ask a lawyer; consent rules may require opting in |
| Is the GitHub repository private? | Public | Make it private |
| What comes first in Wave 1? | – | Race day |
