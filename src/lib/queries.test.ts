import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestSchema } from "../test/pg";

let db: typeof import("./db").db;
let queries: typeof import("./queries");

const range = { start: new Date("2026-12-01T00:00:00Z"), end: new Date("2027-01-01T00:00:00Z") };
let open = "";
let hidden = "";

beforeAll(async () => {
  setupTestSchema();
  ({ db } = await import("./db"));
  queries = await import("./queries");
  open = (await db.user.create({ data: { email: "open@x.com", name: "Open Runner" } })).id;
  hidden = (await db.user.create({ data: { email: "hidden@x.com", name: "Quiet Runner", showOnBoards: false } })).id;
  for (const [userId, distance] of [[open, 5000], [hidden, 8000]] as const) {
    await db.activity.create({ data: { userId, name: "Run", sportType: "Run", startDate: new Date("2026-12-10T01:00:00Z"), distance, movingTime: 1800, elapsedTime: 1800 } });
  }
});
afterAll(async () => {
  await db.$disconnect();
});

describe("a member who has chosen not to be on public lists", () => {
  it("keeps their rank but not their name", async () => {
    const board = await queries.leaderboard(range);
    expect(board.map((r) => [r.rank, r.name, r.hidden])).toEqual([[1, queries.PRIVATE_NAME, true], [2, "Open Runner", false]]);
    expect(JSON.stringify(board)).not.toContain("Quiet Runner");
  });

  it("still sees their own name, as do staff who may view members", async () => {
    expect((await queries.leaderboard(range, "DISTANCE", 10, { viewerId: hidden }))[0].name).toBe("Quiet Runner");
    expect((await queries.leaderboard(range, "DISTANCE", 10, { showHidden: true }))[0].name).toBe("Quiet Runner");
  });

  it("is hidden from other members in a challenge, and still counted", async () => {
    const challenge = await queries.challengeStandings(range, "DISTANCE", open);
    expect(challenge.top[0].name).toBe(queries.PRIVATE_NAME);
    expect([challenge.participants, challenge.total]).toEqual([2, 13]);
  });
});
