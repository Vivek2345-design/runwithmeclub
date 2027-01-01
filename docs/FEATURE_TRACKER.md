# Feature tracker

Every feature in the Features and Subscription Plan of 31 December 2026, and the Wave 0 requirements of the Master Development Prompt. Last updated 1 January 2027.

**Implementation:** Not started · In progress · Implemented (live) = on runwithme.club today · Implemented (unreleased) = built, waiting for the next release · Blocked = waiting for an account, approval or payment · Not applicable

**Testing:** Tested = automated tests cover it, plus a browser check where it has a screen · Partly = some of it automated, or checked by hand only · Not tested · – = nothing to test yet. Nothing unreleased has been verified on the live site.

## Wave 0: foundation

### Architecture

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Separate pages, rules, data and outside services | 0 | Medium | Implemented (live): existing layout kept | – | – | Business rules live in `src/lib` |
| One place for plan rules | 0 | High | Implemented (unreleased): nothing gated yet | Tested | Paid features | Checked on the server; nobody who paid gets less |
| Feature switches | 0 | High | Implemented (unreleased) | Tested | – | Off, staff only or on, without a deploy |
| API contracts and versioning | 0 | Medium | Implemented (unreleased): written rules | – | – | Endpoints and who may call them are listed; changes only add |
| Safe, versioned database changes | 0 | High | Implemented (unreleased) | Tested | – | A test blocks destructive migrations and drift |

### Speed

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Caching, parallel queries, paging of long lists | 0 | High | Implemented (live) | Partly | – | Large admin lists load in pages |
| Lazy loading, code splitting, optimised images | 0 | Medium | Implemented (live) | Partly | – | No library shipped to the browser without need |
| Database indexes and connection pool | 0 | Medium | Implemented (live) | Partly | – | Common queries use indexes; pool size can be set |
| No duplicate requests | 0 | Medium | Implemented (live) | Partly | – | Buttons show they are working; payments and emails happen once |
| Virtual scrolling | 0 | Low | Not applicable | – | – | Lists are paged on the server instead |
| Unnecessary re-rendering | 0 | Low | Not applicable | – | – | Pages are rendered on the server; little browser state |
| CDN | 0 | Low | Implemented (live): Cloudflare | Partly | – | Static files are served through it |
| Core Web Vitals (2.5 s, 200 ms, 0.1) | 0 | High | In progress: measuring is built | Not tested | Release, then 28 days of visits | 75th percentile within targets under Admin, System |

### Design and accessibility

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Shared design tokens and components | 0 | Medium | Implemented (live) | – | – | Colours and controls defined once |
| Mobile-first layouts | 0 | High | Implemented (live); new screens unreleased | Partly: 375 px emulation | Real phones | No sideways scrolling or cut-off columns |
| Light and dark themes | 0 | Medium | Implemented (live) | Partly | – | Both readable on every screen |
| Loading, empty, success and error states, retry | 0 | Medium | Implemented (live) | Partly | – | Every screen has them |
| Keyboard, visible focus, reduced motion | 0 | High | Implemented (live) | Partly | – | Usable without a mouse or animation |
| WCAG 2.2 AA | 0 | High | In progress | Partly: automated checks of main pages | Screen-reader and manual audit | A full audit finds no A or AA failure |

### Security

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| OWASP-based review | 0 | High | Implemented: [SECURITY_AUDIT.md](SECURITY_AUDIT.md) | – | Independent test | Findings listed with owners |
| Server-side input checks | 0 | High | Implemented (live) | Tested | – | Every form and endpoint checks what it receives |
| Protection from injection, XSS, CSRF, broken access | 0 | High | Implemented (live); role checks unreleased | Tested | – | Admin screens and downloads all check permission |
| Script policy, security headers, HTTPS | 0 | High | Implemented (live) | Tested | – | Headers present; HTTP redirects to HTTPS |
| Sessions that end on sign-out and reset | 0 | High | Implemented (unreleased) for per-device sessions | Tested | – | A copied cookie stops working after sign-out |
| Refresh-token rotation | 0 | Low | Not applicable | – | – | Sessions are held on the server |
| Single-use, expiring reset links | 0 | High | Implemented (live) | Tested | – | Works once, for one hour |
| Upload checks | 0 | Medium | Implemented (live) | Tested | – | Type, size and content checked |
| Sign-in and endpoint limits | 0 | High | Implemented (live); two-step limits unreleased | Partly | – | Per account and per address |
| Two-step sign-in for staff | 0 | High | Implemented (unreleased) | Tested | Staff set it up, then `REQUIRE_ADMIN_2FA=true` | Admin area asks for a code |
| Staff roles and activity log | 0 | High | Implemented (unreleased) | Tested | – | Each role sees only its screens; changes are recorded |
| Protect secrets and sensitive data | 0 | High | Implemented (live) | Partly | – | No secrets in the code; tokens encrypted or hashed |
| Stronger password hashing | 0 | Medium | Not started | – | Own release | Meets OWASP cost; old passwords upgraded at sign-in |

### Reliability

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Graceful shutdown | 0 | Medium | Implemented: framework default, interrupted jobs retried | Not tested | – | A deploy loses no queued work |
| Error boundaries | 0 | Medium | Implemented (live) | Partly | – | A failed page offers a retry |
| Background jobs: retries, limits, dead letters | 0 | High | Implemented (unreleased) | Tested | – | Failures retried, then visible to admins |
| Payments and announcements happen once | 0 | High | Implemented (live); announcement queue unreleased | Tested | – | A repeated request changes nothing |
| Error monitoring and alerts | 0 | High | Implemented (unreleased) | Tested | Email sending set up | Admins are told about a new error |
| Uptime alerts | 0 | High | Blocked | – | You: an uptime monitor on `/api/health` | An email within minutes of an outage |
| Structured logging | 0 | Low | In progress | – | – | Server and job failures are structured; other logs are not yet |
| Daily backups | 0 | High | Blocked | – | You: turn on Railway Postgres backups | A copy less than a day old exists |
| Tested restore | 0 | High | Implemented (live tool) | Partly: on test data | Run on a real backup | Restored copy matches table by table |
| File storage | 0 | Medium | Not started | – | Storage provider (cost) | Needed before photo uploads |
| Scaling and database review | 0 | Low | Implemented: [ARCHITECTURE.md](ARCHITECTURE.md) | – | – | Says what must change before a second server |
| Staging copy of the site | 0 | High | Blocked | – | You: approve the extra Railway cost | Releases are tried there first |
| Tests on every push | 0 | High | Implemented (live) | Tested | You: turn on "Wait for CI" | A failing commit does not go live |
| Rollback | 0 | Medium | Implemented: written steps | Not tested | – | [OPERATIONS.md](OPERATIONS.md) |

### Privacy

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Consent records and history | 0 | High | Implemented (unreleased) | Tested | – | What was agreed, when and where |
| Download my data | 0 | High | Implemented (unreleased) | Tested | – | Password needed; no secrets inside |
| Delete my account | 0 | High | Implemented (live) | Not tested | Guest event sign-ups removed on request | Personal data gone; payment records kept |
| Hide my name on public lists | 0 | Medium | Implemented (unreleased) | Tested | – | Shows as "Private runner" to others |
| Activity and profile privacy | 0 | Medium | Implemented (live): activities are private; no public profiles yet | Partly | – | Only the member and permitted staff see them |
| Hide home location on shared routes | 1 | High | Not applicable yet: no route maps | – | Build with route maps | Start and end trimmed |
| Age check and parental consent (16–17) | 0 | High | Implemented (unreleased) | Tested | Email sending set up | New under-18 members wait for a guardian |
| Legal review of privacy, consent and payments | 0 | High | Blocked | – | You: a lawyer | Wording approved |

## Wave 1

### A. Look and feel

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| New home page | 1 | Medium | Not started | – | – | Says what the club offers anywhere in the world |
| Bottom navigation on phones | 1 | High | Not started | – | – | Main screens one tap away |
| Installable app, offline run logging | 1 | High | Not started | – | – | Installs; a run logged offline syncs later |
| Push notifications | 1 | Medium | Not started | – | Own push keys (free), consent | Opt in and out; delivered |
| Product analytics | 1 | Medium | Not started | – | Decide: own database or a service | No personal tracking without consent |
| Search-engine friendly event pages | 1 | Medium | Implemented (live) | Partly | – | Structured data, canonical link, sitemap |

### B. Joining and Today

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Sign in with Google | 1 | High | Not started | – | You: Google sign-in client | One account per email |
| Sign in with phone code | 1 | Medium | Not started | – | Text message provider (paid) | Code expires; limited tries |
| Short signup for any country | 1 | High | Not started | – | – | Address and size asked only when needed |
| Three setup questions | 1 | Medium | Not started | – | – | Goal, days and tracker saved |
| Today screen | 1 | High | Not started: dashboard shows streak, week and events | – | – | Workout, weekly goal, streak, next event |
| Weather and air quality advice | 1 | Medium | Not started | – | Data provider | Shows source and time; never guesses |

### C. Tracking

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Strava optional | 1 | High | Implemented as a setting: **currently required when Strava keys are set** | Tested | Your decision: `REQUIRE_STRAVA=false` | Members can use everything without Strava |
| GPX upload | 1 | Medium | Implemented (live) | Tested | – | Distance, time and elevation read correctly |
| TCX and FIT upload | 1 | Medium | Not started | – | – | Same as GPX |
| Polar | 1 | Medium | Not started | – | You: Polar client | Runs arrive automatically |
| Garmin and COROS | 1 | Medium | Blocked | – | You: program approval | Runs arrive automatically |
| Same run from two apps counted once | 1 | High | Not started: only repeat Strava imports and GPX re-uploads are caught | – | – | One activity per real run |
| Run page with map, splits and charts | 1 | Medium | Not started | – | Map provider | Home hidden; heart rate when present |
| Records and goals | 1 | Medium | Implemented (live) | Partly: records tested, goals not | – | Correct after every new run |
| Activity privacy controls | 1 | Medium | Not started | – | – | Each activity private or shared |

### D. Events and results

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Register, pay, receipt, waitlist, check-in, calendar | – | High | Implemented (live) | Partly: payment gateway not retested | – | Never overfills; paid once |
| Distance categories with own prices | 1 | High | Not started | – | – | Places and price per category |
| Early-bird prices and coupons | 1 | High | Not started | – | – | Priced on the server |
| Family and group registration | 1 | Medium | Not started | – | – | One payment, each person listed |
| Bib numbers | 1 | High | Not started | – | – | No duplicates under load |
| QR ticket and QR check-in | 1 | High | Not started | – | – | Each ticket checks in once |
| Results import (CSV, Excel) and results page | 1 | High | Not started | – | – | Errors shown before publishing; ranked by gender and age |
| Chip and gun time, result statuses | 1 | Medium | Not started | – | – | Finished, did not finish, disqualified |
| Finisher certificates | 1 | Medium | Not started | – | – | Downloadable by the finisher |
| Results linked to accounts | 1 | Medium | Not started | – | Verified email or claim code | Only the right runner can claim |
| My registrations, self-service | 1 | Medium | Not started: My events lists account registrations | – | – | Change or cancel without asking |

## Wave 2

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Runner number and opt-in public profile | 2 | Medium | Not started | – | – | Nothing public until switched on |
| Lifetime history, verified results, result labels | 2 | Medium | Not started | – | Wave 1 results | Self-reported, document-checked or verified |
| Badges, share cards, premium designs | 2 | Low | Not started | – | Plans | Shares only what the runner chose |
| Workouts assigned by a coach | 2 | High | Implemented (live) | Not tested | – | Runner sees and completes them |
| Plan library (couch to 5K to ultra and trail) | 2 | High | Not started | – | Coach content | 5K free, the rest Plus |
| Plans that adjust to race date and missed runs | 2 | Medium | Not started | – | Plan library | No medical or performance promises |
| Pace calculator and race predictor | 2 | Low | Not started | – | – | Says it is an estimate |
| Load, trends and zones | 2 | Medium | Not started: fitness, fatigue and form shown today | Partly | – | Plus only |
| Calendar sync | 2 | Low | Not started | – | – | Workouts appear in Google or Apple calendar |
| Coach workspace and appointments | 2 | High | Not started | – | – | Athletes, plan builder, comments, who is behind |
| Coach and runner messaging | 2 | Medium | Not started | – | Moderation rules | Coach plan only |
| Razorpay Subscriptions, UPI AutoPay | 2 | High | Blocked | – | You: switch on Subscriptions | Renews and cancels correctly |
| International card payments | 2 | Medium | Blocked | – | You: Razorpay international activation | Charged in the shown currency |
| Trial, upgrade, downgrade, cancel, grace, reminders | 2 | High | Not started | – | Subscriptions | Self-service; no charge without agreement |
| Coupons and founding offer | 2 | Medium | Not started | – | Subscriptions | First 500, kept while subscribed |
| GST invoices, refunds, reconciliation | 2 | High | Not started | – | Your GST details | Matches the gateway |
| Move Member to Club Pass, Performance to Coach | 2 | High | Not started | – | Reviewed plan | Nobody loses what they paid for |
| Coach seats and waiting list | 2 | Medium | Not started | – | – | Never oversold |
| Announcements, groups, challenges, leaderboard | 2 | Medium | Implemented (live) | Partly | – | Keep working |
| Feed with cheers and comments | 2 | Medium | Not started | – | Moderation | Share is opt in |
| Circles and city chapters | 2 | Low | Not started: pace groups exist | – | – | Join and leave freely |
| Weekly challenge in each time zone | 2 | Low | Not started | – | Member time zone | Same week wherever you are |
| Invite a friend | 2 | Low | Not started | – | – | No spam; limits |
| Report, block and moderation queue | 2 | High | Not started | – | Needed before any feed | Staff act on reports |
| WhatsApp reminders | 2 | Medium | Blocked | – | You: WhatsApp Business account | Opt in only |
| Notification preferences | 2 | Medium | Not started: event emails can be switched off | – | – | Each kind switchable |

## Wave 3

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Virtual races, certificates, medals | 3 | Medium | Not started | – | Wave 1 results | Proof checked; medals tracked |
| Race finder and reviews | 3 | Low | Not started | – | Content | Filters by country, date, distance, terrain |
| Training articles and editor | 3 | Medium | Not started | – | Writers | Search-engine friendly |
| Points and partner rewards | 3 | Low | Not started | – | Partners | Points cannot be forged |
| Shoe mileage tracker | 3 | Low | Not started | – | – | Reminder at a chosen distance |
| Photo gallery searchable by bib | 3 | Low | Not started | – | File storage | Consent for photos |
| Transfer or defer an entry | 3 | Low | Not started | – | – | Rules set per event |
| Year in review | 3 | Low | Not started | – | A year of data | Private unless shared |
| Hindi and other languages | 3 | Medium | Not started | – | Translator | Whole member journey |
| Currencies, date formats, time zones | 3 | Medium | Not started | – | – | Shown in the member's own |
| World map, city level only | 3 | Low | Not started | – | Map provider | Never finer than a city |
| AI weekly summary and plan explanations | 3 | Low | Not started | – | Decide provider and cost | No Strava data; says what it used |

## Admin

| Feature | Wave | Priority | Implementation | Testing | Dependencies | Acceptance criteria |
| --- | --- | --- | --- | --- | --- | --- |
| Members, events, payments, campaigns, inbox | – | High | Implemented (live) | Partly | – | Keep working |
| Dashboards: signups, active runners, revenue, churn | 2 | Medium | Not started: a basic overview exists | – | Subscriptions | Figures match the records |
| Segments and automatic messages | 2 | Medium | Not started: group and event audiences exist | – | Consent | Unsubscribes always honoured |
