import { describe, expect, it } from "vitest";
import { canDeleteOrder } from "./orderDeletion";

describe("admin order deletion access", () => {
  it("allows super admins to delete any order type", () => {
    expect(canDeleteOrder({ isSuperAdmin: true, hasDeleteOrdersPermission: true })).toBe(true);
  });

  it("does not allow general delete-orders permission without super-admin status", () => {
    expect(canDeleteOrder({ isSuperAdmin: false, hasDeleteOrdersPermission: true })).toBe(false);
  });
});