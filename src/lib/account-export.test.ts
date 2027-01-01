import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";

let db: typeof import("./db").db;
let exportAccount: typeof import("./account-export").exportAccount;

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  ({ exportAccount } = await import("./account-export"));
});
afterAll(async () => db.$disconnect());

describe("download my data", () => {
  it("holds everything of the member's own and nothing secret or of anyone else", async () => {
    const me = await db.user.create({ data: { email: "me@x.com", name: "Me", passwordHash: "scrypt-secret", totpSecret: "enc-secret", recoveryHashes: ["hash-secret"], adminNotes: "private note", stravaAccessToken: "token-secret", phone: "+919800000000" } });
    const other = await db.user.create({ data: { email: "other@x.com", name: "Other" } });
    const activity = { sportType: "Run", startDate: new Date(), distance: 5000, movingTime: 1500, elapsedTime: 1500, elevationGain: 10, load: 30 };
    await db.activity.create({ data: { ...activity, userId: me.id, name: "My run" } });
    await db.activity.create({ data: { ...activity, userId: other.id, name: "Their run" } });
    const event = await db.event.create({ data: { slug: "e", title: "City 10K", description: "d", location: "Park", startsAt: new Date(Date.now() + 86400000) } });
    await db.registration.create({ data: { userId: me.id, eventId: event.id, status: "GOING" } });
    await db.eventEntry.create({ data: { eventId: event.id, token: "tok-1", name: "Someone else", phone: "+911234567890", email: "me@x.com", dateOfBirth: new Date("1990-01-01"), gender: "Female", emergencyName: "E", emergencyPhone: "+911111111111" } });
    await db.consentRecord.create({ data: { userId: me.id, kind: "TERMS", granted: true, source: "signup", version: "2027-01" } });
    await db.session.create({ data: { userId: me.id, userAgent: "Phone", expiresAt: new Date(Date.now() + 1000) } });

    const file = await exportAccount(me.id);
    const text = JSON.stringify(file);
    expect(file.account).toMatchObject({ email: "me@x.com", phone: "+919800000000" });
    expect(file.activities.map((a) => a.name)).toEqual(["My run"]);
    expect(file.eventRegistrations).toMatchObject([{ event: "City 10K", status: "GOING" }]);
    expect(file.consents).toHaveLength(1);
    expect(file.signedInDevices).toHaveLength(1);
    for (const hidden of ["scrypt-secret", "enc-secret", "hash-secret", "token-secret", "private note", "Their run", "other@x.com", "Someone else"]) expect(text).not.toContain(hidden);
  });
});
