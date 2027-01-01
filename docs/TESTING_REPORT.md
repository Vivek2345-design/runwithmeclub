# Testing report

## Payments through the Razorpay API only (2 January 2027, not yet released)

| Check | Result |
| --- | --- |
| Type check, lint, build | Pass |
| Unit and integration tests | 273 of 273 pass (44 files) |
| End to end against the built site | 19 of 19 pass |
| In a browser, with a stand-in for Razorpay: a fee typed only in "Fee (₹)" is charged and confirmed; an optional add-on is paid; two different amounts are refused without losing what was typed | Pass |
| A real or test-mode Razorpay payment | Not done |

## Wave 0

1 January 2027. Tested on a developer machine (Apple M4, Node 22) with sample data, then released the same evening. The sections below are from before the release.

## Automated checks

Run on a clean copy of exactly the files that would be committed, in the same order GitHub runs them.

| Check | Result |
| --- | --- |
| Install, type check, lint, build | Pass |
| Unit and integration tests, on a real PostgreSQL | 272 of 272 pass (44 files) |
| End to end against the built site (`scripts/smoke.mjs`) | 19 of 19 pass, no server errors |
| Dependency audit | No critical advisory; 4 "high" in Prisma's command-line tool |
| Backup and restore, rehearsed on a database built like the live one, with sample data | Pass, including restore into this release |

## User journeys

| Journey | Covered | Not covered |
| --- | --- | --- |
| Signup, including under 18 | End to end | Delivery of the real guardian email |
| Recording and importing runs | A run logged end to end; GPX reading tested | Strava with real data |
| Event registration and payment | Registration end to end; payment rules tested with stand-ins | A real or test-mode gateway payment in this round |
| Coach assigns a workout | – | No automated test |
| Privacy: download my data | End to end | – |
| Delete my account | – | No automated test |
| Staff permissions | Tests for every admin page and download; one role end to end | – |
| Bibs, results, certificates, subscriptions, messaging | – | Not built yet |

## Browser and accessibility

Checked in a Chromium browser: signup, profile, two-step setup, guardian pages, dashboard, events, leaderboard, privacy, and the admin overview, members, member, system and activity log pages.

As a 375 px phone, a script checked them and most other public pages for one main heading, no sideways scrolling, controls at least 24 px, labelled fields and text contrast. Text contrast was checked again in dark mode (signup in light only). Fixed on the way: missing main headings, small links, and tables cut off on phones. It still flags the selected tab on two pages; that is a false alarm, as the tab's background is drawn by a separate element.

**Not done:** a screen reader, a full WCAG 2.2 AA audit, Safari, Firefox and real phones.

## Speed

Server time for each page is unchanged: public pages 5 to 13 ms, the dashboard 25 ms, the admin overview 68 ms. Signed-in pages make one more database query (so sessions can be ended), and each page loads about 3 KB more JavaScript (error and speed monitoring).

Load test, the live release and this one side by side on the same machine, two rounds each:

| Test | Live release | This release |
| --- | --- | --- |
| Public pages, 100 visitors at once: requests a second | 228, 237 | 237, 239 |
| Public pages: 95th percentile | 477, 455 ms | 461, 458 ms |
| Dashboard, 25 at once: requests a second | 82, 82 | 83, 81 |
| Dashboard: 95th percentile | 394, 372 ms | 373, 378 ms |

No request failed. Real visitors' Core Web Vitals and the capacity of the Railway server have not been measured.

For reference, the speed pass released earlier on 1 January took the public-page mix from 177 to 314 requests a second (95th percentile 705 to 376 ms) and a large admin event page from 166 to 13 ms.

## Live site as it is today

HTTP redirects to HTTPS; the script policy, HSTS and other security headers are sent; the health check answers; public pages carry their own canonical link.

## Still to verify at release

- Done at release: the database migration (the site came up healthy on it, after a backup).
- Still open: the signed-in admin area on the live site, emails from the new features, and one real payment.
- That a deploy while work is queued loses nothing.

## Repeat it

```bash
npm run typecheck && npm run lint && npm test && npm run build && npm run smoke
```
