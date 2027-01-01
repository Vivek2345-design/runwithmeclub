import { beforeEach, describe, expect, it, vi } from "vitest";
import { backoffMs, readCapped, request } from "./http";

beforeEach(() => vi.restoreAllMocks());

describe("request", () => {
  it("gives every call a time limit", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    await request("https://example.test/");
    expect((spy.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });
  it("retries only when asked, and gives up after the limit", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("down", { status: 503 }));
    expect((await request("https://example.test/")).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();
    expect((await request("https://example.test/", {}, 2)).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(3);
  });
  it("recovers from a dropped connection", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("reset")).mockResolvedValue(new Response("ok"));
    expect((await request("https://example.test/", {}, 1)).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe("backoffMs", () => {
  it("doubles, with jitter, up to a ceiling", () => {
    for (let i = 0; i < 20; i++) {
      expect(backoffMs(0)).toBeGreaterThanOrEqual(250);
      expect(backoffMs(0)).toBeLessThanOrEqual(500);
      expect(backoffMs(3)).toBeGreaterThanOrEqual(2000);
      expect(backoffMs(30)).toBeLessThanOrEqual(30_000);
    }
  });
});

describe("readCapped", () => {
  const post = (body: string) => new Request("https://example.test/", { method: "POST", body });
  it("returns a small body and refuses a large one", async () => {
    expect(await readCapped(post("hello"), 10)).toBe("hello");
    expect(await readCapped(post("x".repeat(11)), 10)).toBeNull();
  });
});
