import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLES, can, isStaffRole, roleLabel, type Permission } from "./permissions";

const granted = (role: string) => PERMISSIONS.filter((p) => can({ role }, p));

describe("staff roles", () => {
  it("gives admins everything and members nothing", () => {
    expect(granted("ADMIN")).toEqual([...PERMISSIONS]);
    expect(granted("MEMBER")).toEqual([]);
    expect(granted("NOT_A_ROLE")).toEqual([]);
  });
  it("leaves coaches able to do all they could before, and nothing reserved for admins", () => {
    const before: Permission[] = ["overview", "members.view", "members.edit", "members.export", "events", "training", "community", "email", "inbox", "payments.view", "payments.manage"];
    expect(granted("COACH")).toEqual(before);
  });
  it("keeps the new roles to their own work", () => {
    expect(can({ role: "EVENT_MANAGER" }, "events")).toBe(true);
    expect(can({ role: "EVENT_MANAGER" }, "members.export")).toBe(false);
    expect(can({ role: "FINANCE" }, "payments.manage")).toBe(true);
    expect(can({ role: "FINANCE" }, "events")).toBe(false);
    expect(can({ role: "MARKETING" }, "email")).toBe(true);
    expect(can({ role: "MARKETING" }, "members.view")).toBe(false);
    expect(can({ role: "MODERATOR" }, "community")).toBe(true);
    expect(can({ role: "SUPPORT" }, "members.edit")).toBe(false);
    for (const role of ROLES) {
      expect(isStaffRole(role)).toBe(role !== "MEMBER");
      expect(can({ role }, "members.manage")).toBe(role === "ADMIN");
      expect(can({ role }, "system")).toBe(role === "ADMIN");
      expect(can({ role }, "audit")).toBe(role === "ADMIN");
      expect(can({ role }, "overview")).toBe(role !== "MEMBER");
    }
    expect(roleLabel("FINANCE")).toBe("Finance");
  });
});
