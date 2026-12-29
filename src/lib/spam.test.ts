import { beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "@/test/pg";

let spam: typeof import("./spam");
let db: typeof import("./db").db;

beforeAll(async () => {
  await setupTestSchema();
  spam = await import("./spam");
  db = (await import("./db")).db;
});

describe("contact form junk filters", () => {
  it("needs a genuine stamp at least 3 seconds old", () => {
    const now = Date.now();
    expect(spam.stampOk(spam.formStamp(now - 5000), now)).toBe(true);
    expect(spam.stampOk(spam.formStamp(now - 500), now)).toBe(false);
    expect(spam.stampOk(spam.formStamp(now - 2 * 86400000), now)).toBe(false);
    expect(spam.stampOk(`${now - 5000}.forged`, now)).toBe(false);
    expect(spam.stampOk(null, now)).toBe(false);
  });
  it("flags link spam but not an ordinary question", () => {
    const ok = { name: "Asha", subject: "Joining", body: "Is Saturday suitable for beginners? My Strava: https://strava.com/a/1" };
    expect(spam.looksLikeSpam(ok)).toBe(false);
    expect(spam.looksLikeSpam({ ...ok, body: "Buy https://a.example and www.b.example" })).toBe(true);
    expect(spam.looksLikeSpam({ ...ok, subject: "www.cheap.example" })).toBe(true);
  });
  it("blocking removes that sender's messages and nobody else's", async () => {
    const msg = (email: string) => ({ name: "x", email, subject: "s", body: "b" });
    await db.contactMessage.createMany({ data: [msg("Bot@Junk.example"), msg("bot@junk.example"), msg("real@club.example")] });
    expect(await spam.blockSender("bot@junk.example")).toBe(2);
    expect(await spam.isBlocked("BOT@junk.example")).toBe(true);
    expect(await spam.isBlocked("real@club.example")).toBe(false);
    expect(await db.contactMessage.count()).toBe(1);
  });
});
