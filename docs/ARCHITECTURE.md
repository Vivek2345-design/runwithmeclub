# Architecture

How runwithme.club is put together. The database is described in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), setup in [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md), running it in [OPERATIONS.md](OPERATIONS.md).

## At a glance

```mermaid
flowchart LR
  V[Visitor's browser] --> CF[Cloudflare] --> APP
  subgraph Railway
    APP[Next.js server<br>pages, forms, callbacks, background worker] --> DB[(PostgreSQL)]
  end
  APP --> PAY[Razorpay or PhonePe]
  APP --> MAIL[Resend email]
  APP <--> STRAVA[Strava]
```

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Prisma 6 with PostgreSQL, zod for input checks, signed cookies with jose. One service, one database.

## Layers

| Folder | Holds | Rule |
| --- | --- | --- |
| `src/app` | Pages, forms (server actions) and callback endpoints | Checks who is asking and what they sent, then calls `src/lib` |
| `src/components` | Shared interface pieces | No database access |
| `src/lib` | Business rules and outside services (payments, email, Strava) | Tested on their own |
| `prisma` | Schema and migrations | Migrations only add |
| `scripts` | Local server, backup, end-to-end check, speed and load tests | Never run against the live database without being told to |

A request passes `src/proxy.ts` (which adds the script policy), the page renders on the server, and `src/lib` reads the database. The signed-in user is read once per request.

## Sign-in

- Email and password (scrypt). Each sign-in creates a row in `Session`; the cookie holds a signed reference to it, lasts 30 days and is `HttpOnly`, `SameSite=Lax` and `Secure`.
- Signing out removes the row. A password change or reset ends every session of the account.
- Two-step sign-in with an authenticator app is offered to everyone. `REQUIRE_ADMIN_2FA=true` makes staff set it up before the admin area opens.
- Under 18: a new member waits until a parent or guardian agrees by email.

## Staff roles

One table in `src/lib/permissions.ts` decides what each role may do. Every admin page, form and download checks it on the server, and a test fails if one does not.

| Role | Can |
| --- | --- |
| Member | No admin area |
| Customer support | Overview, view members, contact inbox |
| Community moderator | Overview, announcements and challenges, inbox |
| Marketing | Overview, announcements and challenges, email members |
| Finance | Overview, view members, view and settle payments |
| Event manager | Overview, events and check-in, email members, settle payments |
| Coach | What coaches could do before roles were split: members, events, training, community, email, inbox, payments |
| Admin | Everything, including roles, deletion, switches, errors and the activity log |

## Plans and paid features

`src/lib/entitlements.ts` is the only place that says what a plan unlocks (Free, Plus, Club Pass, Coach). **Nothing on the site is gated by it yet**: the paid features are still to be built, and everything members use today stays open. A paid plan past its end date counts as Free.

## Feature switches

Set under Admin, System: off, staff only, or on. They take effect within 30 seconds, without a deploy. Current switches: parental consent, page speed measurement, browser error collection, error emails.

## Background work

Runs inside the web server, and is safe if two servers ever run it at once because each claims its work in the database.

| Work | How |
| --- | --- |
| Jobs (event announcements, campaigns, Strava updates) | `Job` table, checked every 30 seconds, one at a time. A failure is retried with growing, randomised gaps; after 6 tries it stops and shows under Admin, System |
| Email | Every message is saved before the first try, retried, and listed under Admin, Send email if it never goes |
| Daily registration report | At midnight, once per day |
| Tidying | Every 6 hours: expired sessions and links, old jobs, logs and readings |

## Payments

The server creates the order and the price. A payment counts only after the signature from the browser return or the webhook is verified with the gateway, and it is claimed in one database step, so it is delivered once even if both arrive. Money taken for something that can no longer be delivered is marked "Need a refund".

## Endpoints

There is no public API. These are the endpoints that are not ordinary pages.

| Path | Method | Who | Purpose |
| --- | --- | --- | --- |
| `/api/health` | GET | Anyone | Says whether the site and database answer |
| `/api/razorpay/webhook` | POST | Razorpay, signed | Payment updates |
| `/api/phonepe/webhook` | POST | PhonePe, authenticated | Payment updates |
| `/payments/return` | GET | The payer's browser | Comes back from the payment page; the gateway is asked for the result |
| `/api/strava/connect`, `/callback` | GET | Signed-in member | Link a Strava account |
| `/api/strava/sync` | POST | Signed-in member | Fetch new activities |
| `/api/strava/webhook` | GET, POST | Strava | Activity changes (checked against Strava before use) |
| `/api/vitals`, `/api/errors` | POST | The site's own pages | Anonymous speed readings and browser errors, limited per address |
| `/api/csp-report` | POST | Browsers | Reports of blocked content, limited per address |
| `/events/[slug]/calendar.ics` | GET | Anyone | Add an event to a calendar |
| `/profile/export` | POST | Signed-in member, with password | Download their own data |
| `/admin/{members,payments,events/[id]}/export` | GET | Staff with that permission | CSV download, recorded in the activity log |

### Changing an endpoint

- Only add: new optional fields are fine; existing ones keep their meaning.
- A breaking change gets a new path (`/api/v2/...`), and the old one stays until its callers have moved.
- Webhook and callback paths are registered with Razorpay, PhonePe and Strava: never rename one without updating them.
- Database changes follow the same rule: add first, remove in a later release.

## Capacity

One server and one database are enough for now. On a developer laptop one server answered about 230 public page requests a second with 100 simultaneous visitors, with no failures (see [TESTING_REPORT.md](TESTING_REPORT.md)). Capacity on Railway has not been measured.

- **Before adding a second server:** move the login and rate limits from memory to a shared store. Jobs, email and the daily report are already safe.
- **Read replicas and partitioning:** not needed at club size. Look again when activities reach the millions.
- **File storage:** needed before members or staff upload photos. Event banners are files in the repository today.

## Not built yet

Google and phone sign-in, Polar, Garmin and COROS, weather and air quality, file storage, WhatsApp and push notifications have no code yet. Each goes in `src/lib` behind its own settings, and stays hidden until those settings exist. See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).
