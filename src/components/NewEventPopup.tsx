"use client";

import { CalendarPlus, MapPin, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

export type PopupEvent = { slug: string; title: string; when: string; location: string; fee: string; hue: number };

/** "New event" popup. Dismissing (button, backdrop, Escape, or opening an event) records it so it is shown only once. */
export function NewEventPopup({ events, upTo, dismiss }: { events: PopupEvent[]; upTo: string; dismiss: (upTo: string) => Promise<void> }) {
  const [open, setOpen] = useState(true);
  const [, start] = useTransition();
  const btn = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    start(() => { void dismiss(upTo); });
  }

  useEffect(() => {
    if (!open) return;
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const many = events.length > 1;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="new-event-title">
      <button className="backdrop-in absolute inset-0 bg-black/55" aria-label="Close" tabIndex={-1} onClick={close} />
      <div className="pop-in relative w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-5">
          <span className="badge badge-brand"><CalendarPlus size={13} /> {many ? "New events" : "New event"}</span>
          <button className="btn btn-ghost btn-sm" onClick={close} aria-label="Dismiss"><X size={16} /></button>
        </div>
        <div className="px-5 pb-5 pt-3">
          <h2 id="new-event-title" className="text-xl font-extrabold">{many ? "We've added new events" : events[0].title}</h2>
          <ul className="mt-3 space-y-3">
            {events.map((e) => (
              <li key={e.slug}>
                <Link href={`/events/${e.slug}`} onClick={close} className="block overflow-hidden rounded-xl border border-line hover:border-brand">
                  <div className="h-1.5" style={{ background: `linear-gradient(90deg, hsl(${e.hue} 85% 52%), hsl(${(e.hue + 40) % 360} 80% 40%))` }} />
                  <div className="p-3.5">
                    {many && <div className="font-bold">{e.title}</div>}
                    <div className="text-sm text-muted">{e.when}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted"><MapPin size={14} />{e.location}</div>
                    <div className="mt-1 text-sm font-semibold">{e.fee}</div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex gap-2">
            {!many && <Link href={`/events/${events[0].slug}`} onClick={close} className="btn btn-primary flex-1">View event</Link>}
            <button ref={btn} className={`btn ${many ? "btn-primary flex-1" : ""}`} onClick={close}>{many ? "Got it" : "Not now"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
