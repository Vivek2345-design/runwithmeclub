# Security review

1 January 2027. A review of this repository against the OWASP Top 10 (2025), with automated tests, a dependency check and a look at the live site's response headers. **It is not a penetration test.** This file is kept free of attack detail because the repository is public.

## Summary

No high-severity weakness is known in the application's own code. The open items are listed below, the most important first. Items marked *unreleased* are built and tested but not yet on the live site.

## Against the OWASP Top 10

| Area | What protects the site | Still open |
| --- | --- | --- |
| A01 Broken access control | Every admin page, form and download checks a named permission on the server, and a test fails if one does not (*unreleased*). Members read only their own records. Private confirmation pages use unguessable links | – |
| A02 Security misconfiguration | The live server will not start with missing or weak settings. Security headers, HTTPS redirect and HSTS (seen on the live site) | Inline styles are allowed by the script policy |
| A03 Software supply chain | Few dependencies, locked versions, a critical advisory fails the tests | 4 "high" advisories in Prisma's command-line tool |
| A04 Cryptographic failures | Passwords hashed with scrypt. Strava tokens and two-step secrets encrypted. Reset and consent links stored only as hashes. Signed, `HttpOnly`, `Secure` cookies. Encrypted backups | Password hashing cost (item 1) |
| A05 Injection | Database queries are parameterised. Page output is escaped. CSV downloads are protected against spreadsheet formulas. A nonce-based script policy | – |
| A06 Insecure design | Prices come from the server. A payment is verified with the gateway and counted once. Places cannot be oversold. Limits on forms and endpoints | Email addresses are not verified at signup |
| A07 Authentication failures | Limits per account and per address on sign-in, codes and resets. Reset gives the same answer for any address. One-use, one-hour links. Two-step sign-in and sessions that can be ended (*unreleased*) | Staff two-step not yet required |
| A08 Software and data integrity | Payment callbacks are signed and checked. Strava notices are confirmed with Strava. Database changes are reviewed by a test | "Wait for CI" should be on |
| A09 Logging and alerting | Staff activity log, error reports with an email to admins (*unreleased*), one structured line per server error | No uptime alert yet; failed sign-ins are not recorded |
| A10 Exceptional conditions | Error pages show no internals. The health check fails when the database does. Failed work is retried, then shown to admins. Money that cannot be delivered is flagged for refund | – |

## Open items

| # | Item | Severity | Who | What to do |
| --- | --- | --- | --- | --- |
| 1 | Password hashing uses the default cost, below current OWASP guidance | Medium | Developer | Raise it and upgrade each password at next sign-in, in a release of its own so it can be rolled back |
| 2 | Staff two-step sign-in is optional until switched on | Medium | Owner | Every staff member sets it up, then set `REQUIRE_ADMIN_2FA=true` |
| 3 | The GitHub repository is public | Medium | Owner | Make it private; these documents describe the system |
| 4 | Email addresses are not verified at signup | Medium | Developer | With Google and phone sign-in (Wave 1) |
| 5 | Guardian consent is an email link: it does not check who the guardian is or their age | Medium | Owner and lawyer | Ask whether India's rules on verifiable parental consent need more |
| 6 | Club event emails are on by default for new members | Medium | Owner and lawyer | Consent rules may require members to opt in |
| 7 | No independent penetration test | Medium | Owner | Commission one before paid plans open |
| 8 | Login and rate limits live in memory | Low | Developer | Move to a shared store before adding a second server |
| 9 | Dependency advisories in Prisma's command-line tool | Low | Developer | Not reachable from web requests; fixed by a major Prisma upgrade, to be planned |
| 10 | Age is what the member types | Low | Owner | Accepted unless legal advice says otherwise |

## Fixed in the Wave 0 work (unreleased)

- Signing out now ends the session on the server; members can see and end sessions on other devices.
- Two-step sign-in with recovery codes.
- Staff access split by role, with an activity log; downloads of member data are recorded.
- Members can hide their name on public lists, and download their own data with their password.
- New members under 18 wait for a parent or guardian.

## Privacy notes

- Download and account deletion cover account data. Event sign-ups made without an account are handled on request, because an email address alone does not prove who is asking.
- Payment records are kept after an account is deleted, for accounting.
- Speed readings and error reports carry no name, account or cookie, and are deleted after 35 and 90 days.

## Reporting a problem

Email the club's contact address (on the Contact page). Please do not open a public issue for a security problem.
