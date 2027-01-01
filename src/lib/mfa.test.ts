import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";

process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";

let db: typeof import("./db").db;
let mfa: typeof import("./mfa");
let totp: typeof import("./totp");
let id = "";
const NOW = 1_800_000_000_000;

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  mfa = await import("./mfa");
  totp = await import("./totp");
});
afterAll(async () => db.$disconnect());
beforeEach(async () => {
  await db.user.deleteMany();
  id = (await db.user.create({ data: { email: "m@x.com", name: "M" } })).id;
});

const account = () => db.user.findUniqueOrThrow({ where: { id } });
const codeAt = async (ms: number) => totp.totpAt(totp.base32Decode((await mfa.enrollmentSecret({ ...(await account()), totpEnabledAt: null }))!), totp.stepAt(ms));

async function enable() {
  await mfa.beginEnrollment(id);
  const secret = (await mfa.enrollmentSecret(await account()))!;
  const codes = (await mfa.confirmEnrollment(id, totp.totpAt(totp.base32Decode(secret), totp.stepAt(NOW)), NOW))!;
  return { secret, codes, code: (ms: number) => totp.totpAt(totp.base32Decode(secret), totp.stepAt(ms)) };
}

describe("two-step sign-in", () => {
  it("is switched on only by a code from the app, and keeps the secret encrypted", async () => {
    await mfa.beginEnrollment(id);
    const secret = (await mfa.enrollmentSecret(await account()))!;
    expect((await account()).totpSecret).not.toContain(secret);
    await mfa.beginEnrollment(id); // reloading starts afresh with a new secret
    const second = (await mfa.enrollmentSecret(await account()))!;
    expect(second).not.toBe(secret);
    expect(await mfa.confirmEnrollment(id, "000000", NOW)).toBeNull();
    expect((await account()).totpEnabledAt).toBeNull();
    const codes = await mfa.confirmEnrollment(id, await codeAt(NOW), NOW);
    expect(codes).toHaveLength(8);
    const saved = await account();
    expect(saved.totpEnabledAt).not.toBeNull();
    expect(saved.recoveryHashes).toHaveLength(8);
    expect(saved.recoveryHashes).not.toContain(codes![0]);
    // Once on, it cannot be set up again over the top.
    await mfa.beginEnrollment(id);
    expect(await mfa.enrollmentSecret(await account())).toBeNull();
    expect((await account()).totpSecret).toBe(saved.totpSecret);
  });

  it("accepts each code once, even sent twice at the same moment", async () => {
    const { code } = await enable();
    const later = NOW + 60_000;
    const results = await Promise.all([mfa.checkSecondStep(id, code(later), later), mfa.checkSecondStep(id, code(later), later)]);
    expect(results.filter(Boolean)).toEqual(["app"]);
    expect(await mfa.checkSecondStep(id, code(later), later)).toBeNull();
    expect(await mfa.checkSecondStep(id, code(later + 30_000), later + 30_000)).toBe("app");
  });

  it("takes a recovery code once, typed any way", async () => {
    const { codes } = await enable();
    expect(await mfa.checkSecondStep(id, codes[0].toUpperCase().replace("-", ""))).toBe("recovery");
    expect(await mfa.checkSecondStep(id, codes[0])).toBeNull();
    expect((await account()).recoveryHashes).toHaveLength(7);
    expect(await mfa.checkSecondStep(id, "aaaaa-bbbbb")).toBeNull();
    const fresh = await mfa.replaceRecoveryCodes(id);
    expect(await mfa.checkSecondStep(id, codes[1])).toBeNull();
    expect(await mfa.checkSecondStep(id, fresh[1])).toBe("recovery");
  });

  it("can be switched off, and does nothing for accounts without it", async () => {
    expect(await mfa.checkSecondStep(id, "123456")).toBeNull();
    const { code, codes } = await enable();
    await mfa.disableTwoStep(id);
    expect(await account()).toMatchObject({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryHashes: [] });
    expect(await mfa.checkSecondStep(id, code(NOW + 60_000), NOW + 60_000)).toBeNull();
    expect(await mfa.checkSecondStep(id, codes[0])).toBeNull();
    expect(await mfa.replaceRecoveryCodes(id)).toEqual([]);
  });
});
