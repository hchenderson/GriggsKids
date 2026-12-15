import { z } from "zod";

export const roles = [
  "platform_admin",
  "organization_owner",
  "ministry_admin",
  "teacher",
  "volunteer",
  "parent",
  "kiosk",
  "printing_agent"
] as const;

export type Role = (typeof roles)[number];

export const permissions = [
  "platform.organizations.provision",
  "platform.health.read",
  "organization.settings.manage",
  "organization.members.manage",
  "organization.audit.read",
  "organization.export.manage",
  "registration.review",
  "families.read",
  "families.manage",
  "children.read",
  "children.manage",
  "children.sensitive.read",
  "attendance.read",
  "attendance.precheck",
  "attendance.checkin",
  "attendance.arrival.confirm",
  "attendance.pickup.request",
  "attendance.checkout",
  "attendance.transfer",
  "attendance.override",
  "classrooms.read",
  "classrooms.manage",
  "volunteers.read",
  "volunteers.manage",
  "schedules.read",
  "schedules.manage",
  "community.read",
  "community.create",
  "community.moderate",
  "forms.manage",
  "forms.respond",
  "communications.send",
  "events.read",
  "events.manage",
  "curriculum.read",
  "curriculum.manage",
  "assistance.create",
  "assistance.read",
  "assistance.acknowledge",
  "assistance.manage",
  "incidents.create",
  "incidents.read",
  "incidents.manage",
  "emergency.activate",
  "emergency.read",
  "emergency.reconcile",
  "emergency.manage",
  "kiosk.checkin",
  "print_jobs.read",
  "print_jobs.update"
] as const;

export type Permission = (typeof permissions)[number];

const allOrganizationPermissions = permissions.filter(
  (permission) => !permission.startsWith("platform.")
);

export const rolePermissions: Readonly<Record<Role, readonly Permission[]>> = {
  platform_admin: ["platform.organizations.provision", "platform.health.read"],
  organization_owner: allOrganizationPermissions,
  ministry_admin: allOrganizationPermissions.filter(
    (permission) => permission !== "organization.members.manage"
  ),
  teacher: [
    "children.read",
    "children.sensitive.read",
    "attendance.read",
    "attendance.arrival.confirm",
    "attendance.pickup.request",
    "attendance.checkout",
    "attendance.transfer",
    "classrooms.read",
    "curriculum.read",
    "assistance.create",
    "assistance.read",
    "assistance.manage",
    "incidents.create",
    "emergency.read",
    "emergency.reconcile"
  ],
  volunteer: [
    "children.read",
    "attendance.read",
    "classrooms.read",
    "schedules.read",
    "curriculum.read",
    "assistance.create",
    "assistance.read",
    "incidents.create",
    "emergency.read",
    "emergency.reconcile"
  ],
  parent: [
    "attendance.read",
    "attendance.precheck",
    "attendance.checkin",
    "assistance.read",
    "assistance.acknowledge",
    "community.read",
    "community.create",
    "forms.respond",
    "events.read"
  ],
  kiosk: ["kiosk.checkin"],
  printing_agent: ["print_jobs.read", "print_jobs.update"]
};

export function permissionsForRoles(userRoles: readonly Role[]): Set<Permission> {
  return new Set(userRoles.flatMap((role) => rolePermissions[role]));
}

export function hasPermission(
  userRoles: readonly Role[],
  permission: Permission,
  additionalPermissions: readonly Permission[] = []
): boolean {
  return additionalPermissions.includes(permission) || permissionsForRoles(userRoles).has(permission);
}

export const featureKeys = [
  "families",
  "check_in",
  "classrooms",
  "volunteers",
  "scheduling",
  "community",
  "communications",
  "calendar",
  "events",
  "curriculum",
  "forms",
  "reporting",
  "branding",
  "migration",
  "kiosks",
  "emergency",
  "audit",
  "system_health"
] as const;

export type FeatureKey = (typeof featureKeys)[number];

export const FeatureFlagsSchema = z.object(
  Object.fromEntries(featureKeys.map((feature) => [feature, z.boolean()])) as Record<
    FeatureKey,
    z.ZodBoolean
  >
);

export type FeatureFlags = z.infer<typeof FeatureFlagsSchema>;

export const OrganizationSettingsSchema = z.object({
  organizationName: z.string().min(2).max(120),
  ministryName: z.string().min(2).max(120),
  timeZone: z.string().min(3).max(80),
  contact: z.object({
    email: z.string().email().max(254).or(z.literal("")),
    phone: z.string().max(40),
    website: z.string().url().max(300).or(z.literal(""))
  }),
  address: z.object({
    line1: z.string().max(120),
    line2: z.string().max(120),
    city: z.string().max(80),
    region: z.string().max(80),
    postalCode: z.string().max(20),
    country: z.string().max(80)
  }),
  defaultService: z.object({
    durationMinutes: z.number().int().min(15).max(480),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    checkInOpenMinutesBefore: z.number().int().min(0).max(10080),
    checkInCloseMinutesAfter: z.number().int().min(0).max(1440),
    pickupOpenMinutesAfter: z.number().int().min(-120).max(1440),
    pickupCloseMinutesAfter: z.number().int().min(1).max(2880)
  }),
  checkIn: z.object({
    preCheckInEnabled: z.boolean(),
    requirePhysicalArrival: z.boolean(),
    allowLateArrival: z.boolean()
  }),
  pickup: z.object({
    requireCredential: z.boolean(),
    administrativeExceptionsAllowed: z.boolean()
  }),
  classroom: z.object({
    recommendByAge: z.boolean(),
    recommendByGrade: z.boolean(),
    requireCapacity: z.boolean()
  }),
  notifications: z.object({
    inAppEnabled: z.boolean(),
    neutralLockScreenContent: z.boolean()
  }),
  reporting: z.object({
    absenceThresholdServices: z.number().int().min(1).max(12)
  }).default({ absenceThresholdServices: 2 })
});

export type OrganizationSettings = z.infer<typeof OrganizationSettingsSchema>;

export const BrandingSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  shortName: z.string().trim().min(2).max(40),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surfaceColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#F4F7F9"),
  logoPath: z.string().max(500).nullable(),
  assets: z.object({
    primary: z.string().max(500).nullable(),
    horizontal: z.string().max(500).nullable(),
    vertical: z.string().max(500).nullable(),
    icon: z.string().max(500).nullable()
  }).default({ primary: null, horizontal: null, vertical: null, icon: null })
});
export type Branding = z.infer<typeof BrandingSchema>;

export const OrganizationSchema = z.object({
  id: z.string().min(3).max(80),
  name: z.string().min(2).max(120),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  timeZone: z.string().min(3),
  status: z.enum(["active", "suspended", "archived"]),
  features: FeatureFlagsSchema,
  featureFlagsConfigured: z.boolean().optional(),
  settings: OrganizationSettingsSchema.optional(),
  branding: BrandingSchema
});

export type Organization = z.infer<typeof OrganizationSchema>;

export const MembershipSchema = z.object({
  organizationId: z.string().min(1),
  userId: z.string().min(1),
  displayName: z.string().max(120).optional(),
  email: z.string().email().max(254).optional(),
  phone: z.string().max(40).optional(),
  clearanceStatus: z.enum(["not_required", "pending", "current", "expired", "revoked"]).optional(),
  roles: z.array(z.enum(roles)).min(1),
  additionalPermissions: z.array(z.enum(permissions)).default([]),
  status: z.enum(["active", "suspended", "revoked"]),
  permissionVersion: z.number().int().nonnegative(),
  assignedClassroomIds: z.array(z.string()).default([])
});

export type Membership = z.infer<typeof MembershipSchema>;

export const ManagedStaffRoleSchema = z.enum([
  "organization_owner",
  "ministry_admin",
  "teacher",
  "volunteer",
  "parent"
]);

export const SaveOrganizationSettingsInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  idempotencyKey: z.string().uuid(),
  settings: OrganizationSettingsSchema,
  features: FeatureFlagsSchema,
  branding: BrandingSchema.optional()
});

export type SaveOrganizationSettingsInput = z.infer<typeof SaveOrganizationSettingsInputSchema>;

export const MigrationRowSchema = z.object({
  entity: z.enum(["household", "guardian", "child"]),
  externalId: z.string().trim().min(1).max(160),
  householdExternalId: z.string().trim().max(160).optional(),
  guardianExternalId: z.string().trim().max(160).optional(),
  displayName: z.string().trim().max(160).optional(),
  legalName: z.string().trim().max(160).optional(),
  preferredName: z.string().trim().max(120).optional(),
  dateOfBirth: z.string().trim().max(40).optional(),
  grade: z.string().trim().max(40).nullable().optional(),
  relationship: z.string().trim().max(80).optional()
});
export type MigrationRow = z.infer<typeof MigrationRowSchema>;

export const PreviewMigrationInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  migrationId: z.string().uuid(),
  sourceType: z.enum(["csv", "api"]),
  sourceLabel: z.string().trim().min(3).max(120),
  rows: z.array(MigrationRowSchema).min(1).max(500)
});
export type PreviewMigrationInput = z.infer<typeof PreviewMigrationInputSchema>;

export const ReviewMigrationInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  migrationId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  decision: z.enum(["approve_rehearsal", "reject"]),
  reason: z.string().trim().min(10).max(500)
});
export type ReviewMigrationInput = z.infer<typeof ReviewMigrationInputSchema>;

export const MigrationExecutionInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  migrationId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  batchSize: z.number().int().min(1).max(50).default(25)
});
export type MigrationExecutionInput = z.infer<typeof MigrationExecutionInputSchema>;

export const MigrationRollbackInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  migrationId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  reason: z.string().trim().min(10).max(500)
});
export type MigrationRollbackInput = z.infer<typeof MigrationRollbackInputSchema>;

const operationStatusCommands = [
  "transition_attendance", "transfer_attendance", "issue_pickup_credential", "verify_pickup_credential", "replace_pickup_credential",
  "record_classroom_headcount", "reconcile_classroom_headcount", "review_attendance_correction", "propose_attendance_correction",
  "save_service_definition", "service_instance_cancel", "service_instance_close", "save_classroom", "save_household", "save_child_profile",
  "update_child_access_grant", "create_temporary_caregiver", "revoke_temporary_caregiver", "submit_family_change_request",
  "review_parent_registration", "review_family_change_request", "save_volunteer_profile", "save_volunteer_schedule_template", "save_volunteer_assignment",
  "respond_to_volunteer_assignment", "request_volunteer_substitute", "accept_volunteer_substitute", "record_volunteer_attendance",
  "generate_volunteer_schedule",
  "save_form_version", "submit_form_response", "revoke_form_consent", "save_family_verification_policy", "complete_family_verification", "export_report", "review_migration", "review_community_post", "add_community_comment",
  "react_to_community_post", "respond_to_community_poll", "create_community_post", "upload_community_media", "save_community_resource", "review_community_resource", "register_notification_device", "unregister_notification_device", "save_organization_settings", "update_staff_membership", "create_staff_invitation",
  "cancel_staff_invitation", "accept_staff_invitation", "create_parent_assistance_request", "update_parent_assistance_request", "create_incident", "update_incident", "save_notification_preferences", "create_notification_delivery_job", "process_notification_delivery_job", "cancel_notification_delivery_job", "upload_branding_asset",
  "activate_emergency", "reconcile_subject", "record_headcount", "update_emergency", "emergency_headcount", "execute_migration_rehearsal", "rollback_migration_rehearsal"
] as const;
export const OperationStatusCommandSchema = z.enum(operationStatusCommands);
export type OperationStatusCommand = z.infer<typeof OperationStatusCommandSchema>;
export const GetOperationStatusInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  command: OperationStatusCommandSchema,
  idempotencyKey: z.string().uuid(),
  serviceInstanceId: z.string().min(1).max(128).optional(),
  emergencyId: z.string().min(1).max(128).optional()
});
export type GetOperationStatusInput = z.infer<typeof GetOperationStatusInputSchema>;

export const UpdateStaffMembershipInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  targetUserId: z.string().min(1).max(128),
  expectedPermissionVersion: z.number().int().nonnegative(),
  idempotencyKey: z.string().uuid(),
  roles: z.array(ManagedStaffRoleSchema).min(1),
  additionalPermissions: z.array(z.enum(permissions)).default([]),
  assignedClassroomIds: z.array(z.string().min(1).max(128)).max(50),
  status: z.enum(["active", "suspended", "revoked"])
});

export type UpdateStaffMembershipInput = z.infer<typeof UpdateStaffMembershipInputSchema>;

export const CreateStaffInvitationInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  idempotencyKey: z.string().uuid(),
  intendedEmail: z.string().email().max(254),
  displayName: z.string().min(2).max(120),
  roles: z.array(ManagedStaffRoleSchema).min(1),
  additionalPermissions: z.array(z.enum(permissions)).default([]),
  assignedClassroomIds: z.array(z.string().min(1).max(128)).max(50),
  expiresAt: z.string().datetime({ offset: true })
});

export type CreateStaffInvitationInput = z.infer<typeof CreateStaffInvitationInputSchema>;

export const AcceptStaffInvitationInputSchema = z.object({
  invitationToken: z.string().min(40).max(300),
  organizationId: z.string().min(1).max(128).optional(),
  idempotencyKey: z.string().uuid().optional()
});

export type AcceptStaffInvitationInput = z.infer<typeof AcceptStaffInvitationInputSchema>;

export const childRelationshipKinds = [
  "parent",
  "legal_guardian",
  "grandparent",
  "foster_caregiver",
  "temporary_caregiver",
  "emergency_contact",
  "other"
] as const;

export const ChildAccessGrantSchema = z.object({
  status: z.enum(["active", "revoked"]),
  relationship: z.enum(childRelationshipKinds),
  legalGuardian: z.boolean(),
  recordViewAllowed: z.boolean(),
  checkInAllowed: z.boolean(),
  pickupAllowed: z.boolean(),
  consentAllowed: z.boolean(),
  emergencyContactAllowed: z.boolean(),
  updateInfoAllowed: z.boolean().default(false),
  sensitiveInfoAllowed: z.boolean().default(false),
  caregiverAuthorizationId: z.string().max(128).nullable().optional(),
  effectiveAt: z.unknown().nullable(),
  expiresAt: z.unknown().nullable(),
  permissionVersion: z.number().int().positive()
});

export type ChildAccessGrant = z.infer<typeof ChildAccessGrantSchema>;

const approvedChildResolutionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("create"),
    proposedChildIndex: z.number().int().nonnegative(),
    access: ChildAccessGrantSchema.omit({
      status: true,
      effectiveAt: true,
      expiresAt: true,
      permissionVersion: true
    })
  }),
  z.object({
    kind: z.literal("link_existing"),
    proposedChildIndex: z.number().int().nonnegative(),
    childId: z.string().min(1).max(128),
    access: ChildAccessGrantSchema.omit({
      status: true,
      effectiveAt: true,
      expiresAt: true,
      permissionVersion: true
    })
  })
]);

export const ReviewRegistrationInputSchema = z.discriminatedUnion("decision", [
  z.object({
    organizationId: z.string().min(1).max(128),
    applicantUserId: z.string().min(1).max(128),
    idempotencyKey: z.string().uuid(),
    decision: z.literal("reject"),
    reason: z.string().trim().min(3).max(500)
  }),
  z.object({
    organizationId: z.string().min(1).max(128),
    applicantUserId: z.string().min(1).max(128),
    idempotencyKey: z.string().uuid(),
    decision: z.literal("approve"),
    reason: z.string().trim().min(3).max(500),
    household: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("create"),
        displayName: z.string().trim().min(2).max(120)
      }),
      z.object({
        kind: z.literal("existing"),
        householdId: z.string().min(1).max(128)
      })
    ]),
    children: z.array(approvedChildResolutionSchema).min(1).max(12)
  })
]);

export type ReviewRegistrationInput = z.infer<typeof ReviewRegistrationInputSchema>;

export const DocumentIdSchema = z.string().min(1).max(128).refine(
  (value) => !value.includes("/") && value !== "." && value !== "..",
  { message: "A single document identifier is required." }
);

export const HouseholdStatusSchema = z.enum(["active", "archived"]);
export type HouseholdStatus = z.infer<typeof HouseholdStatusSchema>;

export const SaveHouseholdInputSchema = z.object({
  organizationId: DocumentIdSchema,
  householdId: DocumentIdSchema.nullable().optional(),
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  household: z.object({
    displayName: z.string().trim().min(2).max(120),
    status: HouseholdStatusSchema,
    primaryContact: z.object({ name: z.string().trim().max(120), email: z.string().email().max(254).or(z.literal("")), phone: z.string().max(40) }),
    emergencyContacts: z.array(z.object({ name: z.string().trim().min(2).max(120), relationship: z.string().trim().max(80), phone: z.string().max(40), email: z.string().email().max(254).or(z.literal("")) })).max(12),
    communicationPreferences: z.object({ email: z.boolean(), sms: z.boolean(), phone: z.boolean() })
  })
});
export type SaveHouseholdInput = z.infer<typeof SaveHouseholdInputSchema>;

export const SaveChildProfileInputSchema = z.object({
  organizationId: DocumentIdSchema,
  childId: DocumentIdSchema.nullable().optional(),
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  child: z.object({
    legalName: z.string().trim().min(2).max(120),
    preferredName: z.string().trim().min(1).max(80),
    dateOfBirth: z.string().date(),
    grade: z.string().trim().max(40).nullable(),
    householdIds: z.array(DocumentIdSchema).min(1).max(10),
    activeClassroomId: DocumentIdSchema.nullable(),
    defaultClassroomId: DocumentIdSchema.nullable(),
    placementException: z.string().trim().max(500).nullable(),
    status: HouseholdStatusSchema,
    photoConsent: z.enum(["granted", "declined", "unknown"]),
    emergencyResponseInformation: z.string().max(2000),
    allergies: z.array(z.string().trim().min(1).max(160)).max(20),
    medicalInformation: z.string().max(4000),
    accommodationNeeds: z.string().max(4000),
    communicationNeeds: z.string().max(2000),
    emergencyContacts: z.array(z.object({ name: z.string().trim().min(2).max(120), relationship: z.string().trim().max(80), phone: z.string().max(40) })).max(12)
  })
});
export type SaveChildProfileInput = z.infer<typeof SaveChildProfileInputSchema>;

export const UpdateChildAccessGrantInputSchema = z.object({
  organizationId: DocumentIdSchema,
  childId: DocumentIdSchema,
  householdId: DocumentIdSchema,
  targetUserId: z.string().min(1).max(128),
  idempotencyKey: z.string().uuid(),
  expectedPermissionVersion: z.number().int().nonnegative().optional(),
  access: ChildAccessGrantSchema.omit({ status: true, effectiveAt: true, expiresAt: true, permissionVersion: true })
    .extend({ effectiveAt: z.string().datetime({ offset: true }).nullable(), expiresAt: z.string().datetime({ offset: true }).nullable(), status: z.enum(["active", "revoked"]) })
});
export type UpdateChildAccessGrantInput = z.infer<typeof UpdateChildAccessGrantInputSchema>;

export const CreateTemporaryCaregiverInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  caregiverUserId: z.string().min(1).max(128),
  childIds: z.array(DocumentIdSchema).min(1).max(12),
  relationship: z.string().trim().min(2).max(80),
  effectiveAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }),
  serviceInstanceIds: z.array(DocumentIdSchema).max(20),
  pickupAllowed: z.boolean(),
  checkInAllowed: z.boolean(),
  emergencyContactAllowed: z.boolean()
}).superRefine((input, ctx) => {
  if (new Date(input.expiresAt) <= new Date(input.effectiveAt)) ctx.addIssue({ code: "custom", path: ["expiresAt"], message: "Expiration must be after the effective time." });
  if (!input.pickupAllowed && !input.checkInAllowed && !input.emergencyContactAllowed) ctx.addIssue({ code: "custom", path: ["pickupAllowed"], message: "At least one narrowly scoped action is required." });
});
export type CreateTemporaryCaregiverInput = z.infer<typeof CreateTemporaryCaregiverInputSchema>;

export const RevokeTemporaryCaregiverInputSchema = z.object({ organizationId: DocumentIdSchema, authorizationId: DocumentIdSchema, idempotencyKey: z.string().uuid(), reason: z.string().trim().min(3).max(500) });
export type RevokeTemporaryCaregiverInput = z.infer<typeof RevokeTemporaryCaregiverInputSchema>;

export const SubmitFamilyChangeRequestInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  childId: DocumentIdSchema.nullable().optional(),
  householdId: DocumentIdSchema.nullable().optional(),
  kind: z.enum(["contact", "child_profile", "guardian_access", "caregiver"]),
  reason: z.string().trim().min(3).max(500),
  proposedChanges: z.record(z.string().max(80), z.unknown()).refine((value) => Object.keys(value).length > 0 && Object.keys(value).length <= 20)
});
export type SubmitFamilyChangeRequestInput = z.infer<typeof SubmitFamilyChangeRequestInputSchema>;

export const ReviewFamilyChangeRequestInputSchema = z.object({
  organizationId: DocumentIdSchema,
  requestId: DocumentIdSchema,
  decision: z.enum(["approve", "reject", "request_information"]),
  reason: z.string().trim().min(10).max(1000),
  idempotencyKey: z.string().uuid()
});
export type ReviewFamilyChangeRequestInput = z.infer<typeof ReviewFamilyChangeRequestInputSchema>;

export const attendanceStates = [
  "pre_checked_in",
  "checked_in",
  "present",
  "pickup_requested",
  "checked_out",
  "cancelled",
  "no_show"
] as const;

export type AttendanceState = (typeof attendanceStates)[number];

export const attendanceActions = [
  "precheck",
  "arrive_on_site",
  "confirm_handoff",
  "request_pickup",
  "cancel_pickup_request",
  "complete_checkout",
  "cancel",
  "mark_no_show"
] as const;

export type AttendanceAction = (typeof attendanceActions)[number];

export const transitionByAction: Readonly<
  Record<AttendanceAction, Readonly<Partial<Record<AttendanceState, AttendanceState>>>>
> = {
  precheck: {},
  arrive_on_site: { pre_checked_in: "checked_in" },
  confirm_handoff: { checked_in: "present" },
  request_pickup: { present: "pickup_requested" },
  cancel_pickup_request: { pickup_requested: "present" },
  complete_checkout: { present: "checked_out", pickup_requested: "checked_out" },
  cancel: { pre_checked_in: "cancelled", checked_in: "cancelled" },
  mark_no_show: { pre_checked_in: "no_show", checked_in: "no_show" }
};

export const requiredPermissionByAction: Readonly<Record<AttendanceAction, Permission>> = {
  precheck: "attendance.precheck",
  arrive_on_site: "attendance.checkin",
  confirm_handoff: "attendance.arrival.confirm",
  request_pickup: "attendance.pickup.request",
  cancel_pickup_request: "attendance.pickup.request",
  complete_checkout: "attendance.checkout",
  cancel: "attendance.checkin",
  mark_no_show: "attendance.override"
};

export function getNextAttendanceState(
  currentState: AttendanceState | null,
  action: AttendanceAction
): AttendanceState | null {
  if (action === "precheck") {
    return currentState === null ? "pre_checked_in" : null;
  }

  if (action === "arrive_on_site" && currentState === null) {
    return "checked_in";
  }

  if (currentState === null) {
    return null;
  }

  return transitionByAction[action][currentState] ?? null;
}

export const TransitionAttendanceInputSchema = z
  .object({
    organizationId: DocumentIdSchema,
    serviceInstanceId: DocumentIdSchema,
    childId: DocumentIdSchema,
    action: z.enum(attendanceActions),
    idempotencyKey: z.string().uuid(),
    classroomId: DocumentIdSchema.optional(),
    reason: z.string().trim().min(3).max(500).optional(),
    pickupVerificationId: z.string().uuid().optional(),
    pickupRelease: z
      .object({
        verificationMethod: z.enum([
          "digital_credential",
          "printed_credential",
          "manual_exception"
        ]),
        receivingAdultName: z.string().trim().min(2).max(120),
        receivingAdultRelationship: z.string().trim().min(2).max(80).optional()
      })
      .optional()
  })
  .superRefine((input, context) => {
    if (input.action === "complete_checkout" && !input.pickupRelease) {
      context.addIssue({
        code: "custom",
        path: ["pickupRelease"],
        message: "Pickup release details are required for checkout."
      });
    }

    if (
      input.action === "complete_checkout" &&
      input.pickupRelease?.verificationMethod === "manual_exception" &&
      !input.reason
    ) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A manual pickup exception requires a reason."
      });
    }
  });

export type TransitionAttendanceInput = z.infer<typeof TransitionAttendanceInputSchema>;

export const TransferAttendanceInputSchema = z
  .object({
    organizationId: z.string().min(1).max(128),
    serviceInstanceId: z.string().min(1).max(128),
    childId: z.string().min(1).max(128),
    fromClassroomId: z.string().min(1).max(128),
    toClassroomId: z.string().min(1).max(128),
    expectedRevision: z.number().int().positive(),
    idempotencyKey: z.string().uuid(),
    reason: z.string().trim().min(3).max(500)
  })
  .refine((input) => input.fromClassroomId !== input.toClassroomId, {
    path: ["toClassroomId"],
    message: "The destination classroom must be different."
  });

export type TransferAttendanceInput = z.infer<typeof TransferAttendanceInputSchema>;

export const attendanceCorrectionStates = [
  "pre_checked_in",
  "checked_in",
  "present",
  "pickup_requested",
  "cancelled",
  "no_show"
] as const;

export type AttendanceCorrectionState = (typeof attendanceCorrectionStates)[number];

export const ProposeAttendanceCorrectionInputSchema = z
  .object({
    organizationId: z.string().min(1).max(128),
    serviceInstanceId: z.string().min(1).max(128),
    childId: z.string().min(1).max(128),
    expectedRevision: z.number().int().positive(),
    correctedState: z.enum(attendanceCorrectionStates),
    correctedClassroomId: z.string().min(1).max(128).nullable(),
    effectiveAt: z.string().datetime({ offset: true }),
    idempotencyKey: z.string().uuid(),
    reason: z.string().trim().min(10).max(1000)
  })
  .superRefine((input, context) => {
    if (
      ["present", "pickup_requested"].includes(input.correctedState) &&
      input.correctedClassroomId === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["correctedClassroomId"],
        message: "A physically present child must be assigned to a classroom."
      });
    }
  });

export type ProposeAttendanceCorrectionInput = z.infer<
  typeof ProposeAttendanceCorrectionInputSchema
>;

export const ReviewAttendanceCorrectionInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
  correctionId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().min(10).max(1000),
  idempotencyKey: z.string().uuid()
});

export type ReviewAttendanceCorrectionInput = z.infer<
  typeof ReviewAttendanceCorrectionInputSchema
>;

export const AttendanceCorrectionRequestSchema = z.object({
  organizationId: z.string().min(1),
  serviceInstanceId: z.string().min(1),
  childId: z.string().min(1),
  expectedRevision: z.number().int().positive(),
  before: z.object({
    state: z.enum(attendanceStates),
    classroomId: z.string().nullable(),
    revision: z.number().int().positive(),
    preCheckedInAt: z.unknown().nullable(),
    checkedInAt: z.unknown().nullable(),
    presentAt: z.unknown().nullable(),
    pickupRequestedAt: z.unknown().nullable(),
    checkedOutAt: z.unknown().nullable()
  }),
  correctedState: z.enum(attendanceCorrectionStates),
  correctedClassroomId: z.string().nullable(),
  effectiveAt: z.unknown(),
  effectiveAtInput: z.string().datetime({ offset: true }),
  reason: z.string().min(10),
  status: z.enum(["pending", "approved", "rejected"]),
  proposedBy: z.string().min(1),
  proposedAt: z.unknown(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.unknown().nullable(),
  reviewReason: z.string().nullable(),
  resultRevision: z.number().int().positive().nullable().optional()
});

export type AttendanceCorrectionRequest = z.infer<
  typeof AttendanceCorrectionRequestSchema
>;

export const parentAssistanceCategories = [
  "general_assistance",
  "diaper_change",
  "comfort",
  "medical_concern",
  "early_pickup",
  "other"
] as const;

export type ParentAssistanceCategory = (typeof parentAssistanceCategories)[number];

export const parentAssistanceStatuses = [
  "open",
  "acknowledged",
  "escalated",
  "resolved"
] as const;

export type ParentAssistanceStatus = (typeof parentAssistanceStatuses)[number];

export const CreateParentAssistanceRequestInputSchema = z
  .object({
    organizationId: z.string().min(1).max(128),
    serviceInstanceId: z.string().min(1).max(128),
    childId: z.string().min(1).max(128),
    classroomId: z.string().min(1).max(128),
    category: z.enum(parentAssistanceCategories),
    details: z.string().trim().min(3).max(500).optional(),
    idempotencyKey: z.string().uuid()
  })
  .superRefine((input, context) => {
    if (input.category === "other" && !input.details) {
      context.addIssue({
        code: "custom",
        path: ["details"],
        message: "Other assistance requests require a brief explanation."
      });
    }
  });

export type CreateParentAssistanceRequestInput = z.infer<
  typeof CreateParentAssistanceRequestInputSchema
>;

const ParentAssistanceUpdateBaseSchema = z.object({
  organizationId: z.string().min(1).max(128),
  requestId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid()
});

export const UpdateParentAssistanceRequestInputSchema = z.discriminatedUnion("action", [
  ParentAssistanceUpdateBaseSchema.extend({ action: z.literal("acknowledge") }),
  ParentAssistanceUpdateBaseSchema.extend({
    action: z.literal("escalate"),
    reason: z.string().trim().min(5).max(500)
  }),
  ParentAssistanceUpdateBaseSchema.extend({
    action: z.literal("resolve"),
    reason: z.string().trim().min(5).max(500)
  })
]);

export type UpdateParentAssistanceRequestInput = z.infer<
  typeof UpdateParentAssistanceRequestInputSchema
>;

export const ParentAssistanceRequestSchema = z.object({
  organizationId: z.string().min(1),
  serviceInstanceId: z.string().min(1),
  childId: z.string().min(1),
  classroomId: z.string().min(1),
  childDisplayNameSnapshot: z.string().min(1),
  classroomNameSnapshot: z.string().min(1),
  category: z.enum(parentAssistanceCategories),
  details: z.string().nullable(),
  status: z.enum(parentAssistanceStatuses),
  revision: z.number().int().positive(),
  recipientUserIds: z.array(z.string().min(1)),
  notificationStatus: z.enum(["in_app_created", "no_authorized_recipient"]),
  requestedBy: z.string().min(1),
  requestedAt: z.unknown(),
  acknowledgedBy: z.string().nullable(),
  acknowledgedAt: z.unknown().nullable(),
  escalationLevel: z.number().int().nonnegative(),
  escalatedBy: z.string().nullable(),
  escalatedAt: z.unknown().nullable(),
  escalationReason: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.unknown().nullable(),
  resolutionNote: z.string().nullable(),
  updatedAt: z.unknown(),
  updatedBy: z.string().min(1)
});

export type ParentAssistanceRequest = z.infer<typeof ParentAssistanceRequestSchema>;

export const incidentCategories = [
  "injury",
  "illness",
  "medical",
  "behavior",
  "safety",
  "custody_pickup",
  "other"
] as const;

export type IncidentCategory = (typeof incidentCategories)[number];

export const incidentSeverities = ["minor", "moderate", "serious", "critical"] as const;
export type IncidentSeverity = (typeof incidentSeverities)[number];

export const incidentStatuses = ["submitted", "under_review", "follow_up", "resolved"] as const;
export type IncidentStatus = (typeof incidentStatuses)[number];

export const parentNotificationStatuses = [
  "pending_decision",
  "pending",
  "notified",
  "not_required",
  "no_authorized_recipient"
] as const;
export type ParentNotificationStatus = (typeof parentNotificationStatuses)[number];

export const parentNotificationMethods = [
  "in_app",
  "phone",
  "in_person",
  "email",
  "not_required"
] as const;
export type ParentNotificationMethod = (typeof parentNotificationMethods)[number];

export const CreateIncidentInputSchema = z
  .object({
    organizationId: z.string().min(1).max(128),
    serviceInstanceId: z.string().min(1).max(128),
    classroomId: z.string().min(1).max(128),
    childId: z.string().min(1).max(128).nullable(),
    occurredAt: z.string().datetime({ offset: true }),
    category: z.enum(incidentCategories),
    severity: z.enum(incidentSeverities),
    description: z.string().trim().min(10).max(4000),
    actionsTaken: z.string().trim().min(3).max(4000),
    followUpRequired: z.string().trim().min(3).max(2000).nullable(),
    parentNotificationRecommended: z.boolean(),
    idempotencyKey: z.string().uuid()
  })
  .superRefine((input, context) => {
    if (input.category === "other" && input.description.length < 20) {
      context.addIssue({
        code: "custom",
        path: ["description"],
        message: "Other incidents require a specific description."
      });
    }
  });

export type CreateIncidentInput = z.infer<typeof CreateIncidentInputSchema>;

const UpdateIncidentBaseSchema = z.object({
  organizationId: z.string().min(1).max(128),
  incidentId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid()
});

const IncidentAmendmentChangesSchema = z
  .object({
    description: z.string().trim().min(10).max(4000).optional(),
    actionsTaken: z.string().trim().min(3).max(4000).optional(),
    followUpRequired: z.string().trim().min(3).max(2000).nullable().optional(),
    severity: z.enum(incidentSeverities).optional()
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "At least one incident field must change."
  });

export const UpdateIncidentInputSchema = z.discriminatedUnion("action", [
  UpdateIncidentBaseSchema.extend({
    action: z.literal("start_review"),
    note: z.string().trim().min(10).max(2000)
  }),
  UpdateIncidentBaseSchema.extend({
    action: z.literal("amend"),
    reason: z.string().trim().min(10).max(2000),
    changes: IncidentAmendmentChangesSchema
  }),
  UpdateIncidentBaseSchema.extend({
    action: z.literal("record_parent_notification"),
    method: z.enum(parentNotificationMethods),
    note: z.string().trim().min(5).max(2000)
  }),
  UpdateIncidentBaseSchema.extend({
    action: z.literal("resolve"),
    resolution: z.string().trim().min(10).max(2000)
  })
]);

export type UpdateIncidentInput = z.infer<typeof UpdateIncidentInputSchema>;

export const IncidentRecordSchema = z.object({
  organizationId: z.string().min(1),
  serviceInstanceId: z.string().min(1),
  classroomId: z.string().min(1),
  classroomNameSnapshot: z.string().min(1),
  childId: z.string().nullable(),
  childDisplayNameSnapshot: z.string().nullable(),
  occurredAt: z.unknown(),
  occurredAtInput: z.string().datetime({ offset: true }),
  category: z.enum(incidentCategories),
  severity: z.enum(incidentSeverities),
  description: z.string().min(10),
  actionsTaken: z.string().min(3),
  followUpRequired: z.string().nullable(),
  status: z.enum(incidentStatuses),
  revision: z.number().int().positive(),
  reportedBy: z.string().min(1),
  reportedAt: z.unknown(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.unknown().nullable(),
  reviewNote: z.string().nullable(),
  parentNotificationRequired: z.boolean(),
  parentNotificationStatus: z.enum(parentNotificationStatuses),
  parentNotificationMethod: z.enum(parentNotificationMethods).nullable(),
  parentNotificationBy: z.string().nullable(),
  parentNotificationAt: z.unknown().nullable(),
  parentNotificationNote: z.string().nullable(),
  resolution: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.unknown().nullable(),
  updatedBy: z.string().min(1),
  updatedAt: z.unknown()
});

export type IncidentRecord = z.infer<typeof IncidentRecordSchema>;

export const emergencyKinds = [
  "evacuation",
  "shelter_in_place",
  "lockdown",
  "medical",
  "other"
] as const;
export type EmergencyKind = (typeof emergencyKinds)[number];

export const emergencyStatuses = ["active", "reconciliation_pending", "resolved"] as const;
export type EmergencyStatus = (typeof emergencyStatuses)[number];

export const emergencyChildStatuses = [
  "unreconciled",
  "accounted",
  "unaccounted",
  "evacuated"
] as const;
export type EmergencyChildStatus = (typeof emergencyChildStatuses)[number];

export const emergencyStaffStatuses = ["unconfirmed", "present", "unaccounted", "evacuated"] as const;
export type EmergencyStaffStatus = (typeof emergencyStaffStatuses)[number];

export const ActivateEmergencyInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
  kind: z.enum(emergencyKinds),
  instructions: z.string().trim().min(10).max(2000),
  idempotencyKey: z.string().uuid()
});
export type ActivateEmergencyInput = z.infer<typeof ActivateEmergencyInputSchema>;

const ReconcileEmergencySubjectBaseSchema = z.object({
  organizationId: z.string().min(1).max(128),
  emergencyId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  note: z.string().trim().min(3).max(1000)
});

export const ReconcileEmergencySubjectInputSchema = z.discriminatedUnion("subjectType", [
  ReconcileEmergencySubjectBaseSchema.extend({
    subjectType: z.literal("child"),
    subjectId: z.string().min(1).max(128),
    classroomId: z.string().min(1).max(128),
    status: z.enum(emergencyChildStatuses).exclude(["unreconciled"])
  }),
  ReconcileEmergencySubjectBaseSchema.extend({
    subjectType: z.literal("staff"),
    subjectId: z.string().min(1).max(128),
    classroomId: z.string().min(1).max(128),
    status: z.enum(emergencyStaffStatuses).exclude(["unconfirmed"])
  })
]);
export type ReconcileEmergencySubjectInput = z.infer<
  typeof ReconcileEmergencySubjectInputSchema
>;

export const RecordEmergencyHeadcountInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  emergencyId: z.string().uuid(),
  classroomId: z.string().min(1).max(128),
  expectedRevision: z.number().int().nonnegative(),
  childCount: z.number().int().nonnegative().max(500),
  staffCount: z.number().int().nonnegative().max(200),
  note: z.string().trim().min(3).max(1000),
  idempotencyKey: z.string().uuid()
});
export type RecordEmergencyHeadcountInput = z.infer<
  typeof RecordEmergencyHeadcountInputSchema
>;

const UpdateEmergencyBaseSchema = z.object({
  organizationId: z.string().min(1).max(128),
  emergencyId: z.string().uuid(),
  expectedRevision: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  summary: z.string().trim().min(10).max(2000)
});

export const UpdateEmergencyInputSchema = z.discriminatedUnion("action", [
  UpdateEmergencyBaseSchema.extend({
    action: z.literal("resolve"),
    offlineRecordsUsed: z.boolean()
  }),
  UpdateEmergencyBaseSchema.extend({
    action: z.literal("complete_offline_reconciliation")
  })
]);
export type UpdateEmergencyInput = z.infer<typeof UpdateEmergencyInputSchema>;

export const EmergencyRecordSchema = z.object({
  organizationId: z.string().min(1),
  serviceInstanceId: z.string().min(1),
  serviceNameSnapshot: z.string().min(1),
  kind: z.enum(emergencyKinds),
  instructions: z.string().min(10),
  status: z.enum(emergencyStatuses),
  revision: z.number().int().positive(),
  childCountSnapshot: z.number().int().nonnegative(),
  staffCountSnapshot: z.number().int().nonnegative(),
  activatedBy: z.string().min(1),
  activatedAt: z.unknown(),
  snapshotAt: z.unknown(),
  offlineRecordsUsed: z.boolean(),
  offlineReconciliationSubmittedBy: z.string().nullable(),
  resolutionSummary: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.unknown().nullable(),
  reconciliationReviewedBy: z.string().nullable(),
  reconciliationReviewedAt: z.unknown().nullable(),
  updatedBy: z.string().min(1),
  updatedAt: z.unknown()
});
export type EmergencyRecord = z.infer<typeof EmergencyRecordSchema>;

export const AttendanceRecordSchema = z.object({
  organizationId: z.string(),
  serviceInstanceId: z.string(),
  childId: z.string(),
  state: z.enum(attendanceStates),
  classroomId: z.string().nullable(),
  revision: z.number().int().nonnegative(),
  preCheckedInAt: z.unknown().nullable(),
  checkedInAt: z.unknown().nullable(),
  presentAt: z.unknown().nullable(),
  pickupRequestedAt: z.unknown().nullable(),
  checkedOutAt: z.unknown().nullable(),
  updatedAt: z.unknown(),
  updatedBy: z.string()
});

export type AttendanceRecord = z.infer<typeof AttendanceRecordSchema>;

export const ServiceInstanceSchema = z.object({
  organizationId: z.string(),
  name: z.string().min(2).max(120),
  timeZone: z.string().min(3),
  startsAt: z.unknown(),
  checkInOpensAt: z.unknown(),
  checkInClosesAt: z.unknown(),
  pickupOpensAt: z.unknown(),
  status: z.enum(["scheduled", "open", "closed", "cancelled"]),
  sourceDefinitionId: z.string().nullable(),
  configurationSnapshot: z.record(z.string(), z.unknown())
});

const serviceDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use an ISO calendar date.");
const serviceTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour local time.");

export const ServiceDefinitionSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  status: z.enum(["draft", "active", "archived"]),
  kind: z.enum(["one_time", "recurring"]),
  timeZone: z.string().min(3).max(80),
  startDate: serviceDateSchema,
  endDate: serviceDateSchema.nullable(),
  startTime: serviceTimeSchema,
  durationMinutes: z.number().int().min(15).max(720),
  recurrence: z
    .object({
      frequency: z.literal("weekly"),
      weekday: z.number().int().min(1).max(7),
      interval: z.number().int().min(1).max(4)
    })
    .nullable(),
  exceptions: z.array(
    z.object({
      date: serviceDateSchema,
      status: z.enum(["cancelled", "skipped"]),
      note: z.string().trim().max(300).nullable()
    })
  ).max(100),
  windows: z.object({
    preCheckInOpenMinutesBefore: z.number().int().min(0).max(10080),
    checkInOpenMinutesBefore: z.number().int().min(0).max(1440),
    checkInCloseMinutesAfter: z.number().int().min(0).max(1440),
    pickupOpenMinutesAfter: z.number().int().min(-1440).max(1440),
    pickupCloseMinutesAfter: z.number().int().min(1).max(1440)
  }),
  classroomIds: z.array(z.string().min(1).max(80)).max(100),
  lateArrivalPolicy: z.enum(["allow", "staff_review", "deny"]),
  administrativeExceptionsAllowed: z.boolean()
});

export type ServiceDefinition = z.infer<typeof ServiceDefinitionSchema>;

export const SaveServiceDefinitionInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceDefinitionId: z.string().regex(/^[a-z0-9][a-z0-9-]{2,79}$/).optional(),
  idempotencyKey: z.string().uuid(),
  definition: ServiceDefinitionSchema.omit({ organizationId: true })
});
export type SaveServiceDefinitionInput = z.infer<typeof SaveServiceDefinitionInputSchema>;

export const ServiceInstanceCommandInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
  idempotencyKey: z.string().uuid(),
  reason: z.string().trim().min(10).max(500).optional()
});
export type ServiceInstanceCommandInput = z.infer<typeof ServiceInstanceCommandInputSchema>;

export const RecordClassroomHeadcountInputSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  classroomId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  observedChildIds: z.array(DocumentIdSchema).max(500),
  unexpectedChildIds: z.array(DocumentIdSchema).max(500),
  note: z.string().trim().min(3).max(1000),
  idempotencyKey: z.string().uuid()
});
export type RecordClassroomHeadcountInput = z.infer<typeof RecordClassroomHeadcountInputSchema>;

export const ReconcileClassroomHeadcountInputSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  classroomId: DocumentIdSchema,
  expectedRevision: z.number().int().positive(),
  resolution: z.enum(["resolved", "reopened"]),
  note: z.string().trim().min(10).max(1000),
  idempotencyKey: z.string().uuid()
});
export type ReconcileClassroomHeadcountInput = z.infer<typeof ReconcileClassroomHeadcountInputSchema>;

export const GetClassroomRosterInputSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  classroomId: DocumentIdSchema
});
export type GetClassroomRosterInput = z.infer<typeof GetClassroomRosterInputSchema>;

export const GetAuthorizedClassroomsInputSchema = z.object({
  organizationId: DocumentIdSchema
});
export type GetAuthorizedClassroomsInput = z.infer<typeof GetAuthorizedClassroomsInputSchema>;

export const ClassroomSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500),
  location: z.string().trim().max(160),
  minimumAgeMonths: z.number().int().min(0).max(240).nullable(),
  maximumAgeMonths: z.number().int().min(0).max(240).nullable(),
  eligibleGrades: z.array(z.string().trim().min(1).max(40)).max(30),
  maximumCapacity: z.number().int().min(1).max(500),
  minimumStaffing: z.number().int().min(0).max(100),
  status: z.enum(["active", "disabled", "archived"]),
  assignedTeacherIds: z.array(z.string().min(1)).max(100),
  availableServiceIds: z.array(z.string().min(1)).max(100),
  defaultRecommendation: z.boolean()
});
export type Classroom = z.infer<typeof ClassroomSchema>;

export const SaveClassroomInputSchema = z.object({
  organizationId: z.string().min(1).max(128),
  classroomId: z.string().regex(/^[a-z0-9][a-z0-9-]{2,79}$/).optional(),
  idempotencyKey: z.string().uuid(),
  classroom: ClassroomSchema.omit({ organizationId: true })
});
export type SaveClassroomInput = z.infer<typeof SaveClassroomInputSchema>;

export const VolunteerClearanceStatusSchema = z.enum(["pending", "current", "expired", "revoked"]);
export type VolunteerClearanceStatus = z.infer<typeof VolunteerClearanceStatusSchema>;

export const VolunteerAvailabilitySchema = z.object({
  weekday: z.number().int().min(1).max(7),
  startTime: serviceTimeSchema,
  endTime: serviceTimeSchema
}).refine((value) => value.startTime < value.endTime, { message: "Availability must end after it starts." });

export const VolunteerQualificationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  classroomIds: z.array(DocumentIdSchema).max(100),
  expiresAt: z.string().datetime({ offset: true }).nullable()
});

export const VolunteerProfileSchema = z.object({
  organizationId: DocumentIdSchema,
  userId: DocumentIdSchema,
  displayName: z.string().trim().min(2).max(120),
  email: z.string().email().max(254).or(z.literal("")),
  phone: z.string().max(40),
  status: z.enum(["active", "inactive"]),
  clearanceStatus: VolunteerClearanceStatusSchema,
  clearanceExpiresAt: z.string().datetime({ offset: true }).nullable(),
  qualifications: z.array(VolunteerQualificationSchema).max(50),
  training: z.array(z.object({ name: z.string().trim().min(2).max(120), completedAt: z.string().datetime({ offset: true }).nullable(), expiresAt: z.string().datetime({ offset: true }).nullable() })).max(50),
  recurringAvailability: z.array(VolunteerAvailabilitySchema).max(14),
  unavailableDates: z.array(serviceDateSchema).max(366),
  assignedClassroomIds: z.array(DocumentIdSchema).max(100),
  revision: z.number().int().nonnegative()
});
export type VolunteerProfile = z.infer<typeof VolunteerProfileSchema>;

export const VolunteerAssignmentStatusSchema = z.enum(["draft", "published", "accepted", "rejected", "cancelled"]);
export type VolunteerAssignmentStatus = z.infer<typeof VolunteerAssignmentStatusSchema>;

export const VolunteerAssignmentSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  classroomId: DocumentIdSchema,
  volunteerId: DocumentIdSchema,
  role: z.string().trim().min(2).max(80),
  status: VolunteerAssignmentStatusSchema,
  serviceName: z.string().trim().min(2).max(120),
  classroomName: z.string().trim().min(2).max(120),
  serviceStartsAt: z.string().datetime({ offset: true }),
  serviceEndsAt: z.string().datetime({ offset: true }),
  attendanceStatus: z.enum(["unrecorded", "attended", "no_show"]),
  revision: z.number().int().nonnegative(),
  respondedAt: z.string().datetime({ offset: true }).nullable(),
  respondedBy: DocumentIdSchema.nullable()
});
export type VolunteerAssignment = z.infer<typeof VolunteerAssignmentSchema>;

const VolunteerScheduleTemplateBaseSchema = z.object({
  organizationId: DocumentIdSchema,
  volunteerId: DocumentIdSchema,
  classroomId: DocumentIdSchema,
  role: z.string().trim().min(2).max(80),
  weekday: z.number().int().min(1).max(7),
  startTime: serviceTimeSchema,
  endTime: serviceTimeSchema,
  startsOn: serviceDateSchema,
  endsOn: serviceDateSchema.nullable(),
  status: z.enum(["active", "paused"]),
  revision: z.number().int().nonnegative()
});

export const SaveVolunteerProfileInputSchema = z.object({
  organizationId: DocumentIdSchema,
  userId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  profile: z.object({
    displayName: z.string().trim().min(2).max(120),
    email: z.string().email().max(254).or(z.literal("")),
    phone: z.string().max(40),
    status: z.enum(["active", "inactive"]),
    clearanceStatus: VolunteerClearanceStatusSchema,
    clearanceExpiresAt: z.string().datetime({ offset: true }).nullable(),
    qualifications: z.array(VolunteerQualificationSchema).max(50),
    training: z.array(z.object({ name: z.string().trim().min(2).max(120), completedAt: z.string().datetime({ offset: true }).nullable(), expiresAt: z.string().datetime({ offset: true }).nullable() })).max(50),
    recurringAvailability: z.array(VolunteerAvailabilitySchema).max(14),
    unavailableDates: z.array(serviceDateSchema).max(366),
    assignedClassroomIds: z.array(DocumentIdSchema).max(100)
  })
});
export const VolunteerScheduleTemplateSchema = VolunteerScheduleTemplateBaseSchema.refine((value) => value.startTime < value.endTime, { message: "Template must end after it starts." });
export type SaveVolunteerProfileInput = z.infer<typeof SaveVolunteerProfileInputSchema>;

export const SaveVolunteerScheduleTemplateInputSchema = z.object({
  organizationId: DocumentIdSchema,
  volunteerId: DocumentIdSchema,
  templateId: DocumentIdSchema.nullable().optional(),
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  template: VolunteerScheduleTemplateBaseSchema.omit({ organizationId: true, volunteerId: true, revision: true })
});
export type SaveVolunteerScheduleTemplateInput = z.infer<typeof SaveVolunteerScheduleTemplateInputSchema>;

export const GenerateVolunteerScheduleInputSchema = z.object({
  organizationId: DocumentIdSchema,
  fromDate: serviceDateSchema,
  toDate: serviceDateSchema,
  idempotencyKey: z.string().uuid()
}).refine((value) => value.fromDate <= value.toDate, { message: "The schedule range must be ordered." });
export type GenerateVolunteerScheduleInput = z.infer<typeof GenerateVolunteerScheduleInputSchema>;

export const SaveVolunteerAssignmentInputSchema = z.object({
  organizationId: DocumentIdSchema,
  assignmentId: DocumentIdSchema.nullable().optional(),
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  assignment: z.object({
    serviceInstanceId: DocumentIdSchema,
    classroomId: DocumentIdSchema,
    volunteerId: DocumentIdSchema,
    role: z.string().trim().min(2).max(80),
    status: VolunteerAssignmentStatusSchema,
    serviceName: z.string().trim().min(2).max(120),
    classroomName: z.string().trim().min(2).max(120),
    serviceStartsAt: z.string().datetime({ offset: true }),
    serviceEndsAt: z.string().datetime({ offset: true }),
    attendanceStatus: z.enum(["unrecorded", "attended", "no_show"])
  })
});
export type SaveVolunteerAssignmentInput = z.infer<typeof SaveVolunteerAssignmentInputSchema>;

export const RespondToVolunteerAssignmentInputSchema = z.object({
  organizationId: DocumentIdSchema,
  assignmentId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  response: z.enum(["accept", "reject"]),
  idempotencyKey: z.string().uuid(),
  reason: z.string().trim().max(500).optional()
});
export type RespondToVolunteerAssignmentInput = z.infer<typeof RespondToVolunteerAssignmentInputSchema>;

export const RequestVolunteerSubstituteInputSchema = z.object({
  organizationId: DocumentIdSchema,
  assignmentId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  reason: z.string().trim().min(3).max(500)
});
export type RequestVolunteerSubstituteInput = z.infer<typeof RequestVolunteerSubstituteInputSchema>;

export const AcceptVolunteerSubstituteInputSchema = z.object({
  organizationId: DocumentIdSchema,
  requestId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  idempotencyKey: z.string().uuid()
});
export type AcceptVolunteerSubstituteInput = z.infer<typeof AcceptVolunteerSubstituteInputSchema>;

export const RecordVolunteerAttendanceInputSchema = z.object({
  organizationId: DocumentIdSchema,
  assignmentId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  attendanceStatus: z.enum(["attended", "no_show"]),
  idempotencyKey: z.string().uuid(),
  note: z.string().trim().max(500).optional()
});
export type RecordVolunteerAttendanceInput = z.infer<typeof RecordVolunteerAttendanceInputSchema>;

export const CommunityPostStatusSchema = z.enum(["draft", "pending", "approved", "rejected", "scheduled", "archived"]);
export const CommunityPostTypeSchema = z.enum(["announcement", "parent_post", "lesson_recap", "poll"]);
export const CommunityPostAudienceSchema = z.enum(["organization", "classroom"]);
export const CommunityPostSchema = z.object({
  organizationId: DocumentIdSchema,
  id: DocumentIdSchema,
  authorId: DocumentIdSchema,
  authorName: z.string().trim().min(2).max(120),
  audience: CommunityPostAudienceSchema,
  classroomId: DocumentIdSchema.nullable(),
  type: CommunityPostTypeSchema,
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(5000),
  status: CommunityPostStatusSchema,
  pinned: z.boolean(),
  allowComments: z.boolean(),
  scheduledAt: z.string().datetime({ offset: true }).nullable(),
  publishedAt: z.string().datetime({ offset: true }).nullable(),
  revision: z.number().int().nonnegative()
});
export type CommunityPost = z.infer<typeof CommunityPostSchema>;

export const CommunityPollOptionSchema = z.object({
  id: DocumentIdSchema,
  label: z.string().trim().min(1).max(160)
});
export const CommunityPollSchema = z.object({
  postId: DocumentIdSchema,
  options: z.array(CommunityPollOptionSchema).min(2).max(8),
  allowMultiple: z.boolean(),
  resultsVisibility: z.enum(["after_vote", "always", "never"]),
  closesAt: z.string().datetime({ offset: true }).nullable()
});
export type CommunityPoll = z.infer<typeof CommunityPollSchema>;

export const CommunityResourceSchema = z.object({
  organizationId: DocumentIdSchema,
  id: DocumentIdSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(2000),
  category: z.string().trim().min(2).max(80),
  externalUrl: z.string().url().max(2000),
  audience: CommunityPostAudienceSchema,
  classroomId: DocumentIdSchema.nullable(),
  pinned: z.boolean(),
  status: z.enum(["draft", "pending", "published", "rejected", "archived"]),
  authorId: DocumentIdSchema,
  revision: z.number().int().nonnegative(),
  publishedAt: z.string().datetime({ offset: true }).nullable()
});
export type CommunityResource = z.infer<typeof CommunityResourceSchema>;

export const CommunityCommentSchema = z.object({
  organizationId: DocumentIdSchema,
  postId: DocumentIdSchema,
  id: DocumentIdSchema,
  authorId: DocumentIdSchema,
  authorName: z.string().trim().min(2).max(120),
  body: z.string().trim().min(1).max(1000),
  status: z.enum(["visible", "hidden"]),
  createdAt: z.string().datetime({ offset: true })
});
export type CommunityComment = z.infer<typeof CommunityCommentSchema>;

export const NotificationPreferencesSchema = z.object({
  organizationId: DocumentIdSchema,
  userId: DocumentIdSchema,
  inAppEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  quietHoursStart: serviceTimeSchema.nullable(),
  quietHoursEnd: serviceTimeSchema.nullable(),
  revision: z.number().int().nonnegative()
});
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;

export const RegisterNotificationDeviceInputSchema = z.object({
  organizationId: DocumentIdSchema,
  installationId: z.string().trim().min(10).max(256),
  platform: z.enum(["web"]),
  permission: z.enum(["granted", "denied", "default"]),
  idempotencyKey: z.string().uuid()
});
export type RegisterNotificationDeviceInput = z.infer<typeof RegisterNotificationDeviceInputSchema>;
export const UnregisterNotificationDeviceInputSchema = z.object({
  organizationId: DocumentIdSchema,
  installationId: z.string().trim().min(10).max(256),
  idempotencyKey: z.string().uuid()
});
export type UnregisterNotificationDeviceInput = z.infer<typeof UnregisterNotificationDeviceInputSchema>;
export const GetNotificationContextInputSchema = z.object({ organizationId: DocumentIdSchema });
export type GetNotificationContextInput = z.infer<typeof GetNotificationContextInputSchema>;

export const NotificationChannelSchema = z.enum(["in_app", "fcm", "email"]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;
export const NotificationJobStatusSchema = z.enum(["queued", "processing", "completed", "partially_failed", "failed", "cancelled", "uncertain"]);
export type NotificationJobStatus = z.infer<typeof NotificationJobStatusSchema>;
export const NotificationAttemptStatusSchema = z.enum(["queued", "attempted", "provider_accepted", "simulated_delivered", "failed", "uncertain", "skipped"]);
export type NotificationAttemptStatus = z.infer<typeof NotificationAttemptStatusSchema>;
export const CreateNotificationDeliveryJobInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  recipientUserIds: z.array(DocumentIdSchema).min(1).max(100),
  category: z.enum(["volunteer", "community", "forms", "family", "assistance", "administration", "emergency"]),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(500),
  externalPreview: z.string().trim().min(2).max(160),
  channels: z.array(NotificationChannelSchema).min(1).max(3),
  deepLinkPath: z.string().regex(/^\/(community|volunteers|forms|family|assistance|operations|settings)(\/[a-zA-Z0-9_-]+)?$/).nullable().default(null),
  scheduledAt: z.string().datetime({ offset: true }).nullable().default(null)
}).refine((input) => new Set(input.recipientUserIds).size === input.recipientUserIds.length, { message: "Recipients must be unique." })
  .refine((input) => new Set(input.channels).size === input.channels.length, { message: "Channels must be unique." });
export type CreateNotificationDeliveryJobInput = z.infer<typeof CreateNotificationDeliveryJobInputSchema>;
export const ProcessNotificationDeliveryJobInputSchema = z.object({ organizationId: DocumentIdSchema, jobId: DocumentIdSchema, idempotencyKey: z.string().uuid() });
export type ProcessNotificationDeliveryJobInput = z.infer<typeof ProcessNotificationDeliveryJobInputSchema>;
export const CancelNotificationDeliveryJobInputSchema = z.object({ organizationId: DocumentIdSchema, jobId: DocumentIdSchema, reason: z.string().trim().min(2).max(500), idempotencyKey: z.string().uuid() });
export type CancelNotificationDeliveryJobInput = z.infer<typeof CancelNotificationDeliveryJobInputSchema>;
export const GetNotificationDeliveryReportInputSchema = z.object({ organizationId: DocumentIdSchema, limit: z.number().int().min(1).max(100).default(50) });
export type GetNotificationDeliveryReportInput = z.infer<typeof GetNotificationDeliveryReportInputSchema>;

export const UploadBrandingAssetInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  variant: z.enum(["primary", "horizontal", "vertical", "icon"]),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  fileName: z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9._-]+$/),
  dataBase64: z.string().min(16).max(4_000_000)
});
export type UploadBrandingAssetInput = z.infer<typeof UploadBrandingAssetInputSchema>;

export const GetCommunityFeedInputSchema = z.object({ organizationId: DocumentIdSchema, limit: z.number().int().min(1).max(50).optional() });
export type GetCommunityFeedInput = z.infer<typeof GetCommunityFeedInputSchema>;
export const CreateCommunityPostInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  audience: CommunityPostAudienceSchema,
  classroomId: DocumentIdSchema.nullable(),
  type: CommunityPostTypeSchema,
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(5000),
  allowComments: z.boolean().default(true),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  poll: z.object({
    options: z.array(CommunityPollOptionSchema).min(2).max(8),
    allowMultiple: z.boolean().default(false),
    resultsVisibility: z.enum(["after_vote", "always", "never"]).default("after_vote"),
    closesAt: z.string().datetime({ offset: true }).nullable().default(null)
  }).nullable().optional()
});
export type CreateCommunityPostInput = z.infer<typeof CreateCommunityPostInputSchema>;
export const ReviewCommunityPostInputSchema = z.object({
  organizationId: DocumentIdSchema,
  postId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  decision: z.enum(["approve", "reject", "archive"]),
  reason: z.string().trim().min(2).max(500),
  idempotencyKey: z.string().uuid()
});
export type ReviewCommunityPostInput = z.infer<typeof ReviewCommunityPostInputSchema>;
export const AddCommunityCommentInputSchema = z.object({ organizationId: DocumentIdSchema, postId: DocumentIdSchema, body: z.string().trim().min(1).max(1000), idempotencyKey: z.string().uuid() });
export type AddCommunityCommentInput = z.infer<typeof AddCommunityCommentInputSchema>;
export const ReactToCommunityPostInputSchema = z.object({ organizationId: DocumentIdSchema, postId: DocumentIdSchema, reaction: z.enum(["like", "celebrate", "pray"]), idempotencyKey: z.string().uuid() });
export type ReactToCommunityPostInput = z.infer<typeof ReactToCommunityPostInputSchema>;
export const RespondToCommunityPollInputSchema = z.object({
  organizationId: DocumentIdSchema,
  postId: DocumentIdSchema,
  optionIds: z.array(DocumentIdSchema).min(1).max(8),
  idempotencyKey: z.string().uuid()
});
export type RespondToCommunityPollInput = z.infer<typeof RespondToCommunityPollInputSchema>;
export const GetCommunityResourcesInputSchema = z.object({ organizationId: DocumentIdSchema, limit: z.number().int().min(1).max(50).optional() });
export type GetCommunityResourcesInput = z.infer<typeof GetCommunityResourcesInputSchema>;
export const SaveCommunityResourceInputSchema = z.object({
  organizationId: DocumentIdSchema,
  id: DocumentIdSchema.nullable().optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(2000),
  category: z.string().trim().min(2).max(80),
  externalUrl: z.string().url().max(2000),
  audience: CommunityPostAudienceSchema,
  classroomId: DocumentIdSchema.nullable(),
  pinned: z.boolean().default(false),
  publish: z.boolean().default(false),
  expectedRevision: z.number().int().nonnegative().optional(),
  idempotencyKey: z.string().uuid()
});
export type SaveCommunityResourceInput = z.infer<typeof SaveCommunityResourceInputSchema>;
export const ReviewCommunityResourceInputSchema = z.object({
  organizationId: DocumentIdSchema,
  resourceId: DocumentIdSchema,
  expectedRevision: z.number().int().nonnegative(),
  decision: z.enum(["approve", "reject", "archive"]),
  reason: z.string().trim().min(2).max(500),
  idempotencyKey: z.string().uuid()
});
export type ReviewCommunityResourceInput = z.infer<typeof ReviewCommunityResourceInputSchema>;
export const SaveNotificationPreferencesInputSchema = z.object({
  organizationId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
  preferences: NotificationPreferencesSchema.omit({ organizationId: true, userId: true, revision: true })
});
export type SaveNotificationPreferencesInput = z.infer<typeof SaveNotificationPreferencesInputSchema>;

export const UploadCommunityMediaInputSchema = z.object({
  organizationId: DocumentIdSchema,
  postId: DocumentIdSchema,
  childId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  fileName: z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9._-]+$/),
  dataBase64: z.string().min(16).max(7_000_000)
});
export type UploadCommunityMediaInput = z.infer<typeof UploadCommunityMediaInputSchema>;

export const FormFieldTypeSchema = z.enum(["short_text", "long_text", "yes_no", "date", "acknowledgment"]);
export type FormFieldType = z.infer<typeof FormFieldTypeSchema>;
export const FormAudienceSchema = z.enum(["parent", "staff"]);
export const FormStatusSchema = z.enum(["draft", "published", "archived"]);
export const FormConsentCategorySchema = z.enum(["general", "photography"]);
export type FormConsentCategory = z.infer<typeof FormConsentCategorySchema>;
export const FormFieldSchema = z.object({
  id: DocumentIdSchema,
  label: z.string().trim().min(2).max(160),
  type: FormFieldTypeSchema,
  required: z.boolean(),
  helpText: z.string().trim().max(500)
});
export type FormField = z.infer<typeof FormFieldSchema>;
export const FormVersionSchema = z.object({
  organizationId: DocumentIdSchema,
  formId: DocumentIdSchema,
  versionId: DocumentIdSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000),
  audience: FormAudienceSchema,
  subject: z.enum(["household", "child"]),
  fields: z.array(FormFieldSchema).min(1).max(40),
  status: FormStatusSchema,
  revision: z.number().int().nonnegative(),
  publishedAt: z.string().datetime({ offset: true }).nullable(),
  consentCategory: FormConsentCategorySchema.optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  renewalIntervalDays: z.number().int().min(1).max(730).nullable().optional()
});
export type FormVersion = z.infer<typeof FormVersionSchema>;
export const FormResponseSchema = z.object({
  organizationId: DocumentIdSchema,
  formId: DocumentIdSchema,
  versionId: DocumentIdSchema,
  respondentUserId: DocumentIdSchema,
  householdId: DocumentIdSchema.nullable(),
  childId: DocumentIdSchema.nullable(),
  answers: z.record(z.string().max(128), z.union([z.string().max(4000), z.boolean(), z.null()])),
  status: z.literal("submitted"),
  submittedAt: z.string().datetime({ offset: true }),
  revision: z.number().int().positive(),
  consentStatus: z.enum(["active", "revoked", "expired"]).optional(),
  consentExpiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  revokedAt: z.string().datetime({ offset: true }).nullable().optional()
});
export type FormResponse = z.infer<typeof FormResponseSchema>;
export const GetFormsContextInputSchema = z.object({ organizationId: DocumentIdSchema });
export type GetFormsContextInput = z.infer<typeof GetFormsContextInputSchema>;
export const SaveFormVersionInputSchema = z.object({
  organizationId: DocumentIdSchema,
  formId: DocumentIdSchema.nullable().optional(),
  expectedRevision: z.number().int().nonnegative().optional(),
  idempotencyKey: z.string().uuid(),
  form: z.object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000),
    audience: FormAudienceSchema,
    subject: z.enum(["household", "child"]),
    fields: z.array(FormFieldSchema).min(1).max(40),
    publish: z.boolean(),
    consentCategory: FormConsentCategorySchema.optional(),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    renewalIntervalDays: z.number().int().min(1).max(730).nullable().optional()
  })
});
export type SaveFormVersionInput = z.infer<typeof SaveFormVersionInputSchema>;
export const SubmitFormResponseInputSchema = z.object({
  organizationId: DocumentIdSchema,
  formId: DocumentIdSchema,
  versionId: DocumentIdSchema,
  householdId: DocumentIdSchema.nullable(),
  childId: DocumentIdSchema.nullable(),
  answers: z.record(z.string().max(128), z.union([z.string().max(4000), z.boolean(), z.null()])),
  idempotencyKey: z.string().uuid()
});
export type SubmitFormResponseInput = z.infer<typeof SubmitFormResponseInputSchema>;
export const RevokeFormConsentInputSchema = z.object({
  organizationId: DocumentIdSchema,
  responseId: DocumentIdSchema,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().uuid()
});
export type RevokeFormConsentInput = z.infer<typeof RevokeFormConsentInputSchema>;

export const FamilyVerificationSectionSchema = z.enum([
  "contact",
  "emergency_contacts",
  "child_information",
  "medical_and_allergies",
  "existing_consents"
]);
export type FamilyVerificationSection = z.infer<typeof FamilyVerificationSectionSchema>;

const FamilyVerificationContactChangeSchema = z.object({
  householdId: DocumentIdSchema,
  proposedChanges: z.object({
    primaryContact: SaveHouseholdInputSchema.shape.household.shape.primaryContact.optional(),
    communicationPreferences: SaveHouseholdInputSchema.shape.household.shape.communicationPreferences.optional()
  }).refine((value) => Object.keys(value).length > 0, { message: "A contact change is required." })
});

const FamilyVerificationChildChangeSchema = z.object({
  childId: DocumentIdSchema,
  proposedChanges: z.object({
    preferredName: z.string().trim().min(1).max(120).optional(),
    grade: z.string().trim().max(40).nullable().optional()
  }).refine((value) => Object.keys(value).length > 0, { message: "A child change is required." })
});

export const SaveFamilyVerificationPolicyInputSchema = z.object({
  organizationId: DocumentIdSchema,
  verificationIntervalDays: z.number().int().min(30).max(730),
  reminderLeadDays: z.number().int().min(1).max(90),
  enabled: z.boolean(),
  expectedRevision: z.number().int().nonnegative().optional(),
  idempotencyKey: z.string().uuid()
});
export type SaveFamilyVerificationPolicyInput = z.infer<typeof SaveFamilyVerificationPolicyInputSchema>;

export const GetFamilyVerificationContextInputSchema = z.object({ organizationId: DocumentIdSchema });
export type GetFamilyVerificationContextInput = z.infer<typeof GetFamilyVerificationContextInputSchema>;

export const CompleteFamilyVerificationInputSchema = z.object({
  organizationId: DocumentIdSchema,
  householdId: DocumentIdSchema,
  childIds: z.array(DocumentIdSchema).min(1).max(20),
  reviewedSections: z.array(FamilyVerificationSectionSchema).min(1).max(5),
  contactChange: FamilyVerificationContactChangeSchema.optional(),
  childChanges: z.array(FamilyVerificationChildChangeSchema).max(20).default([]),
  idempotencyKey: z.string().uuid()
}).superRefine((input, ctx) => {
  const requiredSections = ["contact", "emergency_contacts", "child_information", "medical_and_allergies", "existing_consents"] as const;
  if (requiredSections.some((section) => !input.reviewedSections.includes(section))) {
    ctx.addIssue({ code: "custom", path: ["reviewedSections"], message: "Every family verification section must be reviewed before completion." });
  }
  if (input.contactChange && input.contactChange.householdId !== input.householdId) {
    ctx.addIssue({ code: "custom", path: ["contactChange", "householdId"], message: "The contact change must target the verified household." });
  }
  for (const change of input.childChanges) {
    if (!input.childIds.includes(change.childId)) {
      ctx.addIssue({ code: "custom", path: ["childChanges"], message: "Every requested child change must be part of this verification." });
    }
  }
});
export type CompleteFamilyVerificationInput = z.infer<typeof CompleteFamilyVerificationInputSchema>;

export const GetReportingContextInputSchema = z.object({
  organizationId: DocumentIdSchema,
  fromDate: serviceDateSchema,
  toDate: serviceDateSchema
}).refine((value) => value.fromDate <= value.toDate, { message: "The report start date must be on or before its end date." });
export type GetReportingContextInput = z.infer<typeof GetReportingContextInputSchema>;

export const ExportReportInputSchema = GetReportingContextInputSchema.extend({
  format: z.enum(["csv", "pdf"]),
  idempotencyKey: z.string().uuid()
});
export type ExportReportInput = z.infer<typeof ExportReportInputSchema>;

export const GetVolunteerOperationsInputSchema = z.object({
  organizationId: DocumentIdSchema,
  fromDate: serviceDateSchema.optional(),
  toDate: serviceDateSchema.optional()
});
export type GetVolunteerOperationsInput = z.infer<typeof GetVolunteerOperationsInputSchema>;

export const isTerminalAttendanceState = (state: AttendanceState): boolean =>
  state === "checked_out" || state === "cancelled" || state === "no_show";
