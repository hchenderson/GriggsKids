import { describe, expect, it } from "vitest";

import {
  ActivateEmergencyInputSchema,
  ChildAccessGrantSchema,
  CreateIncidentInputSchema,
  CreateParentAssistanceRequestInputSchema,
  getNextAttendanceState,
  hasPermission,
  isTerminalAttendanceState,
  permissionsForRoles,
  ProposeAttendanceCorrectionInputSchema,
  ReconcileEmergencySubjectInputSchema,
  RecordEmergencyHeadcountInputSchema,
  ReviewRegistrationInputSchema,
  TransferAttendanceInputSchema,
  TransitionAttendanceInputSchema,
  UpdateIncidentInputSchema,
  UpdateEmergencyInputSchema,
  UpdateParentAssistanceRequestInputSchema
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

  it("rejects document paths and traversal markers in attendance scope", () => {
    const base = { organizationId: "org", serviceInstanceId: "service", childId: "child", classroomId: "room", action: "precheck", idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083" };
    for (const key of ["organizationId", "serviceInstanceId", "childId", "classroomId"]) {
      for (const value of ["../child", "one/two/three", ".", ".."]) {
        expect(TransitionAttendanceInputSchema.safeParse({ ...base, [key]: value }).success).toBe(false);
      }
    }
  });

  it("requires receiving-adult and verification details for checkout", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      action: "complete_checkout" as const,
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      pickupVerificationId: "c16cb9f7-069d-4a8e-8737-722433ff78da"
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

  it("requires correction evidence, optimistic concurrency, and a room for physical presence", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      expectedRevision: 4,
      correctedState: "present" as const,
      correctedClassroomId: "room-a",
      effectiveAt: "2026-11-30T10:15:00-05:00",
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      reason: "The classroom leader confirmed the original handoff time."
    };
    expect(ProposeAttendanceCorrectionInputSchema.safeParse(base).success).toBe(true);
    expect(
      ProposeAttendanceCorrectionInputSchema.safeParse({
        ...base,
        correctedClassroomId: null
      }).success
    ).toBe(false);
    expect(
      ProposeAttendanceCorrectionInputSchema.safeParse({ ...base, expectedRevision: 0 }).success
    ).toBe(false);
  });

  it("does not allow a correction to bypass the secure checkout workflow", () => {
    const result = ProposeAttendanceCorrectionInputSchema.safeParse({
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      expectedRevision: 4,
      correctedState: "checked_out",
      correctedClassroomId: "room-a",
      effectiveAt: "2026-11-30T10:15:00-05:00",
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      reason: "Attempted checkout correction without release evidence."
    });
    expect(result.success).toBe(false);
  });

  it("requires details for an uncategorized parent-assistance request", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      childId: "child-1",
      classroomId: "room-a",
      category: "other" as const,
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083"
    };
    expect(CreateParentAssistanceRequestInputSchema.safeParse(base).success).toBe(false);
    expect(
      CreateParentAssistanceRequestInputSchema.safeParse({
        ...base,
        details: "Please speak with the classroom leader."
      }).success
    ).toBe(true);
  });

  it("requires optimistic concurrency and evidence for assistance escalation and resolution", () => {
    const base = {
      organizationId: "org-1",
      requestId: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      expectedRevision: 2,
      idempotencyKey: "e00e77d0-543e-44cf-9b63-a41fce5225ee"
    };
    expect(
      UpdateParentAssistanceRequestInputSchema.safeParse({ ...base, action: "acknowledge" })
        .success
    ).toBe(true);
    expect(
      UpdateParentAssistanceRequestInputSchema.safeParse({
        ...base,
        action: "escalate",
        reason: "No response after the configured interval."
      }).success
    ).toBe(true);
    expect(
      UpdateParentAssistanceRequestInputSchema.safeParse({
        ...base,
        expectedRevision: 0,
        action: "resolve",
        reason: "Guardian arrived."
      }).success
    ).toBe(false);
  });

  it("requires specific incident evidence and an explicit parent-notification recommendation", () => {
    const base = {
      organizationId: "org-1",
      serviceInstanceId: "service-1",
      classroomId: "room-a",
      childId: "child-1",
      occurredAt: "2026-12-01T09:45:00-05:00",
      category: "injury" as const,
      severity: "moderate" as const,
      description: "Synthetic child tripped while walking near the activity table.",
      actionsTaken: "Teacher checked the child and moved the activity away.",
      followUpRequired: "Administrator should review before dismissal.",
      parentNotificationRecommended: true,
      idempotencyKey: "3038dad0-7b55-41b0-adc5-81f654c7b083"
    };
    expect(CreateIncidentInputSchema.safeParse(base).success).toBe(true);
    expect(
      CreateIncidentInputSchema.safeParse({ ...base, description: "Too short" }).success
    ).toBe(false);
  });

  it("requires append-only reasons, optimistic concurrency, and resolution evidence", () => {
    const base = {
      organizationId: "org-1",
      incidentId: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      expectedRevision: 2,
      idempotencyKey: "e00e77d0-543e-44cf-9b63-a41fce5225ee"
    };
    expect(
      UpdateIncidentInputSchema.safeParse({
        ...base,
        action: "amend",
        reason: "Administrative review found a clarification was required.",
        changes: { actionsTaken: "Teacher applied the documented first-aid procedure." }
      }).success
    ).toBe(true);
    expect(
      UpdateIncidentInputSchema.safeParse({
        ...base,
        action: "amend",
        reason: "Administrative review found a clarification was required.",
        changes: {}
      }).success
    ).toBe(false);
    expect(
      UpdateIncidentInputSchema.safeParse({
        ...base,
        expectedRevision: 0,
        action: "resolve",
        resolution: "Administrator completed the required safeguarding review."
      }).success
    ).toBe(false);
  });

  it("validates emergency activation, room reconciliation, and revisioned headcounts", () => {
    const idempotencyKey = "3038dad0-7b55-41b0-adc5-81f654c7b083";
    expect(
      ActivateEmergencyInputSchema.safeParse({
        organizationId: "org-1",
        serviceInstanceId: "service-1",
        kind: "evacuation",
        instructions: "Move to the documented outdoor assembly area.",
        idempotencyKey
      }).success
    ).toBe(true);
    expect(
      ReconcileEmergencySubjectInputSchema.safeParse({
        organizationId: "org-1",
        emergencyId: idempotencyKey,
        subjectType: "child",
        subjectId: "child-1",
        classroomId: "room-a",
        expectedRevision: 1,
        status: "accounted",
        note: "Visual confirmation at assembly area.",
        idempotencyKey: "e00e77d0-543e-44cf-9b63-a41fce5225ee"
      }).success
    ).toBe(true);
    expect(
      RecordEmergencyHeadcountInputSchema.safeParse({
        organizationId: "org-1",
        emergencyId: idempotencyKey,
        classroomId: "room-a",
        expectedRevision: 0,
        childCount: 4,
        staffCount: 2,
        note: "First assembly-area count.",
        idempotencyKey: "e00e77d0-543e-44cf-9b63-a41fce5225ee"
      }).success
    ).toBe(true);
  });

  it("models offline emergency completion as an authenticated caller action", () => {
    const result = UpdateEmergencyInputSchema.safeParse({
      organizationId: "org-1",
      emergencyId: "3038dad0-7b55-41b0-adc5-81f654c7b083",
      expectedRevision: 2,
      action: "complete_offline_reconciliation",
      summary: "Two administrators reconciled the paper roster against the live snapshot.",
      idempotencyKey: "e00e77d0-543e-44cf-9b63-a41fce5225ee"
    });
    expect(result.success).toBe(true);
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
      idempotencyKey: "00000000-0000-4000-8000-000000000001",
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

  it("separates assistance creation, guardian acknowledgment, and staff management", () => {
    expect(hasPermission(["volunteer"], "assistance.create")).toBe(true);
    expect(hasPermission(["volunteer"], "assistance.manage")).toBe(false);
    expect(hasPermission(["parent"], "assistance.acknowledge")).toBe(true);
    expect(hasPermission(["parent"], "assistance.create")).toBe(false);
    expect(hasPermission(["teacher"], "assistance.manage")).toBe(true);
  });

  it("separates incident reporting from restricted administrative review", () => {
    expect(hasPermission(["volunteer"], "incidents.create")).toBe(true);
    expect(hasPermission(["teacher"], "incidents.create")).toBe(true);
    expect(hasPermission(["teacher"], "incidents.read")).toBe(false);
    expect(hasPermission(["teacher"], "incidents.manage")).toBe(false);
    expect(hasPermission(["ministry_admin"], "incidents.manage")).toBe(true);
  });

  it("allows assigned classroom staff to reconcile emergencies without activating them", () => {
    expect(hasPermission(["teacher"], "emergency.reconcile")).toBe(true);
    expect(hasPermission(["volunteer"], "emergency.reconcile")).toBe(true);
    expect(hasPermission(["teacher"], "emergency.activate")).toBe(false);
    expect(hasPermission(["ministry_admin"], "emergency.manage")).toBe(true);
  });
});
