const sent = new Set<string>();

/** Sends an error once per page load, at most five different ones. */
export function reportError(message: string) {
  // A lost connection is not a fault in the site.
  if (!message || /failed to fetch|load failed|networkerror|network error/i.test(message) || sent.has(message) || sent.size >= 5) return;
  sent.add(message);
  navigator.sendBeacon?.("/api/errors", JSON.stringify({ message: message.slice(0, 500), path: location.pathname }));
}
