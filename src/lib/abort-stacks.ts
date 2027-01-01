// React's server renderer (bundled with Next.js) creates an Error for every page it finishes and keeps it with that
// request. Until something reads an error's stack, V8 holds on to the objects that were on it, here a finished
// setImmediate which still points to the ones queued before it. Under steady traffic that chained each request to
// earlier ones, so none was freed (about 85 KB a page view) and a server with little memory crashed.
// Reading the stack straight away lets go of those objects.
//
// After a Next.js upgrade this may no longer be needed: run `node scripts/load-test.mjs` against the server without
// it and watch its memory.
let applied = false;

export function releaseAbortStacks() {
  if (applied) return;
  applied = true;
  const abort = AbortController.prototype.abort;
  AbortController.prototype.abort = function (this: AbortController, reason?: unknown) {
    abort.call(this, reason);
    void (this.signal.reason as { stack?: unknown } | undefined)?.stack;
  };
}
