import { afterEach, describe, expect, it, vi } from "vitest";
import { remember } from "./remember";

afterEach(() => vi.useRealTimers());

describe("remember", () => {
  it("shares one run between callers, then loads again once the answer is old", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => load.mock.calls.length);
    const get = remember(1000, load);
    expect(await Promise.all([get(), get(), get()])).toEqual([1, 1, 1]);
    vi.advanceTimersByTime(999);
    expect(await get()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await get()).toBe(2);
  });

  it("does not remember a failure", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue("ok");
    const get = remember(1000, load);
    await expect(get()).rejects.toThrow("down");
    expect(await get()).toBe("ok");
  });
});
