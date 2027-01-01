"use client";

// Tells the server how fast pages are for real visitors, and when something breaks in their browser. No cookie, no
// account and nothing typed into a form is sent.
import { useReportWebVitals } from "next/web-vitals";
import { useEffect } from "react";
import { reportError } from "./report-error";

const MEASURES = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"]);

// Defined outside the component: a new function on each render would report the same timings again.
function send(metric: { name: string; value: number }) {
  if (!MEASURES.has(metric.name) || !navigator.sendBeacon) return;
  const device = window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop";
  navigator.sendBeacon("/api/vitals", JSON.stringify({ metric: metric.name, value: metric.value, path: location.pathname, device }));
}

export function Monitor() {
  useReportWebVitals(send);
  useEffect(() => {
    // Only faults in this site's own files: browser extensions and other people's scripts are not ours to fix.
    const onError = (e: ErrorEvent) => {
      if (e.filename?.startsWith(location.origin)) reportError(e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason as { name?: string; message?: string; stack?: string } | undefined;
      if (reason?.stack?.includes(location.origin) && reason.name !== "AbortError") reportError(reason.message ?? "Unhandled rejection");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
