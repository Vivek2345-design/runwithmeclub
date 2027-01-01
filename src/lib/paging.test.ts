import { describe, expect, it } from "vitest";
import { paging } from "./paging";

describe("paging", () => {
  it("keeps the page number in range, whatever is typed in the address", () => {
    expect(paging(undefined, 120, 50)).toEqual({ page: 1, pages: 3, skip: 0, take: 50 });
    expect(paging("3", 120, 50)).toMatchObject({ page: 3, skip: 100 });
    for (const [raw, page] of [["99", 3], ["0", 1], ["-4", 1], ["abc", 1], ["2.9", 2], ["1e9", 3]] as const) expect(paging(raw, 120, 50).page).toBe(page);
    expect(paging("5", 0, 50)).toEqual({ page: 1, pages: 1, skip: 0, take: 50 });
  });
});
