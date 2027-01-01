# Changelog

Newest first. "Unreleased" is built and tested but not yet on the live site.

## Unreleased: every payment through the Razorpay API

### Changed
- Registration fees and add-ons are paid only in the Razorpay checkout window on this website.
- A fee typed in **Fee (₹)** on an open-registration event is now collected (before, it was only displayed).
- Razorpay is used whenever its keys are set, even if PhonePe keys are also present.

### Removed
- The event fields "Razorpay Payment Button ID" and "Add-on payment link". Payments made on an old Payment Button or Link are no longer picked up by the site. The stored values are kept; no database change.

## Wave 0 foundations

### Added
- Two-step sign-in with an authenticator app and recovery codes. It can be required for staff.
- A list of signed-in devices, with "sign out" for each.
- Staff roles (customer support, community moderator, marketing, finance, event manager, coach, admin), each with its own screens.
- Admin, **Activity log**: what staff changed and downloaded.
- Admin, **System**: feature switches, errors, failed background jobs, and page speed measured on real visits.
- "Download my data" and "Hide my name on public lists" in Profile.
- Parent or guardian consent for new members under 18, and an agreement box for under-18 event entries.
- A record of consents.
- A background job queue with retries.
- A one-command backup that checks itself (`zsh scripts/backup-now.sh`). It works on a database that is a release behind the code.
- Collection of browser errors and page speed, without names or cookies.
- One place that decides what each plan unlocks. Nothing is behind a plan yet.
- These documents: roadmap, tracker, architecture, database, security, testing, setup and changelog.

### Changed
- Signing out ends the session on the server, so a copied cookie stops working.
- Event announcements, email campaigns and Strava updates go through the job queue.
- Privacy policy updated for all of the above.
- Accessibility: one main heading on each public page, larger tap targets, headings no longer hidden under the top bar.
- Admin tables that are new in this release stack on phones.
- Event pages load less code.

### Database
- One migration, `20270101000000_wave0_foundations`. It only adds columns and tables.

### Before releasing
- Read "Releasing Wave 0" in [OPERATIONS.md](OPERATIONS.md).

## 1 January 2027

- Past events section, a "Registration closed" status, and the home page shows only events open for sign-up.
- New club logo and site icons.
- Speed, security and reliability pass: lighter admin pages, database indexes, paged lists, a script policy and security headers, reset and password changes end sessions, a saved-and-retried email queue, health check, encrypted backups, tests on every push.

## 31 December 2026

- Page transitions and a smoother registration form.

## 29 and 30 December 2026

- Payment in a window on the event page, confirmed only once paid.
- Minimum age per event, event banners, daily registration report, contact form spam protection, bulk delete and block in the inbox.

## 10 to 15 December 2026

- Open registration without an account, Razorpay and PhonePe payments, legal business name across the site.

## 8 to 16 November 2026

- First release: public site, member area and admin area; Strava; email announcements and new-event popups.
