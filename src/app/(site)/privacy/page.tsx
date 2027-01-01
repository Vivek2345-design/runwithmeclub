import type { Metadata } from "next";
import { Legal } from "@/components/Legal";
import { BRAND, CONTACT_EMAIL } from "@/lib/brand";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };
export const dynamic = "force-dynamic";

// TEMPLATE: have a lawyer review this before launch (India's DPDP Act 2023 applies to personal and health-related data).
export default function PrivacyPage() {
  return (
    <Legal title="Privacy policy" updated="January 2027">
      <p>This policy explains what {BRAND} collects, why, and the choices you have.</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Account and contact details:</b> your name, email, an encrypted password, date of birth, contact number, complete address (city, state and pincode) and T-shirt size. You may also add a bio and an emergency contact.</li>
        <li><b>Event registration without an account:</b> name, email, mobile number, gender and an emergency contact, used to run that event and for safety. Ask us to delete them at any time.</li>
        <li><b>Training data:</b> runs you log, upload or import, including date, distance, time, elevation and heart-rate or power summaries. If you upload a GPX file we keep only the summary, not the route points.</li>
        <li><b>Club activity:</b> event registrations and attendance, challenge results, goals and workouts assigned to you.</li>
        <li><b>Messages:</b> anything you send us through the contact form.</li>
        <li><b>Sign-in and security:</b> which devices and browsers are signed in to your account and when they were last used, shown to you on your Profile page. If you switch on two-step sign-in, we keep the key for your authenticator app (encrypted) and your recovery codes in a form that cannot be read back.</li>
        <li><b>Consents:</b> what you agreed to or withdrew, and when.</li>
        <li><b>How the website performs:</b> how quickly pages load and what goes wrong, with the page address but without your name, account, cookies or anything you type. Speed readings are deleted after 35 days, and error reports 90 days after the error last happens.</li>
        <li><b>Strava{env.requireStrava ? " (required for members)" : " (optional)"}:</b> {env.requireStrava ? "members connect Strava, and we receive their activities with their permission (read-only access). " : "if you connect Strava, we receive your activities with your permission. "}Access tokens are stored encrypted. You can revoke access at any time in your Strava settings, and we then delete the Strava activities we imported.</li>
      </ul>
      <h2>How we use it</h2>
      <p>Date of birth is used to confirm the minimum age to join and to place runners in age categories. Contact number, address and T-shirt size are used to organise events, send club and race kits, and reach you about events or safety. We email members when a new event is added; you can switch these emails off in Profile or with the unsubscribe link in each email. To run the club: show you your progress, organise events, coach you, and display the leaderboard. We do not sell your data and we do not show ads.</p>
      <h2>Members under 18</h2>
      <p>Members must be at least 16. For anyone under 18 we ask for a parent&rsquo;s or guardian&rsquo;s consent, and a new member cannot use member features until it is given. We ask for the guardian&rsquo;s name and email address, send them a link, and keep their answer. If they refuse, the account and the details with it are deleted. When someone under 18 registers for an event without an account, we record that a parent or guardian agreed.</p>
      <h2>Who can see it</h2>
      <ul>
        <li><b>You</b> can see all of your own data.</li>
        <li><b>Club staff</b> can see what their job needs: for example coaches see members&rsquo; profiles, activities and registrations, and event managers see event registrations. We keep a record of what staff change or download, for two years.</li>
        <li><b>Other members and the public</b> see only your first name and last initial on leaderboards and event attendee lists, along with the totals shown there. You can switch your name off in Profile; you then appear as &ldquo;Private runner&rdquo;.</li>
      </ul>
      <h2>Cookies</h2>
      <p>We use essential cookies only: one keeps you signed in, and one lasts a few minutes while you finish two-step sign-in. If you choose a theme, a browser setting remembers it. We do not use advertising or tracking cookies.</p>
      <h2>Your choices</h2>
      <p>From your Profile page you can edit your details, download a copy of your data, sign out other devices, and delete your account, which removes your profile, activities and registrations. For any other request, email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      <h2>Service providers</h2>
      <p>We use trusted providers to run the site: Railway (hosting and database), {env.paymentGateway === "PHONEPE" ? "PhonePe" : "Razorpay"} (online payments: card, bank and UPI details are entered with the payment provider and never reach our servers; we keep the amount, date and payment reference, also after an account is deleted, for accounting) and Resend (sending emails such as password resets and event confirmations). They process data only on our behalf to provide these services.</p>
      <h2>Security</h2>
      <p>Passwords are hashed, Strava tokens are encrypted, two-step sign-in is available, and access to member data is limited to club staff according to their role. No system is perfectly secure, so please use a strong, unique password.</p>
    </Legal>
  );
}
