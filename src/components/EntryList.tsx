import type { EventEntry } from "@prisma/client";
import { cancelEntryAsStaff, toggleAddonPaid } from "@/app/(admin)/admin/actions";
import { fmtDate } from "@/lib/format";
import { ConfirmButton, SubmitButton } from "./client";

/** Admin view of open-form sign-ups, including who has paid for the add-on. */
export function EntryList({ entries, addonLabel, required }: { entries: EventEntry[]; addonLabel: string | null; required?: boolean }) {
  const confirmed = entries.filter((x) => x.status === "CONFIRMED");
  // With a compulsory fee only people who paid are registrations; unfinished attempts are kept apart for follow-up.
  const active = required ? confirmed.filter((x) => x.addonPaid) : confirmed;
  const unfinished = required ? confirmed.filter((x) => !x.addonPaid) : [];
  return (
    <section className="card !p-2 sm:!p-4">
      <h2 className="mb-1 px-2 font-bold sm:px-0">Registrations ({active.length})</h2>
      {addonLabel && <p className="mb-2 px-2 text-xs text-muted sm:px-0">{addonLabel}: {active.filter((x) => x.addon).length} opted, {active.filter((x) => x.addonPaid).length} paid</p>}
      {active.length === 0 ? <p className="px-2 pb-2 text-sm text-muted">No registrations yet.</p> : (
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>Participant</th><th>Gender</th><th>Date of birth</th><th>Emergency contact</th>{addonLabel && <th>Payment</th>}<th /></tr></thead>
          <tbody>{active.map((x) => (
            <tr key={x.id}>
              <td><div className="font-medium">{x.name}</div><div className="text-xs text-muted">{x.phone}<br />{x.email}</div></td>
              <td className="text-muted">{x.gender}</td>
              <td className="whitespace-nowrap text-xs">{x.dateOfBirth ? fmtDate(x.dateOfBirth) : "\u2013"}</td>
              <td className="text-xs">{x.emergencyName || "\u2013"}<br />{x.emergencyPhone}</td>
              {addonLabel && (
                <td>
                  <span className={`badge ${x.addonPaid ? "badge-good" : x.addon ? "badge-warn" : ""}`}>{x.addonPaid ? "Paid" : x.addon ? "Not paid" : "No"}</span>
                  <form action={toggleAddonPaid.bind(null, x.id)} className="mt-1"><SubmitButton className="btn btn-sm btn-ghost" pendingText="…">{x.addonPaid ? "Mark unpaid" : "Mark paid"}</SubmitButton></form>
                </td>
              )}
              <td className="text-right"><form action={cancelEntryAsStaff.bind(null, x.id)}><ConfirmButton message={`Cancel ${x.name}'s registration?`} className="btn btn-sm btn-ghost btn-danger">Cancel</ConfirmButton></form></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {unfinished.length > 0 && (
        <details className="mt-4 border-t border-line px-2 pt-3 text-sm sm:px-0">
          <summary className="cursor-pointer text-muted">Payment not completed, so not registered ({unfinished.length})</summary>
          <ul className="mt-3 space-y-2">{unfinished.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{x.name} <span className="text-xs text-muted">{x.phone} &middot; {x.email}</span></span>
              <form action={toggleAddonPaid.bind(null, x.id)}><ConfirmButton message={`Has ${x.name} really paid? This registers them.`} className="btn btn-sm btn-ghost">Mark paid</ConfirmButton></form>
            </li>
          ))}</ul>
        </details>
      )}
    </section>
  );
}
