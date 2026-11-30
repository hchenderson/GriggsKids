import { describe, expect, it } from "vitest";

import {
  getNextAttendanceState,
  hasPermission,
  isTerminalAttendanceState,
  permissionsForRoles,
  TransitionAttendanceInputSchema
} from "./index";

describe("attendance lifecycle", () => {
  it("supports both direct on-site check-in and optional pre-check", () => {
    expect(getNextAttendanceState(null, "arrive_on_site")).toBe("checked_in");
    expect(getNextAttendanceState(null, "precheck")).toBe("pre_checked_in");
  });

  it("does not treat on-site check-in as physical presence", () => {
    expect(getNextAttendanceState("pre_checked_in", "arrive_on_site")).toBe("checked_in");
    expect(getNextAttendanceState("checked_in", "confirm_handoff")).toBe("present");
  });

  it("supports pickup request cancellation and checkout", () => {
    expect(getNextAttendanceState("present", "request_pickup")).toBe("pickup_requested");
    expect(getNextAttendanceState("pickup_requested", "cancel_pickup_request")).toBe("present");
    expect(getNextAttendanceState("pickup_requested", "complete_checkout")).toBe("checked_out");
  });

  it("prevents transitions from terminal states", () => {
    for (const state of ["checked_out", "cancelled", "no_show"] as const) {
      expect(isTerminalAttendanceState(state)).toBe(true);
      expect(getNextAttendanceState(state, "confirm_handoff")).toBeNull();
      expect(getNextAttendanceState(state, "complete_checkout")).toBeNull();
    }
  });

  it("rejects malformed idempotency keys", () => {
    const result = TransitionAttendanceInputSchema.safeParse({
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      action: "precheck",
      idempotencyKey: "not-random"
    });
    expect(result.success).toBe(false);
  });
});

describe("role permissions", () => {
  it("combines multiple roles", () => {
    const combined = permissionsForRoles(["parent", "teacher"]);
    expect(combined.has("attendance.precheck")).toBe(true);
    expect(combined.has("attendance.checkout")).toBe(true);
  });

  it("does not give platform administrators implicit organization access", () => {
    expect(hasPermission(["platform_admin"], "children.sensitive.read")).toBe(false);
  });

  it("honors explicit additional permission grants", () => {
    expect(hasPermission(["volunteer"], "attendance.arrival.confirm")).toBe(false);
    expect(
      hasPermission(["volunteer"], "attendance.arrival.confirm", [
        "attendance.arrival.confirm"
      ])
    ).toBe(true);
  });
});
