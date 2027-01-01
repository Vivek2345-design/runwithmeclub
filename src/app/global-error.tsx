"use client";

import { useEffect } from "react";
import { reportError } from "@/components/report-error";
import "./globals.css";

// Shown only when the site's outer frame itself fails, so it brings its own page and styles.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    if (!error.digest) reportError(error.message);
  }, [error]);
  return (
    <html lang="en">
      <body className="antialiased">
        <title>Something went wrong</title>
        <main role="alert" className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <h1 className="text-3xl font-extrabold">Something went wrong</h1>
          <p className="mt-2 max-w-sm text-muted">We could not load the site. Please try again in a moment.</p>
          <button className="btn btn-primary mt-6" onClick={() => retry()}>Try again</button>
          {error.digest && <p className="mt-4 text-xs text-muted">Reference: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
