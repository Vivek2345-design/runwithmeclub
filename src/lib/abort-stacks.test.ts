import { describe, expect, it } from "vitest";
import { releaseAbortStacks } from "./abort-stacks";

describe("releaseAbortStacks", () => {
  releaseAbortStacks();
  releaseAbortStacks(); // applying it twice must be harmless

  it("reads the stack of the reason once, without changing what abort does", () => {
    const reason = new Error("done");
    let reads = 0;
    Object.defineProperty(reason, "stack", { get: () => (reads++, "Error: done") });
    const controller = new AbortController();
    controller.abort(reason);
    expect(reads).toBe(1);
    expect(controller.signal.aborted).toBe(true);
    expect(controller.signal.reason).toBe(reason);
  });

  it("keeps the standard reason when none is given, and tells listeners", () => {
    const controller = new AbortController();
    let told = false;
    controller.signal.addEventListener("abort", () => (told = true));
    controller.abort();
    expect(told).toBe(true);
    expect((controller.signal.reason as Error).name).toBe("AbortError");
  });

  it("copes with a reason that is not an error", () => {
    for (const reason of ["stop", 0, null]) {
      const controller = new AbortController();
      controller.abort(reason);
      expect(controller.signal.reason).toBe(reason);
    }
  });
});
