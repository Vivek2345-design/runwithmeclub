# Running runwithme.club

How to release, roll back, back up, recover and watch the site. First-time setup is in [DEPLOY.md](../DEPLOY.md); settings and outside services are in [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md).

## Release

A push to `main` deploys automatically on Railway.

**Once:** in the Railway web service, open **Settings** and turn on **Wait for CI**, so a commit that fails the GitHub checks does not go live.

Before pushing:

```bash
npm run typecheck && npm run lint && npm test && npm run build && npm run smoke
```

Do not release on the day of an event or while registrations are peaking.

After a release (about 5 minutes):

1. `https://runwithme.club/api/health` shows `{"status":"ok"}`.
2. The home page and the current event page load; you can log in and open Admin.
3. In Railway's logs, search for `"level":"error"`, `[csp]` and `[config]`. Expect nothing new.
4. Admin, Send email: nothing listed under "Emails that have not gone through".
5. When payments changed: make one small real payment and check Admin, Payments.

## Releasing Wave 0

This release changes the database and how staff sign in, so take it slowly.

1. Release on a quiet day, never on an event day.
2. Make a backup and verify it first (see Backups).
3. Push. The migration only adds, and members stay signed in.
4. Open Admin. **System** and **Activity log** should be there. Register for a test event and sign out and in again.
5. Each staff member turns on two-step sign-in (Profile) and keeps the recovery codes somewhere safe. Then set `REQUIRE_ADMIN_2FA=true` in Railway.
6. If someone should see less than a coach does, give them a narrower role (Admin, Members, the person).

## Roll back

Railway, the web service, **Deployments**, pick the last good one, **Redeploy**.

Database migrations only move forward. Keep them additive (new tables, columns, indexes) so the previous release still runs against the new schema. The December 2026 and January 2027 migrations are additive. Two things to know if you roll back past the December ones: a password change no longer ends older sessions, and Strava activities imported since then have ids the old code cannot read.

If you roll back past Wave 0, until you release it again:

- Two-step sign-in is not asked for.
- Under-18 accounts still waiting for a guardian can use the member area.
- Hidden names show on public lists again.
- People with the new roles (support, moderator, marketing, finance, event manager) have no admin area.
- Queued jobs wait; nothing is lost.

## Emergency switches (Railway, Variables)

| If | Set |
| --- | --- |
| The browser blocks something the site needs (`[csp]` in the logs, or a payment window will not open) | `CSP_REPORT_ONLY=true` to log instead of block, then fix `src/lib/csp.ts` |
| Strava is down or over its limit and members are stuck | `REQUIRE_STRAVA=false` |
| A payment gateway is misbehaving | Remove its keys: online payment turns off, registration stays up |
| Database connections run out | `DATABASE_POOL_SIZE` (default 15 per server) |

Switches that need no deploy are under **Admin, System**: parental consent, page speed measurement, browser error collection and error emails.

## Staff accounts

- Give each person the narrowest role that does their job. What each can do is in [ARCHITECTURE.md](ARCHITECTURE.md).
- Lost phone for two-step sign-in: use a recovery code. With none left, another admin presses **Reset two-step sign-in** on that member.
- Admin, **Activity log** shows who changed or downloaded what.

## Backups

Two independent copies are worth having.

1. **Railway's own backups:** Postgres service, **Backups**, turn on daily (depends on your plan).
2. **Your own encrypted copy:** weekly and before each release, from your computer:

```bash
zsh scripts/backup-now.sh
```

It asks for the database's public address (Railway, the Postgres service, **Variables**, `DATABASE_PUBLIC_URL`) and a passphrase, and saves neither. It writes an encrypted file in `backups/`, restores it into a throwaway database on your computer and compares every table. A backup that has not been verified is only a hope. It also works when the live database is a release behind the code.

If there is no `DATABASE_PUBLIC_URL`, the database is private: Postgres service, **Settings**, **Networking**, add public access (TCP proxy, port 5432), and remove it again afterwards. Railway charges for the traffic.

Keep the file and the passphrase in different places. The file holds members' personal details: never commit it, email it or leave it on a shared drive. Delete copies older than you need.

Not included, on purpose: queued emails and work, sign-ins, password-reset and guardian links, and monitoring readings.

## Disaster recovery

Data lost since the last backup is gone, so how often you back up is how much you can lose. Rebuilding takes about 30 minutes.

**The database is lost or damaged**

1. In Railway, add a new Postgres service. Do not point the site at it yet: the first person to sign up on an empty database becomes an administrator.
2. From your computer, restore into the new database, using its public address:

```bash
export PATH="$HOME/.local/node/bin:$PATH"
read -rs "BACKUP_PASSPHRASE?Passphrase: "; export BACKUP_PASSPHRASE; echo
read -rs "RESTORE_DATABASE_URL?New database public URL: "; export RESTORE_DATABASE_URL; echo
npm run restore -- backups/<newest verified file>
```

3. Change the web service's `DATABASE_URL` to the new database and redeploy.
4. Check the release list above. Reconcile payments made since the backup from the Razorpay or PhonePe dashboard (Admin, Payments, Check status).

**A secret leaks:** replace it at the provider and in Railway. Changing `SESSION_SECRET` also signs everyone out, means members must reconnect Strava, and breaks unsubscribe links in emails already sent.

**An admin account is taken over:** another admin suspends it (Admin, Members), which ends its sessions, then resets its password.

**Railway is down:** wait; do not rebuild elsewhere in a hurry. Your encrypted backup and the GitHub repository are enough to move later if needed.

## Watch

- **Uptime:** a free monitor (for example UptimeRobot) on `https://runwithme.club/api/health`, every 5 minutes, with email alerts. It returns 503 when the database does not answer within 3 seconds.
- **Weekly:** Admin, System (new errors, failed jobs, page speed), Railway metrics (memory, CPU, database size), the "not gone through" list under Admin, Send email, and the Resend and Razorpay dashboards.
- **Monthly:** `npm audit --omit=dev` and `npm outdated`; update in a branch and let CI check it.
- **Logs:** server errors are one JSON line with `"event":"request_failed"`, and failed background work with `"event":"job_failed"`; other prefixes are `[email]`, `[payments]`, `[health]`, `[csp]`, `[config]`, `[report]`. The `digest` on an error page matches the `digest` in that line.

## Good to know

- Banner images are cached for a week. To replace one, upload it under a new file name.
- Club totals on the home and About pages refresh once a minute.
- Login limits are kept in the server's memory. That is right for one server; before running two, move them to a shared store.
- Memory stays flat under traffic because of a small fix for Next.js in `src/lib/abort-stacks.ts`. After upgrading Next.js, check in Railway's metrics that memory does not climb steadily with page views.
- **Scale up** when the health monitor slows or Railway shows CPU above 70% for long periods. Give the one server more CPU and memory before adding a second one.
- **Cloudflare:** leave Rocket Loader off (it conflicts with the script policy).
