# Deploying RunWithMeClub to Railway

Domain: **runwithme.club** · Club email: **connect@runwithme.club** · Host: **Railway** · Email sending: **Resend**

Do the steps in order. Anything marked **[you]** needs your accounts or payment details. The app code is already prepared (Postgres, health check, migrations on deploy, startup safety checks).

> Never paste secrets (API keys, passwords, database URLs) into chat or commit them to GitHub. Put them only in Railway's *Variables* tab. The `.env` file is git-ignored.

---

## 1. Put the code on GitHub [you]

1. Create a **private** repository on github.com (for example `runwithmeclub`). Do not add a README or .gitignore there.
2. In the project folder:

```bash
git add -A
git status          # check that .env, .dev-credentials.txt and .pgdata are NOT listed
git commit -m "RunWithMeClub website"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/runwithmeclub.git
git push -u origin main
```

If `git status` lists `.env` or `.dev-credentials.txt`, stop and tell me.

## 2. Create the Railway project [you]

1. Sign up at railway.com and add a payment method (the Hobby plan is enough to start).
2. **New Project -> Deploy from GitHub repo** -> pick `runwithmeclub`. The first build may fail until variables are set. That is expected.
3. In the same project: **+ New -> Database -> Add PostgreSQL**.

## 3. Set variables on the web service [you]

Open the web service -> **Variables** and add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | click **Add reference** and pick the Postgres service's `DATABASE_URL` |
| `APP_URL` | `https://runwithme.club` (no trailing slash) |
| `SESSION_SECRET` | a long random string. Generate one with `openssl rand -base64 48` |
| `RESEND_API_KEY` | from step 5 |
| `EMAIL_FROM` | `RunWithMeClub <connect@runwithme.club>` |

Leave `ADMIN_EMAILS`, `STRAVA_*` empty for now. See "First admin" below for why.

The app refuses to start with a missing/weak `SESSION_SECRET`, a non-https `APP_URL`, or a localhost database, so a misconfiguration fails loudly instead of running unsafely.

## 4. Connect the domain [you]

1. Web service -> **Settings -> Networking -> Custom Domain** -> add `runwithme.club`, then also `www.runwithme.club`.
2. Railway shows a DNS target (a `*.up.railway.app` name) and sometimes a TXT verification record.
3. At your domain registrar's DNS settings add exactly what Railway shows.
   - **`www`** -> a `CNAME` record to the Railway target.
   - **Root (`runwithme.club`)** -> many registrars do not allow a CNAME on the root. If yours does not, use **Cloudflare** (free): add the domain to Cloudflare, switch your registrar's nameservers to the two Cloudflare gives you, then add the records there (Cloudflare supports root CNAME flattening). Set the proxy to **DNS only** (grey cloud) for the Railway records at first.
4. Wait for Railway to show the domain as verified and issue HTTPS (usually minutes, up to an hour).

## 5. Email: sending and receiving [you]

**Sending (Resend, free for up to ~3,000 emails/month):**
1. Sign up at resend.com -> **Domains -> Add Domain** -> `runwithme.club`.
2. Add the DNS records Resend lists (SPF, DKIM, and optionally DMARC) at your DNS provider. Click **Verify**.
3. **API Keys -> Create** (sending access only) and paste it into Railway as `RESEND_API_KEY`.

**Receiving (so `connect@runwithme.club` really works):** replies and contact-form notifications go to this address, so it needs a mailbox. Easiest free option: **Cloudflare Email Routing** (Email -> Email Routing) to forward `connect@runwithme.club` to your own inbox. Or use Google Workspace / Zoho Mail if you want a real shared mailbox for your team.

## 6. First deploy and first admin [you]

1. Railway redeploys when variables change. Watch **Deployments**; the app applies any pending database migrations each time it starts, and `/api/health` only reports ok once the tables exist.
2. Open `https://runwithme.club`. The database is empty (no demo data).
3. **Immediately** go to `/signup` and create your own account. **The first account on an empty database becomes the admin.** Do this before you share the link with anyone.
4. Log in, open `/admin`, and add your real pace groups, events and a welcome announcement. Invite a teammate: they sign up normally, then you open Admin -> Members and make them a Coach (or Admin).

Do not set `ADMIN_EMAILS` on the live site: email addresses are not verified at signup, so anyone could claim a listed address before its owner does.

## 7. Test it like a member [you]

- Sign up with a second email, register for an event, cancel, and check the confirmation emails arrive.
- Use **Forgot password** and complete the reset from the email link.
- Send a message through **Contact** and confirm it reaches `connect@runwithme.club`.
- Upload a small `.gpx` file in **Log activity**.

## 8. Backups and monitoring [you]

- **Backups:** in Railway, open the Postgres service and enable **Backups** if your plan offers them. Also take a manual copy now and then. From your laptop (needs `psql` tools; copy `DATABASE_PUBLIC_URL` from the Postgres service's Variables):

```bash
pg_dump "$DATABASE_PUBLIC_URL" --no-owner -f runwithmeclub-backup-$(date +%F).sql
```

- **Uptime alert:** create a free monitor at uptimerobot.com for `https://runwithme.club/api/health` with email alerts to you.

## 9. Updating the site later

Change the code, then `git push`. Railway rebuilds, the new version applies pending migrations (`prisma migrate deploy`) as it starts, and then goes live. If a deploy breaks something, use **Deployments -> Rollback** (database migrations are forward-only, so keep schema changes backwards compatible).

## 10. Turning on Strava later (optional)

1. Check your Strava API app's athlete capacity at strava.com/settings/api (new apps start with a very small cap) and read Strava's API terms.
2. Set the Strava app's **Authorization Callback Domain** to `runwithme.club`.
3. Add `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and a random `STRAVA_WEBHOOK_VERIFY_TOKEN` in Railway.
4. Register the webhook once: `node --env-file=.env scripts/strava-webhook.mjs create` (with those values and `APP_URL=https://runwithme.club` in your local `.env`).

## New-event announcements (email + popup)

When an admin creates a published, upcoming event, the **Notify all members** box (ticked by default) emails every active member who hasn't unsubscribed, except the person who created it, and shows each of them a one-time "New event" popup the next time they visit. Each event is announced only once; a draft is announced when it is first published with the box ticked. Members can opt out in Profile or with the unsubscribe link in every email.

**Mind your Resend limits.** The free Resend plan allows about 100 emails per day and 3,000 per month. One announcement sends one email per member, so a club with more than 100 members will hit the daily cap on a single announcement (the rest are dropped and the server log says how many failed). Upgrade the Resend plan before your membership grows past that, or announce fewer events by unticking the box for minor ones.

## Sending emails on demand ("Email" buttons)

Admins and coaches can email members from four places: **Announcements** (Email this to members), an **event** page (Email members about this event, with an option for only the people registered), **Pace groups** (Email this group), and the **Send email** page for anything else. Every message goes to the chosen audience only, skips members who unsubscribed, starts with the member's first name and ends with an unsubscribe link. The composer shows how many people it will reach and asks for confirmation, "Just me" sends a test first, an identical resend within two minutes is blocked, and each person can send at most 10 emails per hour. **Send email** keeps a log of everything sent (who, to whom, how many were accepted). These emails count against the same Resend limits as above.

## Strava is mandatory for members (on by default)

Once `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` are set, **every member must connect Strava**. Signup ends by sending the new member straight to Strava; until they connect, member pages and event registration redirect to a "Connect with Strava" page. Profile and the public pages stay available, admins and coaches are exempt, and members can't disconnect. With no Strava keys the requirement is off, so a missing key can never lock everyone out.

To turn it off, set `REQUIRE_STRAVA` to `false` in Railway.

**Strava caps new apps at a very small number of athletes (often just you) until they approve it.** Until then, only that many members can complete signup and use the member area. Request a higher limit in Strava's developer program and follow their branding guidelines **before** you open signups. If you need members in sooner, set `REQUIRE_STRAVA=false` until Strava approves.

## Signup collects member details

Signup asks for name, email, password, date of birth (minimum age 16), contact number, T-shirt size, complete address, city, state and pincode. Members can edit everything except date of birth in Profile; admins see all of it in Members and in the CSV exports (the event attendee CSV includes T-shirt size for kit planning). Accounts created before this change have these fields blank until the member fills them in.

## Payment Button payments (no API keys)

To have Payment Button or Link payments marked paid automatically, add only a webhook in Razorpay (Live mode): URL `https://runwithme.club/api/razorpay/webhook`, a secret of your own, event `payment.captured`; put the same secret in Railway as `RAZORPAY_WEBHOOK_SECRET`. A payment is matched to a registration when the amount is exactly the add-on price and the payer's email (or else mobile) matches one unpaid registration. Anything else appears in Admin -> Payments for you to check. Payments made before the webhook existed must be marked paid by hand.

## Online payments with PhonePe

PhonePe is used as soon as `PHONEPE_CLIENT_ID` and `PHONEPE_CLIENT_SECRET` are set (it takes priority over Razorpay). The payer goes to PhonePe's page and comes back to the site.

1. Get **Payment Gateway** (not just a shop QR code) activated on your PhonePe Business account, with `runwithme.club` as the website. Copy the Client ID, Client Secret and Client Version from its developer settings.
2. In Railway set `PHONEPE_CLIENT_ID`, `PHONEPE_CLIENT_SECRET`, `PHONEPE_CLIENT_VERSION`, and `PHONEPE_ENV`: `sandbox` with test credentials, `production` with live ones. Never paste keys into chat or commit them.
3. In the PhonePe dashboard add a webhook: URL `https://runwithme.club/api/phonepe/webhook`, authentication **SHA (username and password)**, events `checkout.order.completed`, `checkout.order.failed`, `pg.refund.completed`, `pg.refund.failed`. Put the same username and password in Railway as `PHONEPE_WEBHOOK_USERNAME` and `PHONEPE_WEBHOOK_PASSWORD`.
4. Pay for something yourself, check Admin -> Payments, then refund it from PhonePe and check it shows as Refunded.

The site never trusts a webhook or the return redirect on its own: it asks PhonePe for the order status before marking anything paid. If a payment looks stuck, use **Check status** in Admin -> Payments.

## Online payments with Razorpay

Payments are **off** until `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set. Once on: events with a fee (and no external registration link) must be paid before registering, and members can buy a Member or Performance month on the Membership page.

1. Create a Razorpay account at razorpay.com. You can use **Test mode** immediately; live mode needs KYC and a website review (they check the Contact, Terms, Privacy and Refund pages).
2. Edit `/refunds` (`src/app/(site)/refunds/page.tsx`) so it states your real rules. The figures there are placeholders. Check the plan prices in `src/lib/brand.ts` too.
3. Razorpay Dashboard -> Account & Settings -> API Keys: generate **test** keys and put them in Railway as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Never paste them into chat or commit them.
4. Dashboard -> Webhooks -> Add: URL `https://runwithme.club/api/razorpay/webhook`, a long random secret (also set it as `RAZORPAY_WEBHOOK_SECRET`), events `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`. Without the webhook, a member who closes the window right after paying may not be registered.
5. Test a paid event with Razorpay's test cards/UPI from their documentation, check Admin -> Payments, then switch to live keys and add the webhook again in live mode.

Notes: memberships are one-off monthly payments (no auto-renewal), and a lapsed date does not downgrade the plan automatically (watch "Memberships expiring soon" in the admin overview). Cancelling a paid registration does not refund automatically; refund from the Razorpay dashboard. Payments marked "Need a refund" are ones where money arrived but the place was gone.

## Costs (approximate, check current pricing)

- Railway Hobby: about US$5/month plan, with usage for the app + Postgres typically landing around US$5-10/month at club scale.
- Resend: free tier is enough at club size.
- Domain: already yours.

## Known limits

- Logins, password resets and the contact form are rate-limited in memory, which is fine for one server but resets on restart. Move to Redis if you ever run several instances.
- Email addresses are not verified at signup (a password-reset email still only reaches the real owner).
- There is no online payment yet; memberships and event fees are recorded by admins. Razorpay is the natural next step.
- Event reminder emails (for example "tomorrow's run") need a scheduled job; registration and waitlist emails already work.

## Open registration events (no account needed)

In Create/Edit Event, tick **Open registration** to show a short public form (name, email, mobile, gender, emergency contact), with an optional close date, paid add-on (e.g. breakfast), waiver and map link. Capacity limits the number of registrations. Each person gets a private confirmation link by email, where they can pay for the add-on (needs Razorpay) or cancel. Admins see the list on the event page, can mark add-ons paid by hand (cash/UPI at the venue) and export CSV. Cancelling doesn't refund automatically.
