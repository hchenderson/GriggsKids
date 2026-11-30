import { describe, expect, it } from "vitest";

import {
  ChildAccessGrantSchema,
  getNextAttendanceState,
  hasPermission,
  isTerminalAttendanceState,
  permissionsForRoles,
  ReviewRegistrationInputSchema,
  TransferAttendanceInputSchema,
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

  it("requires receiving-adult and verification details for checkout", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      action: "complete_checkout" as const,
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      pickupVerificationId: "verification-1"
    };

    expect(TransitionAttendanceInputSchema.safeParse(base).success).toBe(false);
    expect(
      TransitionAttendanceInputSchema.safeParse({
        ...base,
        pickupRelease: {
          verificationMethod: "digital_credential",
          receivingAdultName: "Synthetic Guardian"
        }
      }).success
    ).toBe(true);
  });

  it("requires a documented reason for manual pickup exceptions", () => {
    const result = TransitionAttendanceInputSchema.safeParse({
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      action: "complete_checkout",
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      pickupRelease: {
        verificationMethod: "manual_exception",
        receivingAdultName: "Synthetic Guardian"
      }
    });
    expect(result.success).toBe(false);
  });

  it("requires room transfers to change classrooms and use optimistic concurrency", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      fromClassroomId: "room-a",
      toClassroomId: "room-b",
      expectedRevision: 4,
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      reason: "Approved classroom consolidation."
    };
    expect(TransferAttendanceInputSchema.safeParse(base).success).toBe(true);
    expect(
      TransferAttendanceInputSchema.safeParse({ ...base, toClassroomId: "room-a" }).success
    ).toBe(false);
    expect(TransferAttendanceInputSchema.safeParse({ ...base, expectedRevision: 0 }).success).toBe(
      false
    );
  });
});

describe("safeguarding relationship grants", () => {
  it("models guardianship, viewing, check-in, pickup, and consent independently", () => {
    const result = ChildAccessGrantSchema.safeParse({
      status: "active",
      relationship: "grandparent",
      legalGuardian: false,
      recordViewAllowed: true,
      checkInAllowed: true,
      pickupAllowed: false,
      consentAllowed: false,
      emergencyContactAllowed: true,
      effectiveAt: null,
      expiresAt: null,
      permissionVersion: 1
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.legalGuardian).toBe(false);
      expect(result.data.pickupAllowed).toBe(false);
      expect(result.data.recordViewAllowed).toBe(true);
    }
  });

  it("requires an explicit relationship and permission resolution for each proposed child", () => {
    const result = ReviewRegistrationInputSchema.safeParse({
      organizationId: "org-1",
      applicantUserId: "applicant-1",
      decision: "approve",
      reason: "Identity and relationship verified in person.",
      household: { kind: "existing", householdId: "household-1" },
      children: [
        {
          kind: "link_existing",
          proposedChildIndex: 0,
          childId: "child-1",
          access: {
            relationship: "parent",
            legalGuardian: true,
            recordViewAllowed: true,
            checkInAllowed: true,
            pickupAllowed: true,
            consentAllowed: true,
            emergencyContactAllowed: true
          }
        }
      ]
    });
    expect(result.success).toBe(true);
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
