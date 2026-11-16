import { dismissNewEvents } from "@/app/notifications-actions";
import { unseenNewEvents } from "@/lib/announce";
import { fmtDateLong, fmtTime, inr } from "@/lib/format";
import { getUser } from "@/lib/session";
import { NewEventPopup } from "./NewEventPopup";

/** Server wrapper: shows nothing unless a signed-in member has an announced event they haven't seen yet. */
export async function NewEventPopupLoader() {
  const user = await getUser();
  if (!user) return null;
  const events = await unseenNewEvents(user.id, user.eventsSeenAt);
  if (events.length === 0) return null;
  const newest = events[0].notifiedAt!;
  return (
    <NewEventPopup
      upTo={newest.toISOString()}
      dismiss={dismissNewEvents}
      events={events.map((e) => ({ slug: e.slug, title: e.title, when: `${fmtDateLong(e.startsAt)}, ${fmtTime(e.startsAt)}`, location: e.location, fee: inr(e.priceInr), hue: e.hue }))}
    />
  );
}
