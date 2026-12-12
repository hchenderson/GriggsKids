import {
  ExportReportInputSchema,
  GetReportingContextInputSchema,
  type GetReportingContextInput
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import { DateTime } from "luxon";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";
import { ageInMonthsOnServiceDate } from "../core/eligibility.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const adminRoles = new Set(["organization_owner", "ministry_admin"]);
const maxServices = 100;
const maxAttendancePerService = 500;
const maxExportRows = 250;
const maxIncidents = 300;

function isAdmin(membership: { roles: readonly string[] }): boolean {
  return membership.roles.some((role) => adminRoles.has(role));
}

function asDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function asIso(value: unknown): string | null {
  const date = asDate(value);
  return date ? date.toISOString() : null;
}

function periodBounds(input: GetReportingContextInput, timeZone: string): { start: Date; end: Date } {
  const start = DateTime.fromISO(input.fromDate, { zone: timeZone }).startOf("day");
  const end = DateTime.fromISO(input.toDate, { zone: timeZone }).endOf("day");
  if (!start.isValid || !end.isValid) throw new HttpsError("invalid-argument", "The report dates are invalid for the organization time zone.");
  if (end.diff(start, "days").days > 366) throw new HttpsError("invalid-argument", "Reports are limited to a 366-day range.");
  return { start: start.toUTC().toJSDate(), end: end.toUTC().toJSDate() };
}

function inPeriod(value: unknown, bounds: { start: Date; end: Date }): boolean {
  const date = asDate(value);
  return date !== null && date >= bounds.start && date <= bounds.end;
}

function countState(snapshots: DocumentSnapshot[], states: readonly string[]): number {
  return snapshots.filter((snapshot) => states.includes(String(snapshot.get("state") ?? ""))).length;
}

type ServiceReport = {
  id: string;
  name: string;
  date: string | null;
  status: string;
  preCheckedIn: number;
  physicallyPresent: number;
  pickupRequested: number;
  checkedOut: number;
  unresolvedCorrections: number;
  unresolvedHeadcounts: number;
};

type ClassroomReport = {
  classroomId: string;
  name: string;
  physicalAttendance: number;
  pickupRequests: number;
  checkedOut: number;
};

type FamilyReport = {
  activeChildren: number;
  newlyRegisteredHouseholds: number;
  firstTimeFamilies: number;
  returningFamilies: number;
  upcomingBirthdays: number;
  promotionReview: number;
};

type HistoricalReport = {
  serviceCount: number;
  recordedAbsences: number;
  childrenAtAbsenceThreshold: number;
  absenceThresholdServices: number;
  classroomAssignments: number;
  sourceScope: "bounded_service_history";
};

type OutreachReport = {
  followUpRequired: number;
  followUpResolved: number;
  parentNotificationsCompleted: number;
  parentNotificationsPending: number;
  sourceScope: "incident_follow_up_records";
};

export type ReportingContext = {
  period: { fromDate: string; toDate: string; timeZone: string };
  branding: { displayName: string; shortName: string; primaryColor: string; accentColor: string };
  attendance: {
    serviceCount: number;
    preCheckedIn: number;
    physicalAttendance: number;
    pickupRequests: number;
    completedReleases: number;
    unresolvedCorrections: number;
    unresolvedHeadcounts: number;
    services: ServiceReport[];
    classrooms: ClassroomReport[];
  };
  volunteers: {
    assignments: number;
    accepted: number;
    attended: number;
    noShows: number;
    fulfillmentRate: number | null;
  };
  engagement: {
    publishedForms: number;
    formResponses: number;
    approvedPosts: number;
    visibleComments: number;
    reactions: number;
    consentExpiring: number;
    familyVerificationsCompleted: number;
    familyVerificationsDue: number;
  };
  families: FamilyReport;
  historical: HistoricalReport;
  outreach: OutreachReport;
  aggregation: {
    status: "fresh" | "stale" | "not_scheduled";
    generatedAt: string | null;
    source: "scheduled_snapshot" | "on_demand";
  };
  communications: {
    deliveryAttempts: number;
    simulatedDelivered: number;
    skipped: number;
    failedOrUncertain: number;
  };
  generatedAt: string;
};

async function requireReportAccess(
  transaction: Transaction,
  organizationRef: DocumentReference,
  uid: string,
  permission: "organization.audit.read" | "organization.export.manage"
) {
  const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), permission);
  await requireFeatureEnabled(transaction, organizationRef, "reporting");
  if (!isAdmin(membership)) throw new HttpsError("permission-denied", "Only organization administrators may access reports.");
  return membership;
}

async function buildReportingContext(input: GetReportingContextInput, database?: Firestore): Promise<ReportingContext> {
  const db = database ?? getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const organization = await organizationRef.get();
  if (!organization.exists || organization.get("status") !== "active") throw new HttpsError("not-found", "The organization was not found.");
  const timeZone = String(organization.get("timeZone") ?? "UTC");
  const storedBranding = (organization.get("branding") as Record<string, unknown> | undefined) ?? {};
  const branding = {
    displayName: String(storedBranding.displayName ?? organization.get("name") ?? "Griggs Kids"),
    shortName: String(storedBranding.shortName ?? "Griggs Kids"),
    primaryColor: String(storedBranding.primaryColor ?? "#15263B"),
    accentColor: String(storedBranding.accentColor ?? "#EAB308")
  };
  const bounds = periodBounds(input, timeZone);
  const [serviceSnapshots, classroomSnapshots, assignmentSnapshots, formSnapshots, responseSnapshots, postSnapshots, notificationAttemptSnapshots, childSnapshots, householdSnapshots, verificationSnapshots, incidentSnapshots, aggregateSnapshot] = await Promise.all([
    organizationRef.collection("serviceInstances").limit(maxServices + 1).get(),
    organizationRef.collection("classrooms").limit(101).get(),
    organizationRef.collection("volunteerAssignments").limit(301).get(),
    organizationRef.collection("forms").limit(101).get(),
    organizationRef.collection("formResponses").limit(201).get(),
    organizationRef.collection("communityPosts").limit(201).get(),
    organizationRef.collection("notificationAttempts").limit(501).get(),
    organizationRef.collection("children").limit(301).get(),
    organizationRef.collection("households").limit(301).get(),
    organizationRef.collection("familyVerifications").limit(301).get(),
    organizationRef.collection("incidents").limit(maxIncidents + 1).get(),
    organizationRef.collection("reportingAggregates").doc("current").get()
  ]);
  if (serviceSnapshots.size > maxServices || classroomSnapshots.size > 100 || assignmentSnapshots.size > 300 || formSnapshots.size > 100 || responseSnapshots.size > 200 || postSnapshots.size > 200 || notificationAttemptSnapshots.size > 500 || childSnapshots.size > 300 || householdSnapshots.size > 300 || verificationSnapshots.size > 300 || incidentSnapshots.size > maxIncidents) {
    throw new HttpsError("resource-exhausted", "This report exceeds the supported bounded projection size.");
  }
  const services = serviceSnapshots.docs
    .filter((service) => inPeriod(service.get("startsAt"), bounds))
    .sort((left, right) => (asDate(left.get("startsAt"))?.getTime() ?? 0) - (asDate(right.get("startsAt"))?.getTime() ?? 0));
  const historicalServices = serviceSnapshots.docs
    .filter((service) => service.get("status") !== "cancelled" && asDate(service.get("startsAt")) !== null)
    .sort((left, right) => (asDate(left.get("startsAt"))?.getTime() ?? 0) - (asDate(right.get("startsAt"))?.getTime() ?? 0));
  const attendanceByService = await Promise.all(historicalServices.map(async (service) => {
    const [attendance, corrections, headcounts] = await Promise.all([
      service.ref.collection("attendance").limit(maxAttendancePerService + 1).get(),
      service.ref.collection("attendanceCorrectionRequests").where("status", "==", "pending").limit(101).get(),
      service.ref.collection("classroomHeadcounts").limit(101).get()
    ]);
    if (attendance.size > maxAttendancePerService || corrections.size > 100 || headcounts.size > 100) throw new HttpsError("resource-exhausted", "A service exceeds the supported report projection size.");
    return { service, attendance: attendance.docs, corrections, headcounts };
  }));
  const attendanceByServiceId = new Map(attendanceByService.map((item) => [item.service.id, item]));
  const selectedAttendanceByService = services.map((service) => attendanceByServiceId.get(service.id)).filter((item): item is NonNullable<typeof item> => Boolean(item));

  const serviceReports: ServiceReport[] = selectedAttendanceByService.map(({ service, attendance, corrections, headcounts }) => ({
    id: service.id,
    name: String(service.get("name") ?? service.id),
    date: asIso(service.get("startsAt")),
    status: String(service.get("status") ?? "unknown"),
    preCheckedIn: countState(attendance, ["pre_checked_in", "checked_in"]),
    physicallyPresent: countState(attendance, ["present", "pickup_requested"]),
    pickupRequested: countState(attendance, ["pickup_requested"]),
    checkedOut: countState(attendance, ["checked_out"]),
    unresolvedCorrections: corrections.size,
    unresolvedHeadcounts: headcounts.docs.filter((headcount) => headcount.get("status") !== "resolved").length
  }));
  const classroomMap = new Map<string, ClassroomReport>();
  for (const classroom of classroomSnapshots.docs) classroomMap.set(classroom.id, { classroomId: classroom.id, name: String(classroom.get("name") ?? classroom.id), physicalAttendance: 0, pickupRequests: 0, checkedOut: 0 });
  for (const { attendance } of selectedAttendanceByService) for (const child of attendance) {
    const classroomId = String(child.get("classroomId") ?? "unassigned");
    const current = classroomMap.get(classroomId) ?? { classroomId, name: classroomId === "unassigned" ? "Unassigned" : classroomId, physicalAttendance: 0, pickupRequests: 0, checkedOut: 0 };
    const state = String(child.get("state") ?? "");
    if (["present", "pickup_requested", "checked_out"].includes(state)) current.physicalAttendance += 1;
    if (state === "pickup_requested") current.pickupRequests += 1;
    if (state === "checked_out") current.checkedOut += 1;
    classroomMap.set(classroomId, current);
  }
  const scopedServiceIds = new Set(services.map((service) => service.id));
  const serviceDates = services.map((service) => service.get("startsAt")).filter((value): value is Timestamp => value instanceof Timestamp);
  const referenceServiceDate = serviceDates.at(-1) ?? Timestamp.fromDate(bounds.end);
  const assignments = assignmentSnapshots.docs.filter((assignment) => scopedServiceIds.has(String(assignment.get("serviceInstanceId") ?? "")));
  const accepted = assignments.filter((assignment) => ["accepted", "published"].includes(String(assignment.get("status") ?? ""))).length;
  const attended = assignments.filter((assignment) => assignment.get("attendanceStatus") === "attended").length;
  const noShows = assignments.filter((assignment) => assignment.get("attendanceStatus") === "no_show").length;
  const approvedPosts = postSnapshots.docs.filter((post) => post.get("status") === "approved" && inPeriod(post.get("publishedAt"), bounds));
  const commentsAndReactions = await Promise.all(approvedPosts.slice(0, 100).map(async (post) => {
    const [comments, reactions] = await Promise.all([
      post.ref.collection("comments").where("status", "==", "visible").limit(100).get(),
      post.ref.collection("reactions").limit(200).get()
    ]);
    return { comments: comments.size, reactions: reactions.size };
  }));
  const attempts = notificationAttemptSnapshots.docs.filter((attempt) => inPeriod(attempt.get("createdAt"), bounds));
  const simulatedDelivered = attempts.filter((attempt) => attempt.get("status") === "simulated_delivered").length;
  const skipped = attempts.filter((attempt) => attempt.get("status") === "skipped").length;
  const activeChildren = childSnapshots.docs.filter((child) => child.get("status") === "active");
  const householdServiceIds = new Map<string, Set<string>>();
  const selectedHouseholdServiceIds = new Map<string, Set<string>>();
  const householdFirstAttendance = new Map<string, number>();
  const noShowServiceIdsByChild = new Map<string, Set<string>>();
  const classroomAssignments = new Set<string>();
  for (const { service, attendance } of attendanceByService) for (const record of attendance) {
    const state = String(record.get("state") ?? "");
    if (state === "no_show" && scopedServiceIds.has(service.id)) {
      const noShows = noShowServiceIdsByChild.get(record.id) ?? new Set<string>();
      noShows.add(service.id);
      noShowServiceIdsByChild.set(record.id, noShows);
    }
    const classroomId = String(record.get("classroomId") ?? "");
    if (classroomId) classroomAssignments.add(`${record.id}:${service.id}:${classroomId}`);
    if (!["present", "pickup_requested", "checked_out"].includes(state)) continue;
    const child = childSnapshots.docs.find((candidate) => candidate.id === record.id);
    const householdIds = (child?.get("householdIds") as unknown[] | undefined)?.filter((value): value is string => typeof value === "string") ?? [];
    for (const householdId of householdIds) {
      const serviceIds = householdServiceIds.get(householdId) ?? new Set<string>();
      serviceIds.add(service.id);
      householdServiceIds.set(householdId, serviceIds);
      const first = householdFirstAttendance.get(householdId);
      const serviceTime = asDate(service.get("startsAt"))?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (first === undefined || serviceTime < first) householdFirstAttendance.set(householdId, serviceTime);
      if (scopedServiceIds.has(service.id)) {
        const selectedIds = selectedHouseholdServiceIds.get(householdId) ?? new Set<string>();
        selectedIds.add(service.id);
        selectedHouseholdServiceIds.set(householdId, selectedIds);
      }
    }
  }
  const firstTimeFamilies = [...selectedHouseholdServiceIds.keys()].filter((householdId) => {
    const first = householdFirstAttendance.get(householdId);
    return first !== undefined && first >= bounds.start.getTime() && first <= bounds.end.getTime();
  }).length;
  const returningFamilies = [...selectedHouseholdServiceIds.keys()].filter((householdId) => (householdFirstAttendance.get(householdId) ?? Number.MAX_SAFE_INTEGER) < bounds.start.getTime()).length;
  const organizationSettings = (organization.get("settings") as Record<string, unknown> | undefined) ?? {};
  const absencePolicy = (organizationSettings.reporting as Record<string, unknown> | undefined)
    ?? (organization.get("reportingPolicy") as Record<string, unknown> | undefined)
    ?? {};
  const absenceThresholdServices = Math.max(1, Math.min(12, Number(absencePolicy.absenceThresholdServices ?? 2)));
  const recordedAbsences = selectedAttendanceByService.reduce((sum, item) => sum + item.attendance.filter((record) => record.get("state") === "no_show").length, 0);
  const childrenAtAbsenceThreshold = [...noShowServiceIdsByChild.values()].filter((serviceIds) => serviceIds.size >= absenceThresholdServices).length;
  const incidentRecords = incidentSnapshots.docs.filter((incident) => inPeriod(incident.get("occurredAt") ?? incident.get("reportedAt"), bounds));
  const followUpRecords = incidentRecords.filter((incident) => incident.get("followUpRequired") !== null && incident.get("followUpRequired") !== undefined);
  const parentNotificationsCompleted = incidentRecords.filter((incident) => ["notified", "not_required", "no_authorized_recipient"].includes(String(incident.get("parentNotificationStatus") ?? ""))).length;
  const parentNotificationsPending = incidentRecords.filter((incident) => ["pending", "pending_decision"].includes(String(incident.get("parentNotificationStatus") ?? ""))).length;
  const scheduledGeneratedAt = asDate(aggregateSnapshot.get("generatedAt"));
  const scheduledFresh = scheduledGeneratedAt !== null && Date.now() - scheduledGeneratedAt.getTime() <= 24 * 60 * 60 * 1000;
  const upcomingBirthdays = activeChildren.filter((child) => {
    const birthDate = asDate(child.get("dateOfBirth"));
    if (!birthDate) return false;
    const localStart = DateTime.fromJSDate(bounds.start, { zone: timeZone });
    const localEnd = DateTime.fromJSDate(bounds.end, { zone: timeZone });
    return Array.from({ length: localEnd.year - localStart.year + 1 }, (_, offset) => localStart.year + offset)
      .some((year) => { const birthday = DateTime.fromObject({ year, month: birthDate.getUTCMonth() + 1, day: birthDate.getUTCDate() }, { zone: timeZone }); return birthday.isValid && birthday >= localStart.startOf("day") && birthday <= localEnd.endOf("day"); });
  }).length;
  const promotionReview = activeChildren.filter((child) => {
    const classroomId = String(child.get("activeClassroomId") ?? "");
    const classroom = classroomSnapshots.docs.find((candidate) => candidate.id === classroomId);
    if (!classroom || child.get("placementException") === true) return false;
    const ageMonths = ageInMonthsOnServiceDate(child.get("dateOfBirth"), referenceServiceDate, timeZone);
    const minimumAge = classroom.get("minimumAgeMonths");
    const maximumAge = classroom.get("maximumAgeMonths");
    const grades = (classroom.get("eligibleGrades") as unknown[] | undefined)?.filter((value): value is string => typeof value === "string") ?? [];
    return (typeof ageMonths === "number" && ((typeof minimumAge === "number" && ageMonths < minimumAge) || (typeof maximumAge === "number" && ageMonths > maximumAge))) || (grades.length > 0 && typeof child.get("grade") === "string" && !grades.includes(child.get("grade")));
  }).length;
  const expiringConsent = responseSnapshots.docs.filter((response) => response.get("consentStatus") === "active" && inPeriod(response.get("consentExpiresAt"), bounds)).length;
  const completedFamilyVerifications = verificationSnapshots.docs.filter((verification) => verification.get("status") === "completed" && inPeriod(verification.get("completedAt"), bounds)).length;
  const dueFamilyVerifications = verificationSnapshots.docs.filter((verification) => verification.get("status") !== "completed" && inPeriod(verification.get("dueAt"), bounds)).length;
  return {
    period: { fromDate: input.fromDate, toDate: input.toDate, timeZone },
    branding,
    attendance: {
      serviceCount: serviceReports.length,
      preCheckedIn: serviceReports.reduce((sum, service) => sum + service.preCheckedIn, 0),
      physicalAttendance: serviceReports.reduce((sum, service) => sum + service.physicallyPresent, 0) + serviceReports.reduce((sum, service) => sum + service.checkedOut, 0),
      pickupRequests: serviceReports.reduce((sum, service) => sum + service.pickupRequested, 0),
      completedReleases: serviceReports.reduce((sum, service) => sum + service.checkedOut, 0),
      unresolvedCorrections: serviceReports.reduce((sum, service) => sum + service.unresolvedCorrections, 0),
      unresolvedHeadcounts: serviceReports.reduce((sum, service) => sum + service.unresolvedHeadcounts, 0),
      services: serviceReports,
      classrooms: [...classroomMap.values()].filter((classroom) => classroom.physicalAttendance > 0).sort((left, right) => left.name.localeCompare(right.name))
    },
    volunteers: {
      assignments: assignments.length,
      accepted,
      attended,
      noShows,
      fulfillmentRate: assignments.length ? Number(((attended / assignments.length) * 100).toFixed(1)) : null
    },
    engagement: {
      publishedForms: formSnapshots.docs.filter((form) => form.get("status") === "published").length,
      formResponses: responseSnapshots.docs.filter((response) => response.get("status") === "submitted" && inPeriod(response.get("submittedAt"), bounds)).length,
      approvedPosts: approvedPosts.length,
      visibleComments: commentsAndReactions.reduce((sum, item) => sum + item.comments, 0),
      reactions: commentsAndReactions.reduce((sum, item) => sum + item.reactions, 0),
      consentExpiring: expiringConsent,
      familyVerificationsCompleted: completedFamilyVerifications,
      familyVerificationsDue: dueFamilyVerifications
    },
    families: {
      activeChildren: activeChildren.length,
      newlyRegisteredHouseholds: householdSnapshots.docs.filter((household) => selectedHouseholdServiceIds.has(household.id) && inPeriod(household.get("createdAt"), bounds)).length,
      firstTimeFamilies,
      returningFamilies,
      upcomingBirthdays,
      promotionReview
    },
    historical: {
      serviceCount: historicalServices.length,
      recordedAbsences,
      childrenAtAbsenceThreshold,
      absenceThresholdServices,
      classroomAssignments: classroomAssignments.size,
      sourceScope: "bounded_service_history"
    },
    outreach: {
      followUpRequired: followUpRecords.length,
      followUpResolved: followUpRecords.filter((incident) => incident.get("status") === "resolved").length,
      parentNotificationsCompleted,
      parentNotificationsPending,
      sourceScope: "incident_follow_up_records"
    },
    aggregation: {
      status: scheduledGeneratedAt === null ? "not_scheduled" : scheduledFresh ? "fresh" : "stale",
      generatedAt: scheduledGeneratedAt?.toISOString() ?? null,
      source: scheduledGeneratedAt === null ? "on_demand" : "scheduled_snapshot"
    },
    communications: {
      deliveryAttempts: attempts.length,
      simulatedDelivered,
      skipped,
      failedOrUncertain: attempts.filter((attempt) => ["failed", "uncertain"].includes(String(attempt.get("status") ?? ""))).length
    },
    generatedAt: new Date().toISOString()
  };
}

function csvCell(value: string | number | null): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function toCsv(context: ReportingContext): string {
  const rows: Array<Array<string | number | null>> = [
    [context.branding.displayName + " report", "Synthetic or organization-authorized aggregate data"],
    ["From", context.period.fromDate],
    ["To", context.period.toDate],
    ["Time zone", context.period.timeZone],
    [],
    ["Attendance metric", "Value"],
    ["Services", context.attendance.serviceCount],
    ["Pre-check-ins", context.attendance.preCheckedIn],
    ["Physical attendance records", context.attendance.physicalAttendance],
    ["Pickup requests", context.attendance.pickupRequests],
    ["Completed releases", context.attendance.completedReleases],
    ["Unresolved corrections", context.attendance.unresolvedCorrections],
    ["Unresolved headcounts", context.attendance.unresolvedHeadcounts],
    [],
    ["Volunteer metric", "Value"],
    ["Assignments", context.volunteers.assignments],
    ["Accepted or published", context.volunteers.accepted],
    ["Attended", context.volunteers.attended],
    ["No-shows", context.volunteers.noShows],
    ["Fulfillment rate", context.volunteers.fulfillmentRate === null ? null : `${context.volunteers.fulfillmentRate}%`],
    [],
    ["Engagement metric", "Value"],
    ["Published forms", context.engagement.publishedForms],
    ["Submitted form responses", context.engagement.formResponses],
    ["Approved community posts", context.engagement.approvedPosts],
    ["Visible comments", context.engagement.visibleComments],
    ["Reactions", context.engagement.reactions],
    ["Consent responses expiring", context.engagement.consentExpiring],
    ["Family verifications completed", context.engagement.familyVerificationsCompleted],
    ["Family verifications due", context.engagement.familyVerificationsDue],
    [],
    ["Family and child metric", "Value"],
    ["Active children", context.families.activeChildren],
    ["Newly registered households", context.families.newlyRegisteredHouseholds],
    ["First-time families", context.families.firstTimeFamilies],
    ["Returning families", context.families.returningFamilies],
    ["Upcoming birthdays", context.families.upcomingBirthdays],
    ["Children requiring promotion review", context.families.promotionReview],
    [],
    ["Historical metric", "Value"],
    ["Services in bounded history", context.historical.serviceCount],
    ["Recorded no-show absences", context.historical.recordedAbsences],
    [`Children at ${context.historical.absenceThresholdServices}-service absence threshold`, context.historical.childrenAtAbsenceThreshold],
    ["Historical classroom assignments", context.historical.classroomAssignments],
    [],
    ["Outreach and follow-up metric", "Value"],
    ["Follow-up records", context.outreach.followUpRequired],
    ["Resolved follow-up records", context.outreach.followUpResolved],
    ["Parent notifications completed", context.outreach.parentNotificationsCompleted],
    ["Parent notifications pending", context.outreach.parentNotificationsPending],
    [],
    ["Communication delivery metric", "Value"],
    ["Delivery attempts", context.communications.deliveryAttempts],
    ["Simulated delivered", context.communications.simulatedDelivered],
    ["Skipped by authorization or preference", context.communications.skipped],
    ["Failed or uncertain", context.communications.failedOrUncertain],
    [],
    ["Service", "Date", "Status", "Pre-check-ins", "Physical", "Pickup requests", "Completed releases", "Unresolved corrections", "Unresolved headcounts"]
  ];
  for (const service of context.attendance.services) rows.push([service.name, service.date, service.status, service.preCheckedIn, service.physicallyPresent, service.pickupRequested, service.checkedOut, service.unresolvedCorrections, service.unresolvedHeadcounts]);
  if (rows.length > maxExportRows) throw new HttpsError("resource-exhausted", "The report export exceeds the supported row limit.");
  return rows.map((row) => row.map((value) => csvCell(value)).join(",")).join("\n");
}

function pdfEscape(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function toPdf(context: ReportingContext): Buffer {
  const lines = [
    `${context.branding.displayName} organization report`,
    `Period: ${context.period.fromDate} through ${context.period.toDate} (${context.period.timeZone})`,
    "",
    `Services: ${context.attendance.serviceCount}`,
    `Pre-check-ins: ${context.attendance.preCheckedIn}`,
    `Physical attendance records: ${context.attendance.physicalAttendance}`,
    `Pickup requests: ${context.attendance.pickupRequests}`,
    `Completed releases: ${context.attendance.completedReleases}`,
    `Unresolved corrections: ${context.attendance.unresolvedCorrections}`,
    `Unresolved headcounts: ${context.attendance.unresolvedHeadcounts}`,
    "",
    `Volunteer assignments: ${context.volunteers.assignments}`,
    `Volunteer attended: ${context.volunteers.attended}`,
    `Volunteer no-shows: ${context.volunteers.noShows}`,
    `Volunteer fulfillment: ${context.volunteers.fulfillmentRate === null ? "—" : `${context.volunteers.fulfillmentRate}%`}`,
    "",
    `Published forms: ${context.engagement.publishedForms}`,
    `Submitted form responses: ${context.engagement.formResponses}`,
    `Approved community posts: ${context.engagement.approvedPosts}`,
    `Visible comments: ${context.engagement.visibleComments}`,
    `Reactions: ${context.engagement.reactions}`,
    `Consent responses expiring: ${context.engagement.consentExpiring}`,
    `Family verifications completed: ${context.engagement.familyVerificationsCompleted}`,
    `Family verifications due: ${context.engagement.familyVerificationsDue}`,
    "",
    `Active children: ${context.families.activeChildren}`,
    `Newly registered households: ${context.families.newlyRegisteredHouseholds}`,
    `First-time families: ${context.families.firstTimeFamilies}`,
    `Returning families: ${context.families.returningFamilies}`,
    `Upcoming birthdays: ${context.families.upcomingBirthdays}`,
    `Children requiring promotion review: ${context.families.promotionReview}`,
    "",
    `Services in bounded history: ${context.historical.serviceCount}`,
    `Recorded no-show absences: ${context.historical.recordedAbsences}`,
    `Children at absence threshold: ${context.historical.childrenAtAbsenceThreshold}`,
    `Historical classroom assignments: ${context.historical.classroomAssignments}`,
    "",
    `Follow-up records: ${context.outreach.followUpRequired}`,
    `Resolved follow-up records: ${context.outreach.followUpResolved}`,
    `Parent notifications completed: ${context.outreach.parentNotificationsCompleted}`,
    `Parent notifications pending: ${context.outreach.parentNotificationsPending}`,
    "",
    `Notification delivery attempts: ${context.communications.deliveryAttempts}`,
    `Simulated delivered: ${context.communications.simulatedDelivered}`,
    `Skipped by authorization or preference: ${context.communications.skipped}`,
    `Failed or uncertain: ${context.communications.failedOrUncertain}`,
    "",
    "Service reconciliation",
    ...context.attendance.services.map((service) => `${service.name} | ${service.date ?? "—"} | ${service.status} | physical ${service.physicallyPresent + service.checkedOut} | released ${service.checkedOut} | review ${service.unresolvedCorrections + service.unresolvedHeadcounts}`)
  ];
  const content = ["BT", "/F1 10 Tf", "40 760 Td", ...lines.flatMap((line) => [`(${pdfEscape(line.slice(0, 150))}) Tj`, "0 -14 Td"]), "ET"].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content, "utf8")} >>\nstream\n${content}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

export async function refreshReportingAggregateForOrganization(organizationId: string, now = new Date(), database?: Firestore): Promise<boolean> {
  const db = database ?? getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  const organization = await organizationRef.get();
  if (!organization.exists || organization.get("status") !== "active") return false;
  const timeZone = String(organization.get("timeZone") ?? "UTC");
  const localNow = DateTime.fromJSDate(now, { zone: timeZone });
  const bucketHour = Math.floor(localNow.hour / 6) * 6;
  const bucket = localNow.startOf("day").set({ hour: bucketHour });
  const operationId = `reporting-${bucket.toFormat("yyyy-LL-dd-HH")}`;
  const context = await buildReportingContext({
    organizationId,
    fromDate: localNow.minus({ days: 365 }).toISODate()!,
    toDate: localNow.toISODate()!
  }, db);
  const operationRef = organizationRef.collection("reportingAggregationOperations").doc(operationId);
  const aggregateRef = organizationRef.collection("reportingAggregates").doc("current");
  return db.runTransaction(async (transaction) => {
    const operation = await transaction.get(operationRef);
    if (operation.exists) return false;
    const nowValue = FieldValue.serverTimestamp();
    transaction.create(operationRef, { organizationId, operationId, status: "committed", createdAt: nowValue, generatedAt: context.generatedAt, source: "scheduled-maintenance" });
    transaction.set(aggregateRef, {
      organizationId,
      period: context.period,
      attendance: context.attendance,
      volunteers: context.volunteers,
      engagement: context.engagement,
      families: context.families,
      historical: context.historical,
      outreach: context.outreach,
      communications: context.communications,
      generatedAt: context.generatedAt,
      updatedAt: nowValue,
      source: "scheduled-maintenance",
      operationId
    }, { merge: true });
    return true;
  });
}

export const getReportingContext = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetReportingContextInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Report details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  await db.runTransaction(async (transaction) => requireReportAccess(transaction, organizationRef, request.auth!.uid, "organization.audit.read"));
  return buildReportingContext(input);
});

export const exportReport = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ExportReportInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Report export details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("reportOperations").doc(input.idempotencyKey);
  const command = "export_report";
  const hash = requestHash(uid, command, input);
  const existing = await db.runTransaction(async (transaction) => {
    await requireReportAccess(transaction, organizationRef, uid, "organization.export.manage");
    return transaction.get(operationRef);
  });
  if (existing.exists) {
    assertIdempotentReplay(existing, { actorId: uid, command, requestHash: hash });
    return existing.get("result") as Record<string, unknown>;
  }
  const context = await buildReportingContext(input);
  const pdf = input.format === "pdf" ? toPdf(context) : null;
  const result = input.format === "pdf"
    ? { fileName: `griggs-kids-report-${input.fromDate}-${input.toDate}.pdf`, contentType: "application/pdf", content: pdf!.toString("base64"), alreadyExported: false }
    : { fileName: `griggs-kids-report-${input.fromDate}-${input.toDate}.csv`, contentType: "text/csv;charset=utf-8", content: toCsv(context), alreadyExported: false };
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(operationRef);
    if (current.exists) { assertIdempotentReplay(current, { actorId: uid, command, requestHash: hash }); return; }
    const now = FieldValue.serverTimestamp();
    transaction.create(operationRef, { organizationId: input.organizationId, command, actorId: uid, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`report-export-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "reporting", action: "report_exported", actorId: uid, targetType: "report", targetId: result.fileName, fromDate: input.fromDate, toDate: input.toDate, format: input.format, createdAt: now });
  });
  return result;
});
