"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportError } from "@/components/report-error";

// `retry` fetches the page's data again; clearing the error alone would only show the same failure.
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    // A digest means it happened on the server, where it is already recorded.
    if (!error.digest) reportError(error.message);
  }, [error]);
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-extrabold">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-muted">An unexpected error happened. It&rsquo;s not you. Please try again.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button className="btn btn-primary" onClick={() => retry()}>Try again</button>
        <Link href="/" className="btn">Go to the home page</Link>
      </div>
      {error.digest && <p className="mt-4 text-xs text-muted">If it keeps happening, tell us this code: {error.digest}</p>}
    </div>
  );
}
