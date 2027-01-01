/**
 * Keeps the answer of a shared query for a short time. Callers arriving together share one run of it, and a failure
 * is not remembered. Process-local: with more than one server, each keeps its own copy.
 */
export function remember<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let kept: { at: number; data: Promise<T> } | null = null;
  return () => {
    if (!kept || Date.now() - kept.at >= ttlMs) {
      const data = load();
      kept = { at: Date.now(), data };
      data.catch(() => { if (kept?.data === data) kept = null; });
    }
    return kept.data;
  };
}
