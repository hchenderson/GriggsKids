import { FieldValue, getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { processDueNotificationJobs } from "../callable/notification-jobs.js";
import { refreshReportingAggregateForOrganization } from "../callable/reporting.js";

async function processVolunteerReminders(): Promise<number> {
  const db = getFirestore();
  const now = Date.now();
  let created = 0;
  const assignments = await db.collectionGroup("volunteerAssignments").where("status", "==", "published").limit(200).get();
  for (const assignment of assignments.docs) {
    const organizationRef = assignment.ref.parent.parent;
    if (!organizationRef) continue;
    const startsAt = assignment.get("serviceStartsAt");
    if (!(startsAt instanceof Timestamp)) continue;
    const hoursUntil = (startsAt.toMillis() - now) / 3_600_000;
    if (hoursUntil < 0 || hoursUntil > 72) continue;
    const recipientId = String(assignment.get("volunteerId") ?? "");
    if (!recipientId) continue;
    const type = hoursUntil <= 48 ? "upcoming_assignment" : "assignment_confirmation";
    const notificationRef = organizationRef.collection("volunteerNotifications").doc(`${type}-${assignment.id}-${recipientId}`);
    await notificationRef.set({
      organizationId: organizationRef.id,
      recipientId,
      type,
      assignmentId: assignment.id,
      title: type === "upcoming_assignment" ? "Upcoming volunteer assignment" : "Assignment confirmation needed",
      body: type === "upcoming_assignment" ? "Your volunteer assignment is within 48 hours." : "Please review and confirm your upcoming volunteer assignment.",
      status: "unread",
      delivery: "in_app",
      dedupeKey: `${type}:${assignment.id}:${recipientId}`,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    created += 1;
  }

  const substituteRequests = await db.collectionGroup("volunteerSubstituteRequests").where("status", "==", "open").limit(100).get();
  for (const substitute of substituteRequests.docs) {
    const organizationRef = substitute.ref.parent.parent;
    if (!organizationRef) continue;
    const members = await organizationRef.collection("members").where("status", "==", "active").limit(100).get();
    for (const member of members.docs) {
      const roles = (member.get("roles") as unknown[] | undefined) ?? [];
      if (!roles.some((role) => role === "organization_owner" || role === "ministry_admin")) continue;
      const recipientId = member.id;
      await organizationRef.collection("volunteerNotifications").doc(`substitute-${substitute.id}-${recipientId}`).set({
        organizationId: organizationRef.id,
        recipientId,
        type: "substitute_request",
        substituteRequestId: substitute.id,
        title: "Volunteer substitute request needs coordination",
        body: "An open substitute request is waiting for an eligible volunteer.",
        status: "unread",
        delivery: "in_app",
        dedupeKey: `substitute:${substitute.id}:${recipientId}`,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      created += 1;
    }
  }

  const profiles = await db.collectionGroup("volunteers").limit(200).get();
  for (const profile of profiles.docs) {
    const expiresAt = profile.get("clearanceExpiresAt");
    if (!(expiresAt instanceof Timestamp)) continue;
    const daysUntil = (expiresAt.toMillis() - now) / 86_400_000;
    if (daysUntil < 0 || daysUntil > 30) continue;
    const organizationRef = profile.ref.parent.parent;
    if (!organizationRef) continue;
    await organizationRef.collection("volunteerNotifications").doc(`clearance-${profile.id}-${expiresAt.toMillis()}`).set({
      organizationId: organizationRef.id,
      recipientId: profile.id,
      type: "clearance_expiring",
      title: "Volunteer clearance expires soon",
      body: "Review your clearance status before accepting new assignments.",
      status: "unread",
      delivery: "in_app",
      dedupeKey: `clearance:${profile.id}:${expiresAt.toMillis()}`,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    created += 1;
  }
  return created;
}

async function processFormConsentReminders(): Promise<number> {
  const db = getFirestore();
  const now = Date.now();
  const reminderHorizon = now + 30 * 86_400_000;
  let created = 0;
  const responses = await db.collectionGroup("formResponses").where("consentStatus", "==", "active").limit(200).get();
  for (const response of responses.docs) {
    const expiresAt = response.get("consentExpiresAt");
    const recipientId = String(response.get("respondentUserId") ?? "");
    const organizationRef = response.ref.parent.parent;
    if (!(expiresAt instanceof Timestamp) || !recipientId || !organizationRef || expiresAt.toMillis() > reminderHorizon) continue;
    if (expiresAt.toMillis() <= now) await response.ref.update({ consentStatus: "expired", expiredAt: FieldValue.serverTimestamp() });
    await organizationRef.collection("familyNotifications").doc(`form-consent-renewal-${response.id}`).set({
      organizationId: organizationRef.id,
      recipientId,
      type: "form_consent_renewal",
      responseId: response.id,
      title: "Consent renewal needed",
      body: expiresAt.toMillis() <= now ? "A consent response has expired and requires review." : "A consent response will need renewal soon.",
      status: "unread",
      delivery: "in_app",
      dedupeKey: `form-consent-renewal:${response.id}`,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    created += 1;
  }
  return created;
}

async function processFamilyVerificationReminders(): Promise<number> {
  const db = getFirestore();
  const now = Date.now();
  const reminderHorizon = now + 30 * 86_400_000;
  let created = 0;
  const verifications = await db.collectionGroup("familyVerifications").where("status", "==", "completed").limit(200).get();
  for (const verification of verifications.docs) {
    const due = verification.get("dueAt");
    const recipientId = String(verification.get("reviewerUserId") ?? "");
    const organizationRef = verification.ref.parent.parent;
    if (!(due instanceof Timestamp) || !recipientId || !organizationRef || due.toMillis() > reminderHorizon) continue;
    await organizationRef.collection("familyNotifications").doc(`family-verification-${verification.id}`).set({
      organizationId: organizationRef.id,
      recipientId,
      type: "family_verification_due",
      verificationId: verification.id,
      title: "Family information verification due",
      body: due.toMillis() <= now ? "Review your family information and submit the annual verification." : "Annual family information verification is due soon.",
      status: "unread",
      delivery: "in_app",
      dedupeKey: `family-verification:${verification.id}`,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    created += 1;
  }
  return created;
}

async function processReportingAggregates(): Promise<number> {
  const db = getFirestore();
  const organizations = await db.collection("organizations").where("status", "==", "active").limit(100).get();
  let refreshed = 0;
  for (const organization of organizations.docs) {
    const aggregate = await organization.ref.collection("reportingAggregates").doc("current").get();
    const generatedAt = aggregate.get("generatedAt");
    if (generatedAt instanceof Timestamp && Date.now() - generatedAt.toMillis() < 6 * 60 * 60 * 1000) continue;
    if (await refreshReportingAggregateForOrganization(organization.id)) refreshed += 1;
  }
  return refreshed;
}

async function activateDueServices() {
  const db = getFirestore();
  const now = Timestamp.now();
  const candidates = await db
    .collectionGroup("serviceInstances")
    .where("status", "==", "scheduled")
    .limit(200)
    .get();
  let activated = 0;
  for (const candidate of candidates.docs) {
    const opensAt = candidate.get("checkInOpensAt");
    if (!(opensAt instanceof Timestamp) || opensAt.toMillis() > now.toMillis()) continue;
    const activatedNow = await db.runTransaction(async (transaction) => {
      const current = await transaction.get(candidate.ref);
      if (!current.exists || current.get("status") !== "scheduled") return false;
      const currentOpen = current.get("checkInOpensAt");
      if (!(currentOpen instanceof Timestamp) || currentOpen.toMillis() > Date.now()) return false;
      const lateActivation = current.get("pickupClosesAt") instanceof Timestamp && (current.get("pickupClosesAt") as Timestamp).toMillis() < Date.now();
      transaction.update(candidate.ref, { status: "open", activatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), activationSource: "scheduled-maintenance", activationWasLate: lateActivation });
      const organizationRef = candidate.ref.parent.parent;
      if (organizationRef) {
        transaction.create(organizationRef.collection("auditLogs").doc(`service-activate-${candidate.id}`), {
          organizationId: current.get("organizationId"), category: "scheduling", action: "service_activated_by_schedule", actorId: "scheduled-maintenance", targetType: "serviceInstance", targetId: candidate.id, createdAt: FieldValue.serverTimestamp()
        });
      }
      return true;
    });
    if (activatedNow) activated += 1;
  }
  return activated;
}

export async function publishDueCommunityPosts(now = Timestamp.now(), database?: Firestore): Promise<number> {
  const db = database ?? getFirestore();
  const candidates = await db.collectionGroup("communityPosts").where("status", "==", "scheduled").limit(200).get();
  let published = 0;
  for (const candidate of candidates.docs) {
    const scheduledAt = candidate.get("scheduledAt");
    if (!(scheduledAt instanceof Timestamp) || scheduledAt.toMillis() > now.toMillis()) continue;
    const publishedNow = await db.runTransaction(async (transaction) => {
      const current = await transaction.get(candidate.ref);
      if (!current.exists || current.get("status") !== "scheduled") return false;
      const currentScheduledAt = current.get("scheduledAt");
      if (!(currentScheduledAt instanceof Timestamp) || currentScheduledAt.toMillis() > now.toMillis()) return false;
      const organizationRef = candidate.ref.parent.parent;
      if (!organizationRef) return false;
      transaction.update(candidate.ref, { status: "approved", publishedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), publicationSource: "scheduled-maintenance" });
      transaction.create(organizationRef.collection("auditLogs").doc(`community-scheduled-${candidate.id}`), {
        organizationId: current.get("organizationId"), category: "community", action: "scheduled_post_published", actorId: "scheduled-maintenance", targetType: "community_post", targetId: candidate.id, scheduledAt: currentScheduledAt, createdAt: FieldValue.serverTimestamp()
      });
      return true;
    });
    if (publishedNow) published += 1;
  }
  return published;
}

export const expirePickupCredentials = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Etc/UTC",
    retryCount: 3,
    maxInstances: 1
  },
  async () => {
    const db = getFirestore();
    const activated = await activateDueServices();
    const communityPublished = await publishDueCommunityPosts();
    const volunteerReminders = await processVolunteerReminders();
    const formConsentReminders = await processFormConsentReminders();
    const familyVerificationReminders = await processFamilyVerificationReminders();
    const notificationJobs = await processDueNotificationJobs();
    const reportingAggregates = await processReportingAggregates();
    const expired = await db
      .collectionGroup("pickupCredentials")
      .where("expiresAt", "<=", Timestamp.now())
      .where("revokedAt", "==", null)
      .limit(400)
      .get();

    if (expired.empty) {
      if (activated > 0 || communityPublished > 0 || volunteerReminders > 0 || formConsentReminders > 0 || familyVerificationReminders > 0 || notificationJobs > 0 || reportingAggregates > 0) logger.info("Scheduled services, community posts, renewal reminders, notification jobs, and reporting aggregates processed", { activated, communityPublished, volunteerReminders, formConsentReminders, familyVerificationReminders, notificationJobs, reportingAggregates });
      return;
    }

    const batch = db.batch();
    for (const credential of expired.docs) {
      batch.update(credential.ref, {
        revokedAt: FieldValue.serverTimestamp(),
        revocationReason: "expired"
      });
    }
    await batch.commit();
    logger.info("Scheduled services, community posts, renewal reminders, notification jobs, reporting aggregates, and expired pickup credentials processed", { activated, communityPublished, volunteerReminders, formConsentReminders, familyVerificationReminders, notificationJobs, reportingAggregates, revokedCredentials: expired.size });
  }
);
