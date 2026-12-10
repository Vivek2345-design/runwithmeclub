import type { Metadata } from "next";
import { Legal } from "@/components/Legal";
import { CONTACT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = { title: "Refund and cancellation policy", alternates: { canonical: "/refunds" } };

// TEMPLATE: set the rules your club actually follows (the 7-day and 5-7 working day figures are placeholders)
// and have it reviewed before taking payments. Razorpay checks this page when approving an account.
export default function RefundsPage() {
  return (
    <Legal title="Refund and cancellation policy" updated="December 2026">
      <h2>Event fees</h2>
      <p>If you cancel at least 7 days before an event, you can ask for a refund of the fee. Within 7 days of the event, fees are not refunded. If the club cancels an event, you receive a full refund.</p>
      <h2>Memberships</h2>
      <p>Memberships are paid one month at a time and do not renew automatically. A month that has started is not refunded.</p>
      <h2>Failed or duplicate payments</h2>
      <p>If money left your account but your booking did not go through, or you were charged twice, contact us and we will refund it.</p>
      <h2>How to ask</h2>
      <p>Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with your name and payment reference. Approved refunds go back to the original payment method, usually within 5 to 7 working days.</p>
    </Legal>
  );
}
