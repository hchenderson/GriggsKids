import { randomUUID } from "node:crypto";

import { deleteApp as deleteAdminApp, getApps as getAdminApps, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getStorage as getAdminStorage } from "firebase-admin/storage";
import { FieldValue, Timestamp, getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { publishDueCommunityPosts } from "../../functions/src/scheduled/maintenance.js";
import { refreshReportingAggregateForOrganization } from "../../functions/src/callable/reporting.js";

const projectId = "demo-griggs-kids-integration-test";
const adminAppName = "griggs-kids-callable-integration-admin";
const clientApps: FirebaseApp[] = [];
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const functionsEmulatorHost = process.env.FUNCTIONS_EMULATOR_HOST ?? "127.0.0.1:5001";

type VerifiedClient = {
  app: FirebaseApp;
  uid: string;
  call: <TResult>(name: string, data: unknown) => Promise<TResult>;
};

function membership(input: {
  organizationId: string;
  userId: string;
  roles: string[];
  assignedClassroomIds?: string[];
}) {
  return {
    organizationId: input.organizationId,
    userId: input.userId,
    roles: input.roles,
    additionalPermissions: [],
    assignedClassroomIds: input.assignedClassroomIds ?? [],
    permissionVersion: 1,
    status: "active"
  };
}

function attendanceRecord(input: {
  organizationId: string;
  serviceInstanceId: string;
  childId: string;
  classroomId: string;
  state?: "present" | "pickup_requested";
}) {
  return {
    organizationId: input.organizationId,
    serviceInstanceId: input.serviceInstanceId,
    childId: input.childId,
    state: input.state ?? "present",
    classroomId: input.classroomId,
    revision: 1,
    preCheckedInAt: null,
    checkedInAt: null,
    presentAt: FieldValue.serverTimestamp(),
    pickupRequestedAt: input.state === "pickup_requested" ? FieldValue.serverTimestamp() : null,
    checkedOutAt: null,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: "integration-seed"
  };
}

async function clearEmulators(): Promise<void> {
  const responses = await Promise.all([
    fetch(
      `http://${firestoreEmulatorHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: "DELETE" }
    ),
    fetch(`http://${authEmulatorHost}/emulator/v1/projects/${projectId}/accounts`, {
      method: "DELETE"
    })
  ]);
  for (const response of responses) {
    if (!response.ok) {
      throw new Error(`Unable to clear an emulator: HTTP ${response.status}`);
    }
  }
}

async function createVerifiedClient(label: string, requestedEmail?: string): Promise<VerifiedClient> {
  const email = requestedEmail ?? `${label}-${randomUUID()}@example.invalid`;
  const password = "Synthetic-only-passphrase-2026!";
  const app = initializeApp(
    {
      apiKey: "synthetic-emulator-api-key",
      authDomain: "127.0.0.1",
      projectId
    },
    `${label}-${randomUUID()}`
  );
  clientApps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${authEmulatorHost}`, { disableWarnings: true });
  const created = await createUserWithEmailAndPassword(auth, email, password);
  await getAdminAuth(getAdminApps().find((candidate) => candidate.name === adminAppName)!).updateUser(
    created.user.uid,
    { emailVerified: true }
  );
  await signOut(auth);
  const signedIn = await signInWithEmailAndPassword(auth, email, password);
  await signedIn.user.getIdToken(true);

  const functions = getFunctions(app, "us-central1");
  const [functionsHost, functionsPort] = functionsEmulatorHost.split(":");
  connectFunctionsEmulator(functions, functionsHost ?? "127.0.0.1", Number(functionsPort ?? 5001));

  return {
    app,
    uid: signedIn.user.uid,
    call: async <TResult>(name: string, data: unknown) =>
      (await httpsCallable<unknown, TResult>(functions, name)(data)).data
  };
}

describe("callable safeguarding workflows", () => {
  const adminApp = initializeAdminApp({ projectId }, adminAppName);
  const db = getAdminFirestore(adminApp);

  beforeAll(async () => {
    await clearEmulators();
  });

  afterEach(async () => {
    await Promise.all(clientApps.splice(0).map((app) => deleteApp(app)));
    await clearEmulators();
  });

  afterAll(async () => {
    await deleteAdminApp(adminApp);
  });

  async function pickupFixture() {
    const organizationId = `org-release-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const childId = "child-1";
    const classroomId = "room-1";
    const parent = await createVerifiedClient("guardian");
    const teacher = await createVerifiedClient("teacher");
    const orgRef = db.collection("organizations").doc(organizationId);
    const serviceRef = orgRef.collection("serviceInstances").doc(serviceInstanceId);
    const childRef = orgRef.collection("children").doc(childId);
    const accessRef = childRef.collection("access").doc(parent.uid);
    const attendanceRef = serviceRef.collection("attendance").doc(childId);
    await Promise.all([
      orgRef.set({ status: "active" }),
      orgRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] })),
      orgRef.collection("members").doc(teacher.uid).set(membership({ organizationId, userId: teacher.uid, roles: ["teacher", "parent"], assignedClassroomIds: [classroomId] })),
      serviceRef.set({ name: "Synthetic service", status: "open" }),
      childRef.set({ status: "active", preferredName: "Synthetic Child" }),
      accessRef.set({ organizationId, userId: parent.uid, childId, status: "active", pickupAllowed: true, permissionVersion: 1, effectiveAt: null, expiresAt: null }),
      attendanceRef.set(attendanceRecord({ organizationId, serviceInstanceId, childId, classroomId }))
    ]);
    const scope = { organizationId, serviceInstanceId, childId };
    const issueInput = { organizationId, serviceInstanceId, childIds: [childId], idempotencyKey: randomUUID() };
    const issue = () => parent.call<{ credential: string }>("issuePickupCredential", issueInput);
    const verify = (credential: string, idempotencyKey: string = randomUUID()) => teacher.call<{ verificationId: string }>("verifyPickupCredential", { ...scope, credential, idempotencyKey });
    const checkoutInput = (verificationId: string) => ({
      ...scope, action: "complete_checkout", idempotencyKey: randomUUID(), pickupVerificationId: verificationId,
      pickupRelease: { verificationMethod: "digital_credential", receivingAdultName: "Synthetic Guardian" }
    });
    return { ...scope, classroomId, parent, teacher, orgRef, serviceRef, childRef, accessRef, attendanceRef, issueInput, issue, verify, checkoutInput };
  }

  it("security review: filters multi-household and expired family access", async () => {
    const f = await pickupFixture();
    await f.childRef.update({ householdIds: ["home-a", "home-b"] });
    await f.accessRef.update({ recordViewAllowed: true, sensitiveInfoAllowed: true, emergencyContactAllowed: false });
    await f.childRef.collection("private").doc("medical").set({
      organizationId: f.organizationId,
      allergies: ["synthetic allergy"],
      medicalInformation: "synthetic medical",
      emergencyResponseInformation: "synthetic response",
      emergencyContacts: [{ name: "Synthetic emergency", relationship: "contact", phone: "555-0100" }],
      internalMarker: "must not return"
    });
    await f.childRef.collection("private").doc("accommodations").set({
      organizationId: f.organizationId,
      accommodationNeeds: "synthetic accommodation",
      communicationNeeds: "synthetic communication",
      internalMarker: "must not return"
    });
    for (const id of ["home-a", "home-b"]) await f.orgRef.collection("households").doc(id).set({ status: "active", displayName: id, primaryContact: { phone: "555-0100" } });
    await f.orgRef.collection("households").doc("home-a").collection("access").doc(f.parent.uid).set({ status: "active", recordViewAllowed: true });
    const context = await f.parent.call<{
      households: Array<{ id: string }>;
      children: Array<{ householdIds?: string[]; activeClassroomId?: string | null; privateRecords: Record<string, unknown> }>;
    }>("getFamilyContext", { organizationId: f.organizationId });
    expect(context.households.map((household) => household.id)).toEqual(["home-a"]);
    expect(context.children[0]).not.toHaveProperty("householdIds");
    expect(context.children[0]).not.toHaveProperty("activeClassroomId");
    expect(context.children[0]?.privateRecords).toEqual({
      medical: {
        allergies: ["synthetic allergy"],
        medicalInformation: "synthetic medical",
        emergencyResponseInformation: "synthetic response"
      },
      accommodations: {
        accommodationNeeds: "synthetic accommodation",
        communicationNeeds: "synthetic communication"
      }
    });
    await f.accessRef.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    await expect(f.parent.call("getFamilyContext", { organizationId: f.organizationId })).resolves.toMatchObject({ children: [], households: [] });
  });

  it("security review: roster projection is organization, classroom, and service scoped", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("classrooms").doc(f.classroomId).set({ status: "active" });
    await expect(f.teacher.call("getClassroomRoster", {
      organizationId: f.organizationId,
      serviceInstanceId: f.serviceInstanceId,
      classroomId: f.classroomId
    })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.serviceRef.update({ configurationSnapshot: { classroomIds: [f.classroomId] } });
    const projection = await f.teacher.call<{ rows: Array<Record<string, unknown>> }>("getClassroomRoster", {
      organizationId: f.organizationId,
      serviceInstanceId: f.serviceInstanceId,
      classroomId: f.classroomId
    });
    expect(projection.rows).toEqual([{
      childId: f.childId,
      preferredName: "Synthetic Child",
      classroomId: f.classroomId,
      state: "present",
      revision: 1
    }]);
    expect(Object.keys(projection.rows[0] ?? {}).sort()).toEqual(["childId", "classroomId", "preferredName", "revision", "state"]);
    await expect(f.teacher.call<{ classrooms: Array<Record<string, unknown>> }>("getAuthorizedClassrooms", { organizationId: f.organizationId })).resolves.toMatchObject({ classrooms: [{ id: f.classroomId, name: expect.any(String) }] });
    await expect(f.parent.call("getClassroomRoster", {
      organizationId: f.organizationId,
      serviceInstanceId: f.serviceInstanceId,
      classroomId: f.classroomId
    })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.orgRef.collection("classrooms").doc("room-2").set({ status: "active" });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ assignedClassroomIds: [f.classroomId, "room-2"] });
    await expect(f.teacher.call("getClassroomRoster", {
      organizationId: f.organizationId,
      serviceInstanceId: f.serviceInstanceId,
      classroomId: "room-2"
    })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ status: "revoked" });
    await expect(f.teacher.call("getClassroomRoster", {
      organizationId: f.organizationId,
      serviceInstanceId: f.serviceInstanceId,
      classroomId: f.classroomId
    })).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("security review: caregiver scope is checked at issuance and final release", async () => {
    const f = await pickupFixture();
    const authorization = f.orgRef.collection("temporaryCaregiverAuthorizations").doc("temporary-1");
    await authorization.set({ status: "active", caregiverUserId: f.parent.uid, childIds: [f.childId], serviceInstanceIds: ["another-service"], effectiveAt: Timestamp.fromMillis(Date.now() - 1000), expiresAt: Timestamp.fromMillis(Date.now() + 600000) });
    await f.accessRef.update({ relationship: "temporary_caregiver", caregiverAuthorizationId: authorization.id });
    await expect(f.parent.call("getPickupContext", { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId })).resolves.toMatchObject({ children: [] });
    expect(await f.issue().then(() => "unexpected-success", (error: { code: string }) => error.code)).toBe("functions/permission-denied");
    await authorization.update({ serviceInstanceIds: [f.serviceInstanceId] });
    const issued = await f.issue();
    const verified = await f.verify(issued.credential);
    await authorization.update({ status: "revoked" });
    await expect(f.teacher.call("transitionAttendance", f.checkoutInput(verified.verificationId))).rejects.toMatchObject({ code: "functions/permission-denied" });
    expect((await f.attendanceRef.get()).get("state")).toBe("present");
  });

  it("security review: manual exception cannot release without a current guardian", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"] });
    await expect(f.teacher.call("transitionAttendance", {
      organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, childId: f.childId,
      action: "complete_checkout", idempotencyKey: randomUUID(), reason: "Synthetic manual exception attempt",
      pickupRelease: { verificationMethod: "manual_exception", receivingAdultName: "Unverified Adult" }
    })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect((await f.serviceRef.collection("pickupReleases").get()).empty).toBe(true);
  });

  it("security review: closed services reject new physical attendance", async () => {
    const f = await pickupFixture();
    await f.serviceRef.update({ status: "closed" });
    await f.attendanceRef.update({ state: "checked_in" });
    await f.orgRef.collection("classrooms").doc(f.classroomId).set({ status: "active" });
    await expect(f.teacher.call("transitionAttendance", { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, childId: f.childId, action: "confirm_handoff", idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/failed-precondition" });
  });

  it("security review: authorized release remains available after pickup window ends", async () => {
    const f = await pickupFixture();
    await f.serviceRef.update({ pickupClosesAt: Timestamp.fromMillis(Date.now() - 1000) });
    const issued = await f.issue();
    const verified = await f.verify(issued.credential);
    await expect(f.teacher.call("transitionAttendance", f.checkoutInput(verified.verificationId))).resolves.toMatchObject({ state: "checked_out" });
  });

  it("security review: family approval rejects a stale target and revoked requester", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"] });
    await f.childRef.update({ revision: 1 });
    await f.accessRef.update({ updateInfoAllowed: true });
    const requestId = randomUUID();
    await f.parent.call("submitFamilyChangeRequest", { organizationId: f.organizationId, childId: f.childId, kind: "child_profile", proposedChanges: { preferredName: "Old proposal" }, reason: "Synthetic change request", idempotencyKey: requestId });
    await f.childRef.update({ preferredName: "New authoritative value", revision: 2 });
    const review = { organizationId: f.organizationId, requestId, decision: "approve", reason: "Synthetic independent review", idempotencyKey: randomUUID() };
    await expect(f.teacher.call("reviewFamilyChangeRequest", review)).rejects.toMatchObject({ code: "functions/aborted" });
    await f.childRef.update({ revision: 1 });
    await f.accessRef.update({ status: "revoked" });
    await expect(f.teacher.call("reviewFamilyChangeRequest", review)).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("security review: contact requests require authority over the target household", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("households").doc("unrelated").set({ status: "active", revision: 1 });
    await expect(f.parent.call("submitFamilyChangeRequest", { organizationId: f.organizationId, householdId: "unrelated", kind: "contact", proposedChanges: { primaryContact: { name: "Other", email: "other@example.invalid", phone: "" } }, reason: "Synthetic unrelated household attempt", idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("security review: caregiver creation and revocation work atomically for siblings", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"] });
    await f.orgRef.collection("children").doc("sibling").set({ status: "active" });
    const result = await f.teacher.call<{ authorizationId: string }>("createTemporaryCaregiver", { organizationId: f.organizationId, caregiverUserId: f.parent.uid, childIds: [f.childId, "sibling"], relationship: "Synthetic caregiver", effectiveAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 600000).toISOString(), serviceInstanceIds: [], pickupAllowed: true, checkInAllowed: false, emergencyContactAllowed: false, idempotencyKey: randomUUID() });
    await f.orgRef.update({ featureFlagsConfigured: true, features: { families: false } });
    await f.teacher.call("revokeTemporaryCaregiver", { organizationId: f.organizationId, authorizationId: result.authorizationId, reason: "Synthetic revocation", idempotencyKey: randomUUID() });
    for (const childId of [f.childId, "sibling"]) expect((await f.orgRef.collection("children").doc(childId).collection("access").doc(f.parent.uid).get()).get("status")).toBe("revoked");
  });

  it("security review: changed invitation issuer cannot delegate old authority", async () => {
    const f = await pickupFixture();
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["organization_owner"] });
    const invitee = await createVerifiedClient("security-invitee");
    const authUser = await getAdminAuth(adminApp).getUser(invitee.uid);
    const invitation = await f.teacher.call<{ invitationToken: string }>("createStaffInvitation", { organizationId: f.organizationId, intendedEmail: authUser.email, displayName: "Synthetic invitee", roles: ["organization_owner"], additionalPermissions: [], assignedClassroomIds: [], expiresAt: new Date(Date.now() + 600000).toISOString(), idempotencyKey: randomUUID() });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"], permissionVersion: 2 });
    await expect(invitee.call("acceptStaffInvitation", { invitationToken: invitation.invitationToken })).rejects.toMatchObject({ code: "functions/permission-denied" });
    expect((await f.orgRef.collection("members").doc(invitee.uid).get()).exists).toBe(false);
  });

  it("security review: unresolved headcounts survive recounts and require current independent review", async () => {
    const f = await pickupFixture();
    const reviewer = await createVerifiedClient("security-headcount-reviewer");
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["organization_owner"] });
    await f.orgRef.collection("members").doc(reviewer.uid).set(membership({ organizationId: f.organizationId, userId: reviewer.uid, roles: ["ministry_admin"] }));
    const scope = { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, classroomId: f.classroomId };
    await f.teacher.call("recordClassroomHeadcount", { ...scope, expectedRevision: 0, observedChildIds: [], unexpectedChildIds: [], note: "Synthetic missing child observation", idempotencyKey: randomUUID() });
    await expect(f.teacher.call("recordClassroomHeadcount", { ...scope, expectedRevision: 1, observedChildIds: [f.childId], unexpectedChildIds: [], note: "Synthetic recount requires independent review", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "submitted" });
    const review = { ...scope, expectedRevision: 2, resolution: "resolved", note: "Synthetic administrator review", idempotencyKey: randomUUID() };
    await expect(f.teacher.call("reconcileClassroomHeadcount", review)).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.attendanceRef.update({ revision: 2 });
    await expect(reviewer.call("reconcileClassroomHeadcount", review)).rejects.toMatchObject({ code: "functions/aborted" });
  });

  it("security review: timestamp birth dates support age-eligible physical arrival", async () => {
    const f = await pickupFixture();
    await f.childRef.update({ dateOfBirth: Timestamp.fromDate(new Date("2020-01-02")) });
    await f.serviceRef.update({ startsAt: Timestamp.fromDate(new Date("2026-12-07T15:00:00Z")) });
    await f.orgRef.collection("classrooms").doc(f.classroomId).set({ status: "active", minimumAgeMonths: 72, maximumAgeMonths: 95 });
    await f.attendanceRef.update({ state: "checked_in" });
    await expect(f.teacher.call("transitionAttendance", { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, childId: f.childId, action: "confirm_handoff", idempotencyKey: randomUUID() })).resolves.toMatchObject({ state: "present" });
  });

  it.each([
    "pass replacement", "grant revocation", "membership revocation", "future grant", "expired grant",
    "grant version", "membership version", "credential expiry", "verification expiry", "inactive child", "closed service"
  ])("denies final release after post-scan %s without consuming verification", async (change) => {
    const f = await pickupFixture();
    const issued = await f.issue();
    const credentialId = issued.credential.split(".")[0]!;
    const verification = await f.verify(issued.credential);
    const verificationRef = f.serviceRef.collection("pickupVerifications").doc(verification.verificationId);
    if (change === "pass replacement") await f.parent.call("replacePickupCredential", {
      organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId,
      credentialId, idempotencyKey: randomUUID(), reason: "Synthetic lost pass"
    });
    if (change === "grant revocation") await f.accessRef.update({ status: "revoked" });
    if (change === "membership revocation") await f.orgRef.collection("members").doc(f.parent.uid).update({ status: "revoked" });
    if (change === "future grant") await f.accessRef.update({ effectiveAt: Timestamp.fromMillis(Date.now() + 3600_000) });
    if (change === "expired grant") await f.accessRef.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    if (change === "grant version") await f.accessRef.update({ permissionVersion: 2 });
    if (change === "membership version") await f.orgRef.collection("members").doc(f.parent.uid).update({ permissionVersion: 2 });
    if (change === "credential expiry") await f.serviceRef.collection("pickupCredentials").doc(credentialId).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    if (change === "verification expiry") await verificationRef.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    if (change === "inactive child") await f.childRef.update({ status: "archived" });
    if (change === "closed service") await f.serviceRef.update({ status: "closed" });
    await expect(f.teacher.call("transitionAttendance", f.checkoutInput(verification.verificationId)))
      .rejects.toMatchObject({ code: expect.stringMatching(/^functions\/(permission-denied|failed-precondition)$/) });
    expect((await verificationRef.get()).get("consumedAt")).toBeNull();
    expect((await f.attendanceRef.get()).get("state")).toBe("present");
    expect((await f.serviceRef.collection("pickupReleases").get()).empty).toBe(true);
    // Retrying an already successful scan must not resurrect its authority either.
    await expect(f.verify(issued.credential, verification.verificationId)).rejects.toBeDefined();
    if (change !== "verification expiry") await expect(f.issue()).rejects.toBeDefined();
  });

  it("binds verification and retries to the actual room, releasing staff and unchanged evidence", async () => {
    const f = await pickupFixture();
    const otherStaff = await createVerifiedClient("other-staff");
    const otherStaffRef = f.orgRef.collection("members").doc(otherStaff.uid);
    await otherStaffRef.set({ ...membership({ organizationId: f.organizationId, userId: otherStaff.uid, roles: ["volunteer"], assignedClassroomIds: ["unrelated-room"] }), additionalPermissions: ["attendance.checkout"] });
    const issued = await f.issue();
    const verifyInput = { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, childId: f.childId, credential: issued.credential, idempotencyKey: randomUUID() };
    await expect(otherStaff.call("verifyPickupCredential", verifyInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
    const verified = await f.verify(issued.credential);
    await expect(f.verify(issued.credential, verified.verificationId)).resolves.toEqual(verified);
    const wrongSecret = `${issued.credential.split(".")[0]}.${"A".repeat(43)}`;
    await expect(f.verify(wrongSecret, verified.verificationId)).rejects.toMatchObject({ code: "functions/permission-denied" });
    const release = f.checkoutInput(verified.verificationId);
    await expect(otherStaff.call("transitionAttendance", { ...release, classroomId: "unrelated-room" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(f.teacher.call("transitionAttendance", { ...release, classroomId: "unrelated-room" })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await otherStaffRef.update({ assignedClassroomIds: [f.classroomId] });
    await expect(otherStaff.call("transitionAttendance", release)).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ permissionVersion: 2 });
    await expect(f.teacher.call("transitionAttendance", release)).rejects.toMatchObject({ code: "functions/failed-precondition" });
    const refreshed = await f.verify(issued.credential);
    await f.attendanceRef.update({ revision: 2 });
    await expect(f.teacher.call("transitionAttendance", f.checkoutInput(refreshed.verificationId))).rejects.toMatchObject({ code: "functions/failed-precondition" });
    const finalVerification = await f.verify(issued.credential);
    const finalRelease = f.checkoutInput(finalVerification.verificationId);
    const result = await f.teacher.call("transitionAttendance", finalRelease);
    await expect(f.teacher.call("transitionAttendance", finalRelease)).resolves.toEqual(result);
    await expect(otherStaff.call("transitionAttendance", finalRelease)).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(f.teacher.call("transitionAttendance", { ...finalRelease, pickupRelease: { ...finalRelease.pickupRelease, receivingAdultName: "Different Adult" } })).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(f.verify(issued.credential)).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect((await f.serviceRef.collection("pickupReleases").get()).size).toBe(1);
  });

  it("rejects premature grants and implicit admin guardianship, and serializes first issuance", async () => {
    const f = await pickupFixture();
    await f.accessRef.update({ effectiveAt: Timestamp.fromMillis(Date.now() + 3600_000) });
    expect(await f.issue().then(() => "unexpected-success", (error: { code: string }) => error.code)).toBe("functions/permission-denied");
    await expect(f.parent.call("getPickupContext", { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId })).resolves.toMatchObject({ children: [] });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"] });
    await expect(f.teacher.call("issuePickupCredential", f.issueInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.accessRef.update({ effectiveAt: null });
    const outcomes = await Promise.allSettled([
      f.issue(), f.parent.call("issuePickupCredential", { ...f.issueInput, idempotencyKey: randomUUID() })
    ]);
    expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await f.serviceRef.collection("pickupCredentials").get()).size).toBe(1);
    const credential = (await f.serviceRef.collection("pickupCredentials").get()).docs[0]!;
    // A staff-assisted replacement preserves the authorized guardian; it cannot create staff pickup rights.
    const replacementInput = { organizationId: f.organizationId, serviceInstanceId: f.serviceInstanceId, credentialId: credential.id, idempotencyKey: randomUUID(), reason: "Synthetic staff-assisted replacement" };
    await f.teacher.call("replacePickupCredential", replacementInput);
    expect((await f.serviceRef.collection("pickupCredentials").doc(replacementInput.idempotencyKey).get()).get("issuedTo")).toBe(f.parent.uid);
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["parent"] });
    await expect(f.teacher.call("replacePickupCredential", replacementInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.orgRef.collection("members").doc(f.teacher.uid).update({ roles: ["ministry_admin"] });
    await f.accessRef.update({ status: "revoked" });
    await expect(f.teacher.call("replacePickupCredential", replacementInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("binds deterministic secrets to the organization and denies scanning before physical handoff", async () => {
    const f = await pickupFixture();
    const secondOrgId = `${f.organizationId}-second`;
    const secondOrg = db.collection("organizations").doc(secondOrgId);
    const secondService = secondOrg.collection("serviceInstances").doc(f.serviceInstanceId);
    const secondChild = secondOrg.collection("children").doc(f.childId);
    for (const person of [f.parent, f.teacher]) {
      await secondOrg.collection("members").doc(person.uid).set({ ...(await f.orgRef.collection("members").doc(person.uid).get()).data(), organizationId: secondOrgId });
    }
    await secondOrg.set({ status: "active" });
    await secondService.set({ status: "open" });
    await secondChild.set((await f.childRef.get()).data()!);
    await secondChild.collection("access").doc(f.parent.uid).set({ ...(await f.accessRef.get()).data(), organizationId: secondOrgId });
    await secondService.collection("attendance").doc(f.childId).set({ ...(await f.attendanceRef.get()).data(), organizationId: secondOrgId });
    const first = await f.issue();
    const second = await f.parent.call<{ credential: string }>("issuePickupCredential", { ...f.issueInput, organizationId: secondOrgId });
    expect(first.credential).not.toBe(second.credential);
    await expect(f.teacher.call("verifyPickupCredential", { organizationId: secondOrgId, serviceInstanceId: f.serviceInstanceId, childId: f.childId, credential: first.credential, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await f.attendanceRef.update({ state: "checked_in" });
    await expect(f.verify(first.credential)).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await expect(f.parent.call("issuePickupCredential", { ...f.issueInput, childIds: ["nested/child/path"] })).rejects.toMatchObject({ code: "functions/invalid-argument" });
  });

  it("submits and explicitly approves a non-enumerating parent registration", async () => {
    const organizationId = `org-registration-${randomUUID()}`;
    const reviewer = await createVerifiedClient("reviewer");
    const applicant = await createVerifiedClient("applicant");
    const organizationRef = db.collection("organizations").doc(organizationId);
    await organizationRef.set({ status: "active", publicRegistration: true });
    await organizationRef
      .collection("members")
      .doc(reviewer.uid)
      .set(membership({ organizationId, userId: reviewer.uid, roles: ["ministry_admin"] }));

    await expect(
      applicant.call("submitParentRegistration", {
        organizationId,
        guardian: {
          legalName: "Synthetic Guardian",
          preferredName: "Demo Guardian",
          phone: "555-010-2200"
        },
        householdRequest: {
          kind: "existing",
          householdReference: "Synthetic household reference for staff only"
        },
        children: [
          {
            legalName: "Synthetic Child",
            preferredName: "Demo Child",
            dateOfBirth: "2021-05-12",
            grade: "Pre-K"
          }
        ],
        attestations: { informationAccurate: true, policyAcknowledged: true }
      })
    ).resolves.toEqual({ status: "submitted" });

    const requestRef = organizationRef.collection("registrationRequests").doc(applicant.uid);
    await expect(requestRef.get()).resolves.toMatchObject({ exists: true });
    expect((await requestRef.get()).get("status")).toBe("submitted");

    const reviewInput = {
      organizationId,
      applicantUserId: applicant.uid,
      idempotencyKey: randomUUID(),
      decision: "approve",
      reason: "Verified synthetic registration request",
      household: { kind: "create", displayName: "Synthetic Household" },
      children: [
        {
          kind: "create",
          proposedChildIndex: 0,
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
    };
    const decision = await reviewer.call<{
      status: "approved";
      alreadyReviewed: boolean;
      householdId: string;
    }>("reviewParentRegistration", reviewInput);
    expect(decision.status).toBe("approved");
    expect(decision.alreadyReviewed).toBe(false);

    const approvedMembership = await organizationRef
      .collection("members")
      .doc(applicant.uid)
      .get();
    expect(approvedMembership.get("roles")).toEqual(["parent"]);
    const householdChildren = await organizationRef
      .collection("households")
      .doc(decision.householdId)
      .collection("children")
      .get();
    expect(householdChildren.size).toBe(1);
    const childId = householdChildren.docs[0]!.id;
    const childAccess = await organizationRef
      .collection("children")
      .doc(childId)
      .collection("access")
      .doc(applicant.uid)
      .get();
    expect(childAccess.data()).toMatchObject({
      legalGuardian: true,
      recordViewAllowed: true,
      checkInAllowed: true,
      pickupAllowed: true,
      permissionVersion: 1,
      status: "active"
    });
    expect(
      (await organizationRef.collection("inbox").doc(applicant.uid).collection("items").get()).size
    ).toBe(1);
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(1);

    await expect(
      reviewer.call("reviewParentRegistration", reviewInput)
    ).resolves.toMatchObject({ status: "approved", alreadyReviewed: true });
    await expect(
      reviewer.call("reviewParentRegistration", { ...reviewInput, reason: "A different review decision must not reuse the operation key." })
    ).rejects.toMatchObject({ code: "functions/already-exists" });
  });

  it("keeps household, guardian, and temporary caregiver authority separate", async () => {
    const organizationId = `org-family-${randomUUID()}`;
    const owner = await createVerifiedClient("family-owner");
    const parent = await createVerifiedClient("family-parent");
    const caregiver = await createVerifiedClient("family-caregiver");
    const otherParent = await createVerifiedClient("family-other");
    const organizationRef = db.collection("organizations").doc(organizationId);
    await organizationRef.set({ status: "active" });
    await Promise.all([
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] })),
      organizationRef.collection("members").doc(caregiver.uid).set(membership({ organizationId, userId: caregiver.uid, roles: ["parent"] })),
      organizationRef.collection("members").doc(otherParent.uid).set(membership({ organizationId, userId: otherParent.uid, roles: ["parent"] }))
    ]);
    const household = await owner.call<{ householdId: string }>("saveHousehold", {
      organizationId, idempotencyKey: randomUUID(), household: {
        displayName: "Synthetic Multi-household Family", status: "active",
        primaryContact: { name: "Synthetic Parent", email: "parent@example.invalid", phone: "555-0100" },
        emergencyContacts: [], communicationPreferences: { email: true, sms: false, phone: true }
      }
    });
    const child = await owner.call<{ childId: string }>("saveChildProfile", {
      organizationId, idempotencyKey: randomUUID(), child: {
        legalName: "Synthetic Child Profile", preferredName: "Sam", dateOfBirth: "2020-01-02", grade: "Pre-K",
        householdIds: [household.householdId], activeClassroomId: null, defaultClassroomId: null, placementException: null,
        status: "active", photoConsent: "unknown", emergencyResponseInformation: "", allergies: [], medicalInformation: "", accommodationNeeds: "", communicationNeeds: "", emergencyContacts: []
      }
    });
    await expect(parent.call("saveHousehold", { organizationId, idempotencyKey: randomUUID(), household: { displayName: "Not authorized", status: "active", primaryContact: { name: "No", email: "", phone: "" }, emergencyContacts: [], communicationPreferences: { email: true, sms: false, phone: false } } })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await owner.call("updateChildAccessGrant", {
      organizationId, childId: child.childId, householdId: household.householdId, targetUserId: parent.uid, idempotencyKey: randomUUID(),
      access: { status: "active", relationship: "parent", legalGuardian: true, recordViewAllowed: true, updateInfoAllowed: true, sensitiveInfoAllowed: true, checkInAllowed: true, pickupAllowed: true, consentAllowed: true, emergencyContactAllowed: true, effectiveAt: null, expiresAt: null }
    });
    const familyContext = await parent.call<{ children: Array<{ id: string; access: { pickupAllowed: boolean; sensitiveInfoAllowed: boolean } }> }>("getFamilyContext", { organizationId });
    expect(familyContext.children).toHaveLength(1);
    expect(familyContext.children[0]).toMatchObject({ id: child.childId, access: { pickupAllowed: true, sensitiveInfoAllowed: true } });
    await expect(otherParent.call("getFamilyContext", { organizationId })).resolves.toMatchObject({ children: [], households: [] });
    const caregiverAuth = await owner.call<{ authorizationId: string }>("createTemporaryCaregiver", {
      organizationId, idempotencyKey: randomUUID(), caregiverUserId: caregiver.uid, childIds: [child.childId], relationship: "Trusted caregiver",
      effectiveAt: new Date(Date.now() - 60_000).toISOString(), expiresAt: new Date(Date.now() + 3_600_000).toISOString(), serviceInstanceIds: [], pickupAllowed: true, checkInAllowed: false, emergencyContactAllowed: false
    });
    const caregiverAccess = await organizationRef.collection("children").doc(child.childId).collection("access").doc(caregiver.uid).get();
    expect(caregiverAccess.data()).toMatchObject({ relationship: "temporary_caregiver", pickupAllowed: true, recordViewAllowed: false, sensitiveInfoAllowed: false, status: "active" });
    await owner.call("revokeTemporaryCaregiver", { organizationId, authorizationId: caregiverAuth.authorizationId, idempotencyKey: randomUUID(), reason: "Synthetic authorization ended" });
    expect((await caregiverAccess.ref.get()).get("status")).toBe("revoked");
    await parent.call("submitFamilyChangeRequest", { organizationId, childId: child.childId, kind: "child_profile", reason: "Synthetic parent update", proposedChanges: { preferredName: "Sammy" }, idempotencyKey: randomUUID() });
    expect((await organizationRef.collection("familyChangeRequests").get()).size).toBe(1);
  });

  it("persists invalid pickup attempts and allows only one simultaneous checkout", async () => {
    const organizationId = `org-pickup-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const childId = "child-1";
    const classroomId = "room-1";
    const parent = await createVerifiedClient("parent");
    const teacher = await createVerifiedClient("teacher");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef
      .collection("members")
      .doc(parent.uid)
      .set(membership({ organizationId, userId: parent.uid, roles: ["parent"] }));
    await organizationRef.collection("members").doc(teacher.uid).set(
      membership({
        organizationId,
        userId: teacher.uid,
        roles: ["teacher"],
        assignedClassroomIds: [classroomId]
      })
    );
    await organizationRef.collection("children").doc(childId).set({
      organizationId,
      preferredName: "Synthetic Child",
      activeClassroomId: classroomId,
      status: "active"
    });
    await organizationRef
      .collection("children")
      .doc(childId)
      .collection("access")
      .doc(parent.uid)
      .set({
        status: "active",
        recordViewAllowed: true,
        checkInAllowed: true,
        pickupAllowed: true,
        permissionVersion: 1,
        effectiveAt: null,
        expiresAt: null
      });
    await serviceRef.set({ status: "open" });
    await serviceRef
      .collection("attendance")
      .doc(childId)
      .set(
        attendanceRecord({
          organizationId,
          serviceInstanceId,
          childId,
          classroomId,
          state: "pickup_requested"
        })
      );

    const issued = await parent.call<{
      credential: string;
      shortCode: string;
      expiresAt: string;
    }>("issuePickupCredential", {
      organizationId,
      serviceInstanceId,
      childIds: [childId],
      idempotencyKey: randomUUID()
    });
    const [credentialId, secret] = issued.credential.split(".");
    expect(credentialId).toBeTruthy();
    expect(secret).toBeTruthy();
    const invalidSecret = `${secret!.slice(0, -1)}${secret!.endsWith("A") ? "B" : "A"}`;

    await expect(
      teacher.call("verifyPickupCredential", {
        organizationId,
        serviceInstanceId,
        childId,
        credential: `${credentialId}.${invalidSecret}`,
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
    const rateLimitsAfterFailure = await organizationRef.collection("securityRateLimits").get();
    expect(rateLimitsAfterFailure.docs.reduce((sum, doc) => sum + Number(doc.get("attempts")), 0)).toBe(1);

    const verification = await teacher.call<{
      verificationId: string;
      childId: string;
      expiresAt: string;
    }>("verifyPickupCredential", {
      organizationId,
      serviceInstanceId,
      childId,
      credential: issued.credential,
      idempotencyKey: randomUUID()
    });
    const rateLimitsAfterSuccess = await organizationRef.collection("securityRateLimits").get();
    expect(rateLimitsAfterSuccess.docs.reduce((sum, doc) => sum + Number(doc.get("attempts")), 0)).toBe(2);

    const checkout = (idempotencyKey: string) =>
      teacher.call<{ state: string; revision: number }>("transitionAttendance", {
        organizationId,
        serviceInstanceId,
        childId,
        action: "complete_checkout",
        idempotencyKey,
        pickupVerificationId: verification.verificationId,
        pickupRelease: {
          verificationMethod: "digital_credential",
          receivingAdultName: "Synthetic Receiving Adult",
          receivingAdultRelationship: "Guardian"
        }
      });

    const pickupRestrictionRef = organizationRef
      .collection("children")
      .doc(childId)
      .collection("private")
      .doc("pickup");
    await pickupRestrictionRef.set({ releaseBlocked: true, reason: "Synthetic restriction" });
    await expect(checkout(randomUUID())).rejects.toMatchObject({
      code: "functions/failed-precondition"
    });
    expect(
      (await serviceRef.collection("pickupVerifications").doc(verification.verificationId).get()).get(
        "consumedAt"
      )
    ).toBeNull();
    await pickupRestrictionRef.delete();

    const outcomes = await Promise.allSettled([checkout(randomUUID()), checkout(randomUUID())]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    expect((await serviceRef.collection("attendance").doc(childId).get()).get("state")).toBe(
      "checked_out"
    );
    expect((await serviceRef.collection("pickupReleases").get()).size).toBe(1);

    const currentRateWindow = Math.floor(Date.now() / 60_000);
    await Promise.all(
      [currentRateWindow, currentRateWindow + 1].map((window) =>
        organizationRef
          .collection("securityRateLimits")
          .doc(`pickup-${teacher.uid}-${window}`)
          .set({ attempts: 20 })
      )
    );
    await expect(
      teacher.call("verifyPickupCredential", {
        organizationId,
        serviceInstanceId,
        childId,
        credential: issued.credential,
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/resource-exhausted" });

    await organizationRef.collection("members").doc(teacher.uid).update({ status: "revoked" });
    await expect(
      teacher.call("verifyPickupCredential", {
        organizationId,
        serviceInstanceId,
        childId,
        credential: issued.credential,
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("serializes simultaneous pre-check-in and on-site arrival retries", async () => {
    const organizationId = `org-attendance-concurrency-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const childId = "child-1";
    const classroomId = "room-1";
    const parent = await createVerifiedClient("attendance-parent");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(parent.uid).set(
        membership({ organizationId, userId: parent.uid, roles: ["parent"] })
      ),
      serviceRef.set({ status: "open" }),
      organizationRef.collection("children").doc(childId).set({
        organizationId,
        preferredName: "Synthetic Attendance Child",
        activeClassroomId: classroomId,
        status: "active"
      }),
      organizationRef.collection("children").doc(childId).collection("access").doc(parent.uid).set({
        organizationId,
        userId: parent.uid,
        childId,
        status: "active",
        checkInAllowed: true,
        pickupAllowed: true,
        permissionVersion: 1,
        effectiveAt: null,
        expiresAt: null
      })
    ]);

    const precheckKeys = [randomUUID(), randomUUID()];
    const precheck = (idempotencyKey: string) => parent.call<{ state: string; revision: number }>("transitionAttendance", {
      organizationId,
      serviceInstanceId,
      childId,
      classroomId,
      action: "precheck",
      idempotencyKey
    });
    const precheckOutcomes = await Promise.allSettled(precheckKeys.map(precheck));
    expect(precheckOutcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(precheckOutcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    expect((await serviceRef.collection("attendance").doc(childId).get()).get("state")).toBe("pre_checked_in");

    const winningPrecheckIndex = precheckOutcomes.findIndex((outcome) => outcome.status === "fulfilled");
    await expect(precheck(precheckKeys[winningPrecheckIndex]!)).resolves.toMatchObject({ state: "pre_checked_in", revision: 1 });

    const arrivalKeys = [randomUUID(), randomUUID()];
    const arrival = (idempotencyKey: string) => parent.call<{ state: string; revision: number }>("transitionAttendance", {
      organizationId,
      serviceInstanceId,
      childId,
      action: "arrive_on_site",
      classroomId,
      idempotencyKey
    });
    const arrivalOutcomes = await Promise.allSettled(arrivalKeys.map(arrival));
    expect(arrivalOutcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(arrivalOutcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    expect((await serviceRef.collection("attendance").doc(childId).get()).get("state")).toBe("checked_in");
  });

  it("supports partial sibling pickup and revokes a lost pass under concurrent replacement", async () => {
    const organizationId = `org-pickup-lifecycle-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const classroomId = "room-1";
    const childIds = ["child-a", "child-b"];
    const parent = await createVerifiedClient("pickup-parent");
    const teacher = await createVerifiedClient("pickup-teacher");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef
      .collection("members")
      .doc(parent.uid)
      .set(membership({ organizationId, userId: parent.uid, roles: ["parent"] }));
    await organizationRef.collection("members").doc(teacher.uid).set(
      membership({
        organizationId,
        userId: teacher.uid,
        roles: ["teacher"],
        assignedClassroomIds: [classroomId]
      })
    );
    await serviceRef.set({ name: "Synthetic Service", status: "open" });
    for (const childId of childIds) {
      await organizationRef.collection("children").doc(childId).set({
        organizationId,
        preferredName: `Synthetic ${childId}`,
        activeClassroomId: classroomId,
        status: "active"
      });
      await organizationRef
        .collection("children")
        .doc(childId)
        .collection("access")
        .doc(parent.uid)
        .set({
          organizationId,
          userId: parent.uid,
          childId,
          status: "active",
          pickupAllowed: true,
          permissionVersion: 1,
          effectiveAt: null,
          recordViewAllowed: true,
          checkInAllowed: true,
          expiresAt: null
        });
      await serviceRef
        .collection("attendance")
        .doc(childId)
        .set(
          attendanceRecord({
            organizationId,
            serviceInstanceId,
            childId,
            classroomId,
            state: "pickup_requested"
          })
        );
    }

    const context = await parent.call<{
      children: Array<{ id: string }>;
      activeCredentials: unknown[];
    }>("getPickupContext", { organizationId, serviceInstanceId });
    expect(context.children.map((child) => child.id).sort()).toEqual([...childIds].sort());
    expect(context.activeCredentials).toHaveLength(0);
    await expect(
      parent.call("getPickupContext", {
        organizationId: `unrelated-${organizationId}`,
        serviceInstanceId
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });

    const issueKey = randomUUID();
    const issueInput = {
      organizationId,
      serviceInstanceId,
      childIds,
      idempotencyKey: issueKey
    };
    const issued = await parent.call<{
      credential: string;
      shortCode: string;
      expiresAt: string;
      authorizedChildIds: string[];
    }>("issuePickupCredential", issueInput);
    await expect(parent.call("issuePickupCredential", issueInput)).resolves.toEqual(issued);
    expect((await serviceRef.collection("pickupCredentials").get()).size).toBe(1);
    await expect(
      parent.call("issuePickupCredential", {
        organizationId,
        serviceInstanceId,
        childIds: [childIds[0]],
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });

    const oldCredentialId = issued.credential.split(".")[0]!;
    const replacementKeys = [randomUUID(), randomUUID()];
    const replacements = await Promise.allSettled(
      replacementKeys.map((idempotencyKey) =>
        parent.call<{
          credential: string;
          shortCode: string;
          expiresAt: string;
          authorizedChildIds: string[];
        }>("replacePickupCredential", {
          organizationId,
          serviceInstanceId,
          credentialId: oldCredentialId,
          idempotencyKey,
          reason: "Synthetic concurrent lost-pass replacement"
        })
      )
    );
    expect(replacements.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(replacements.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    const winningIndex = replacements.findIndex((outcome) => outcome.status === "fulfilled");
    const replacement = (replacements[winningIndex] as PromiseFulfilledResult<{
      credential: string;
      shortCode: string;
      expiresAt: string;
      authorizedChildIds: string[];
    }>).value;
    await expect(
      parent.call("replacePickupCredential", {
        organizationId,
        serviceInstanceId,
        credentialId: oldCredentialId,
        idempotencyKey: replacementKeys[winningIndex],
        reason: "Synthetic concurrent lost-pass replacement"
      })
    ).resolves.toEqual(replacement);
    expect(
      (await serviceRef.collection("pickupCredentials").doc(oldCredentialId).get()).get("revokedAt")
    ).not.toBeNull();

    await expect(
      teacher.call("verifyPickupCredential", {
        organizationId,
        serviceInstanceId,
        childId: childIds[0],
        credential: issued.credential,
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });

    for (const childId of childIds) {
      const verification = await teacher.call<{ verificationId: string }>(
        "verifyPickupCredential",
        {
          organizationId,
          serviceInstanceId,
          childId,
          credential: replacement.credential,
          idempotencyKey: randomUUID()
        }
      );
      await expect(
        teacher.call("transitionAttendance", {
          organizationId,
          serviceInstanceId,
          childId,
          action: "complete_checkout",
          idempotencyKey: randomUUID(),
          pickupVerificationId: verification.verificationId,
          pickupRelease: {
            verificationMethod: "digital_credential",
            receivingAdultName: "Synthetic Receiving Adult",
            receivingAdultRelationship: "Guardian"
          }
        })
      ).resolves.toMatchObject({ state: "checked_out" });
    }
    expect((await serviceRef.collection("pickupReleases").get()).size).toBe(2);
    expect((await serviceRef.collection("pickupCredentials").get()).size).toBe(2);

    await organizationRef
      .collection("children")
      .doc(childIds[0]!)
      .collection("access")
      .doc(parent.uid)
      .update({ status: "revoked" });
    const contextAfterGrantRevocation = await parent.call<{
      children: Array<{ id: string }>;
      activeCredentials: unknown[];
    }>("getPickupContext", { organizationId, serviceInstanceId });
    expect(contextAfterGrantRevocation.children.map((child) => child.id)).toEqual([childIds[1]]);
    expect(contextAfterGrantRevocation.activeCredentials).toHaveLength(0);
  });

  it("creates immutable recurring service instances and protects closure from active attendance", async () => {
    const organizationId = `org-services-${randomUUID()}`;
    const owner = await createVerifiedClient("service-owner");
    const parent = await createVerifiedClient("service-parent");
    const organizationRef = db.collection("organizations").doc(organizationId);
    await organizationRef.set({ status: "active" });
    await organizationRef.collection("members").doc(owner.uid).set(
      membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })
    );
    await organizationRef.collection("members").doc(parent.uid).set(
      membership({ organizationId, userId: parent.uid, roles: ["parent"] })
    );
    await organizationRef.collection("classrooms").doc("nursery").set({
      organizationId,
      name: "Synthetic Nursery",
      status: "active",
      maximumCapacity: 12
    });

    const classroomInput = {
      organizationId,
      classroomId: "toddlers",
      idempotencyKey: randomUUID(),
      classroom: {
        name: "Synthetic Toddlers",
        description: "Integration-test classroom",
        location: "Room 2",
        minimumAgeMonths: 24,
        maximumAgeMonths: 48,
        eligibleGrades: ["Preschool"],
        maximumCapacity: 8,
        minimumStaffing: 1,
        status: "active",
        assignedTeacherIds: [],
        availableServiceIds: [],
        defaultRecommendation: true
      }
    } as const;
    await expect(parent.call("saveClassroom", classroomInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(owner.call("saveClassroom", classroomInput)).resolves.toMatchObject({ classroomId: "toddlers", alreadySaved: false });
    expect((await organizationRef.collection("classrooms").doc("toddlers").get()).data()).toMatchObject({
      name: "Synthetic Toddlers",
      maximumCapacity: 8,
      eligibleGrades: ["Preschool"]
    });

    const definitionInput = {
      organizationId,
      serviceDefinitionId: "sunday-service",
      idempotencyKey: randomUUID(),
      definition: {
        name: "Synthetic Sunday Service",
        status: "active",
        kind: "recurring",
        timeZone: "America/New_York",
        startDate: "2030-01-06",
        endDate: "2030-06-30",
        startTime: "10:00",
        durationMinutes: 90,
        recurrence: { frequency: "weekly", weekday: 7, interval: 1 },
        exceptions: [{ date: "2030-02-03", status: "cancelled", note: "Synthetic holiday" }],
        windows: {
          preCheckInOpenMinutesBefore: 10080,
          checkInOpenMinutesBefore: 90,
          checkInCloseMinutesAfter: 120,
          pickupOpenMinutesAfter: -5,
          pickupCloseMinutesAfter: 180
        },
        classroomIds: ["nursery"],
        lateArrivalPolicy: "staff_review",
        administrativeExceptionsAllowed: false
      }
    } as const;
    await expect(parent.call("saveServiceDefinition", definitionInput)).rejects.toMatchObject({ code: "functions/permission-denied" });
    const saved = await owner.call<{ serviceDefinitionId: string; instanceIds: string[]; generatedCount: number }>("saveServiceDefinition", definitionInput);
    expect(saved).toMatchObject({ serviceDefinitionId: "sunday-service", generatedCount: 12 });
    expect(saved.instanceIds).not.toContain("sunday-service-2030-02-03");
    const firstInstance = organizationRef.collection("serviceInstances").doc(saved.instanceIds[0]!);
    expect((await firstInstance.get()).data()).toMatchObject({
      sourceDefinitionId: "sunday-service",
      timeZone: "America/New_York",
      configurationSnapshot: { classroomIds: ["nursery"], lateArrivalPolicy: "staff_review" }
    });
    await organizationRef.collection("children").doc("child-1").set({
      organizationId,
      preferredName: "Synthetic Child",
      activeClassroomId: "nursery",
      status: "active"
    });
    await organizationRef.collection("children").doc("child-1").collection("access").doc(parent.uid).set({
      organizationId,
      userId: parent.uid,
      childId: "child-1",
      status: "active",
      checkInAllowed: true,
      permissionVersion: 1,
      effectiveAt: null,
      expiresAt: null
    });
    await expect(parent.call("transitionAttendance", {
      organizationId,
      serviceInstanceId: saved.instanceIds[0],
      childId: "child-1",
      classroomId: "nursery",
      action: "precheck",
      idempotencyKey: randomUUID()
    })).rejects.toMatchObject({ code: "functions/failed-precondition" });

    await firstInstance.collection("attendance").doc("child-1").set(
      attendanceRecord({
        organizationId,
        serviceInstanceId: saved.instanceIds[0]!,
        childId: "child-1",
        classroomId: "nursery",
        state: "present"
      })
    );
    await expect(owner.call("closeServiceInstance", {
      organizationId,
      serviceInstanceId: saved.instanceIds[0],
      idempotencyKey: randomUUID(),
      reason: "Synthetic closure attempt with child still present."
    })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await firstInstance.collection("attendance").doc("child-1").update({ state: "checked_out" });
    await expect(owner.call("closeServiceInstance", {
      organizationId,
      serviceInstanceId: saved.instanceIds[0],
      idempotencyKey: randomUUID(),
      reason: "Synthetic service reconciliation completed."
    })).resolves.toMatchObject({ status: "closed", alreadyCompleted: false });

    const capacityService = organizationRef.collection("serviceInstances").doc("capacity-service");
    await capacityService.set({ organizationId, name: "Synthetic capacity service", status: "open" });
    await organizationRef.collection("classrooms").doc("nursery").update({ maximumCapacity: 1, eligibleGrades: [] });
    for (const childId of ["capacity-a", "capacity-b"]) {
      await organizationRef.collection("children").doc(childId).set({ organizationId, preferredName: childId, status: "active", grade: "Preschool" });
      await capacityService.collection("attendance").doc(childId).set({
        organizationId,
        serviceInstanceId: "capacity-service",
        childId,
        state: "checked_in",
        classroomId: "nursery",
        revision: 1,
        preCheckedInAt: null,
        checkedInAt: FieldValue.serverTimestamp(),
        presentAt: null,
        pickupRequestedAt: null,
        checkedOutAt: null,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: "integration-seed"
      });
    }
    const capacityResults = await Promise.allSettled(["capacity-a", "capacity-b"].map((childId) => owner.call("transitionAttendance", {
      organizationId,
      serviceInstanceId: "capacity-service",
      childId,
      classroomId: "nursery",
      action: "confirm_handoff",
      idempotencyKey: randomUUID()
    })));
    expect(capacityResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(capacityResults.filter((result) => result.status === "rejected")).toHaveLength(1);

    const ageService = organizationRef.collection("serviceInstances").doc("age-service");
    await ageService.set({ organizationId, name: "Synthetic age service", status: "open", startsAt: Timestamp.fromDate(new Date("2030-01-07T15:00:00.000Z")) });
    await organizationRef.collection("classrooms").doc("nursery").update({ maximumCapacity: 12, minimumAgeMonths: 36, maximumAgeMonths: 60, eligibleGrades: [] });
    await organizationRef.collection("children").doc("age-child").set({ organizationId, preferredName: "Age Boundary Child", dateOfBirth: "2028-01-07", status: "active" });
    await ageService.collection("attendance").doc("age-child").set({ ...attendanceRecord({ organizationId, serviceInstanceId: "age-service", childId: "age-child", classroomId: "nursery" }), state: "checked_in", checkedInAt: FieldValue.serverTimestamp(), presentAt: null });
    await expect(owner.call("transitionAttendance", { organizationId, serviceInstanceId: "age-service", childId: "age-child", classroomId: "nursery", action: "confirm_handoff", idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await organizationRef.collection("children").doc("age-child").update({ dateOfBirth: "2026-01-07" });
    await expect(owner.call("transitionAttendance", { organizationId, serviceInstanceId: "age-service", childId: "age-child", classroomId: "nursery", action: "confirm_handoff", idempotencyKey: randomUUID() })).resolves.toMatchObject({ state: "present" });
  });

  it("protects organization settings, staff delegation, and one-time invitations", async () => {
    const organizationId = `org-administration-${randomUUID()}`;
    const owner = await createVerifiedClient("organization-owner");
    const administrator = await createVerifiedClient("organization-administrator");
    const parent = await createVerifiedClient("organization-parent");
    const teacher = await createVerifiedClient("organization-teacher");
    const classroomId = "administration-room";
    const organizationRef = db.collection("organizations").doc(organizationId);
    await organizationRef.set({ status: "active", name: "Synthetic Administration Org", features: { classrooms: true } });
    await organizationRef.collection("classrooms").doc(classroomId).set({ organizationId, status: "active", name: "Synthetic Admin Room" });
    for (const [client, roles] of [[owner, ["organization_owner"]], [administrator, ["ministry_admin"]], [parent, ["parent"]], [teacher, ["teacher"]]] as const) {
      await organizationRef.collection("members").doc(client.uid).set(membership({ organizationId, userId: client.uid, roles: [...roles] }));
    }

    const settings = {
      organizationName: "Synthetic Administration Org Updated",
      ministryName: "Synthetic Children Ministry",
      timeZone: "America/New_York",
      contact: { email: "synthetic-admin@example.invalid", phone: "555-0100", website: "" },
      address: { line1: "100 Synthetic Way", line2: "", city: "Synthetic City", region: "NY", postalCode: "10000", country: "United States" },
      defaultService: { durationMinutes: 90, startTime: "10:00", checkInOpenMinutesBefore: 90, checkInCloseMinutesAfter: 120, pickupOpenMinutesAfter: -5, pickupCloseMinutesAfter: 180 },
      checkIn: { preCheckInEnabled: true, requirePhysicalArrival: true, allowLateArrival: true },
      pickup: { requireCredential: true, administrativeExceptionsAllowed: false },
      classroom: { recommendByAge: true, recommendByGrade: true, requireCapacity: true },
      notifications: { inAppEnabled: true, neutralLockScreenContent: true },
      reporting: { absenceThresholdServices: 3 }
    };
    const features = { families: true, check_in: true, classrooms: true, volunteers: true, scheduling: true, community: true, communications: true, calendar: true, events: true, curriculum: true, forms: true, reporting: true, branding: true, migration: true, kiosks: true, emergency: true, audit: true, system_health: true };
    const branding = { displayName: "Synthetic Kids", shortName: "SK", primaryColor: "#167F83", accentColor: "#E36548", surfaceColor: "#F4F7F9", logoPath: null, assets: { primary: null, horizontal: null, vertical: null, icon: null } };
    await expect(parent.call("saveOrganizationSettings", { organizationId, idempotencyKey: randomUUID(), settings, features })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(administrator.call("updateStaffMembership", { organizationId, targetUserId: teacher.uid, expectedPermissionVersion: 1, idempotencyKey: randomUUID(), roles: ["teacher", "volunteer"], additionalPermissions: [], assignedClassroomIds: [classroomId], status: "active" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(owner.call("saveOrganizationSettings", { organizationId, idempotencyKey: randomUUID(), settings, features, branding })).resolves.toMatchObject({ organizationId, revision: 1 });
    expect((await organizationRef.get()).data()).toMatchObject({ name: "Synthetic Administration Org Updated", timeZone: "America/New_York", featureFlagsConfigured: true, branding });
    await expect(owner.call("saveOrganizationSettings", { organizationId, idempotencyKey: randomUUID(), settings, features, branding: { ...branding, primaryColor: "#FFFFFF" } })).rejects.toMatchObject({ code: "functions/failed-precondition" });

    const roleChange = await owner.call<{ targetUserId: string; permissionVersion: number }>("updateStaffMembership", { organizationId, targetUserId: teacher.uid, expectedPermissionVersion: 1, idempotencyKey: randomUUID(), roles: ["teacher", "volunteer"], additionalPermissions: ["attendance.checkin"], assignedClassroomIds: [classroomId], status: "active" });
    expect(roleChange).toMatchObject({ targetUserId: teacher.uid, permissionVersion: 2 });
    await expect(owner.call("updateStaffMembership", { organizationId, targetUserId: teacher.uid, expectedPermissionVersion: 1, idempotencyKey: randomUUID(), roles: ["teacher"], additionalPermissions: [], assignedClassroomIds: [], status: "active" })).rejects.toMatchObject({ code: "functions/aborted" });

    const invitationKey = randomUUID();
    const invitationInput = { organizationId, idempotencyKey: invitationKey, intendedEmail: "invited-staff@example.invalid", displayName: "Synthetic Invited Staff", roles: ["volunteer"], additionalPermissions: [], assignedClassroomIds: [classroomId], expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
    const invitation = await owner.call<{ invitationId: string; invitationToken: string }>("createStaffInvitation", invitationInput);
    const invitationOperation = await organizationRef.collection("invitationOperations").doc(invitationKey).get();
    expect(invitationOperation.get("result.invitationToken")).toBeUndefined();
    await expect(owner.call("createStaffInvitation", invitationInput)).resolves.toMatchObject({ invitationId: invitation.invitationId, alreadyCreated: true, tokenAvailable: false });
    const wrongRecipient = await createVerifiedClient("wrong-invite-recipient", "wrong-recipient@example.invalid");
    await expect(wrongRecipient.call("acceptStaffInvitation", { invitationToken: invitation.invitationToken })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const invited = await createVerifiedClient("invited-staff", "invited-staff@example.invalid");
    const acceptanceKey = randomUUID();
    await expect(invited.call("acceptStaffInvitation", { organizationId, invitationToken: invitation.invitationToken, idempotencyKey: acceptanceKey })).resolves.toMatchObject({ organizationId, status: "active", alreadyAccepted: false });
    await expect(invited.call("acceptStaffInvitation", { organizationId, invitationToken: invitation.invitationToken, idempotencyKey: acceptanceKey })).resolves.toMatchObject({ organizationId, status: "active", alreadyAccepted: false });
    await expect(invited.call("acceptStaffInvitation", { invitationToken: invitation.invitationToken })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect((await organizationRef.collection("members").doc(invited.uid).get()).data()).toMatchObject({ status: "active", roles: ["volunteer"], assignedClassroomIds: [classroomId] });
    expect((await organizationRef.collection("staffInvitations").doc(invitation.invitationId).collection("private").doc("secret").get()).exists).toBe(false);

    const cancellationKey = randomUUID();
    const cancellation = await owner.call<{ invitationId: string }>("createStaffInvitation", { ...invitationInput, idempotencyKey: randomUUID(), intendedEmail: "cancelled-staff@example.invalid" });
    await expect(owner.call("cancelStaffInvitation", { organizationId, invitationId: cancellation.invitationId, idempotencyKey: cancellationKey })).resolves.toMatchObject({ status: "cancelled" });
    expect((await organizationRef.collection("staffInvitations").doc(cancellation.invitationId).collection("private").doc("secret").get()).exists).toBe(false);

    const disabledFeatures = { ...features, classrooms: false };
    await expect(owner.call("saveOrganizationSettings", { organizationId, idempotencyKey: randomUUID(), settings, features: disabledFeatures })).resolves.toMatchObject({ revision: 2 });
    expect((await organizationRef.get()).get("branding")).toEqual(branding);
    await expect(owner.call("saveClassroom", { organizationId, classroomId: "blocked-room", idempotencyKey: randomUUID(), classroom: { name: "Blocked Room", description: "", location: "", minimumAgeMonths: null, maximumAgeMonths: null, eligibleGrades: [], maximumCapacity: 10, minimumStaffing: 1, status: "active", assignedTeacherIds: [], availableServiceIds: [], defaultRecommendation: false } })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await expect(owner.call("saveOrganizationSettings", { organizationId, idempotencyKey: randomUUID(), settings, features: { ...features, check_in: false } })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    const brandingPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC";
    await expect(parent.call("uploadBrandingAsset", { organizationId, idempotencyKey: randomUUID(), variant: "primary", contentType: "image/png", fileName: "synthetic-logo.png", dataBase64: brandingPng })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const uploadedBranding = await owner.call<{ storagePath: string; status: string; metadataRemoved: boolean }>("uploadBrandingAsset", { organizationId, idempotencyKey: randomUUID(), variant: "primary", contentType: "image/png", fileName: "synthetic-logo.png", dataBase64: brandingPng });
    expect(uploadedBranding).toMatchObject({ status: "processed", metadataRemoved: true, storagePath: expect.stringContaining("/branding/primary/") });
    expect((await organizationRef.get()).get("branding.assets.primary")).toBe(uploadedBranding.storagePath);
  });

  it("allows only one simultaneous claim of the final classroom space", async () => {
    const organizationId = `org-transfer-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const sourceClassroomId = "room-source";
    const destinationClassroomId = "room-destination";
    const administrator = await createVerifiedClient("administrator");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef
      .collection("members")
      .doc(administrator.uid)
      .set(membership({ organizationId, userId: administrator.uid, roles: ["ministry_admin"] }));
    await organizationRef.collection("classrooms").doc(sourceClassroomId).set({
      status: "active",
      maximumCapacity: 20
    });
    await organizationRef.collection("classrooms").doc(destinationClassroomId).set({
      status: "active",
      maximumCapacity: 1
    });
    await serviceRef.set({ status: "open" });
    for (const childId of ["child-a", "child-b"]) {
      await organizationRef.collection("children").doc(childId).set({
        organizationId,
        childId,
        preferredName: childId,
        status: "active",
        householdIds: []
      });
      await serviceRef
        .collection("attendance")
        .doc(childId)
        .set(
          attendanceRecord({
            organizationId,
            serviceInstanceId,
            childId,
            classroomId: sourceClassroomId
          })
        );
    }

    const transfer = (childId: string) =>
      administrator.call<{ classroomId: string; revision: number }>("transferAttendance", {
        organizationId,
        serviceInstanceId,
        childId,
        fromClassroomId: sourceClassroomId,
        toClassroomId: destinationClassroomId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        reason: "Synthetic capacity concurrency verification"
      });
    const outcomes = await Promise.allSettled([transfer("child-a"), transfer("child-b")]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    const destinationRoster = await serviceRef
      .collection("attendance")
      .where("classroomId", "==", destinationClassroomId)
      .get();
    expect(destinationRoster.size).toBe(1);
    const winningChildId = destinationRoster.docs[0]?.id;
    expect(winningChildId).toBeTruthy();
    expect((await organizationRef.collection("children").doc(winningChildId!).get()).get("activeClassroomId")).toBe(destinationClassroomId);
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(1);

    await expect(
      administrator.call("transferAttendance", {
        organizationId: `unrelated-${organizationId}`,
        serviceInstanceId,
        childId: "child-a",
        fromClassroomId: sourceClassroomId,
        toClassroomId: destinationClassroomId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        reason: "Cross-organization negative integration test"
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("delivers neutral parent-assistance notices and preserves the reviewed lifecycle", async () => {
    const organizationId = `org-assistance-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const childId = "child-1";
    const classroomId = "room-1";
    const requestId = randomUUID();
    const teacher = await createVerifiedClient("assistance-teacher");
    const guardian = await createVerifiedClient("assistance-guardian");
    const unrelatedVolunteer = await createVerifiedClient("assistance-volunteer");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef.collection("members").doc(teacher.uid).set(
      membership({
        organizationId,
        userId: teacher.uid,
        roles: ["teacher"],
        assignedClassroomIds: [classroomId]
      })
    );
    await organizationRef
      .collection("members")
      .doc(guardian.uid)
      .set(membership({ organizationId, userId: guardian.uid, roles: ["parent"] }));
    await organizationRef.collection("members").doc(unrelatedVolunteer.uid).set(
      membership({
        organizationId,
        userId: unrelatedVolunteer.uid,
        roles: ["volunteer"],
        assignedClassroomIds: ["room-unrelated"]
      })
    );
    await organizationRef.collection("classrooms").doc(classroomId).set({
      name: "Synthetic Preschool Room",
      status: "active",
      maximumCapacity: 12
    });
    await organizationRef.collection("children").doc(childId).set({
      organizationId,
      preferredName: "Synthetic Child",
      activeClassroomId: classroomId,
      status: "active"
    });
    await organizationRef
      .collection("children")
      .doc(childId)
      .collection("access")
      .doc(guardian.uid)
      .set({
        status: "active",
        relationship: "parent",
        legalGuardian: true,
        recordViewAllowed: true,
        checkInAllowed: true,
        pickupAllowed: true,
        consentAllowed: true,
        emergencyContactAllowed: true,
        effectiveAt: null,
        expiresAt: null,
        permissionVersion: 1
      });
    await serviceRef.set({ status: "open" });
    await serviceRef
      .collection("attendance")
      .doc(childId)
      .set(attendanceRecord({ organizationId, serviceInstanceId, childId, classroomId }));

    const createInput = {
      organizationId,
      serviceInstanceId,
      childId,
      classroomId,
      category: "comfort",
      details: "Synthetic child asked for an authorized guardian.",
      idempotencyKey: requestId
    };
    await expect(
      unrelatedVolunteer.call("createParentAssistanceRequest", createInput)
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(
      teacher.call("createParentAssistanceRequest", createInput)
    ).resolves.toEqual({
      requestId,
      status: "open",
      revision: 1,
      recipientCount: 1,
      notificationStatus: "in_app_created",
      alreadySubmitted: false
    });
    await expect(
      teacher.call("createParentAssistanceRequest", createInput)
    ).resolves.toMatchObject({ requestId, alreadySubmitted: true });

    const inboxRef = organizationRef
      .collection("inbox")
      .doc(guardian.uid)
      .collection("items")
      .doc(`assistance-${requestId}`);
    const neutralNotice = (await inboxRef.get()).data();
    expect(neutralNotice).toMatchObject({
      type: "parent_assistance",
      title: "Classroom assistance requested",
      body: "Please open Griggs Kids for details.",
      status: "unread"
    });
    expect(JSON.stringify(neutralNotice)).not.toContain("comfort");
    expect(JSON.stringify(neutralNotice)).not.toContain("Synthetic Child");

    const acknowledgeId = randomUUID();
    await expect(
      guardian.call("updateParentAssistanceRequest", {
        organizationId,
        requestId,
        expectedRevision: 1,
        idempotencyKey: acknowledgeId,
        action: "acknowledge"
      })
    ).resolves.toEqual({
      requestId,
      status: "acknowledged",
      revision: 2,
      alreadyCompleted: false
    });
    await expect(
      guardian.call("updateParentAssistanceRequest", {
        organizationId,
        requestId,
        expectedRevision: 1,
        idempotencyKey: acknowledgeId,
        action: "acknowledge"
      })
    ).resolves.toMatchObject({ status: "acknowledged", revision: 2, alreadyCompleted: true });

    await expect(
      teacher.call("updateParentAssistanceRequest", {
        organizationId,
        requestId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        action: "escalate",
        reason: "Stale synthetic escalation attempt."
      })
    ).rejects.toMatchObject({ code: "functions/aborted" });
    await expect(
      teacher.call("updateParentAssistanceRequest", {
        organizationId,
        requestId,
        expectedRevision: 2,
        idempotencyKey: randomUUID(),
        action: "escalate",
        reason: "Classroom leader requested administrative follow-up."
      })
    ).resolves.toMatchObject({ status: "escalated", revision: 3 });

    const resolveId = randomUUID();
    const resolveInput = {
      organizationId,
      requestId,
      expectedRevision: 3,
      idempotencyKey: resolveId,
      action: "resolve",
      reason: "Authorized guardian arrived and the classroom leader closed the request."
    };
    await expect(
      teacher.call("updateParentAssistanceRequest", resolveInput)
    ).resolves.toEqual({ requestId, status: "resolved", revision: 4, alreadyCompleted: false });
    await expect(
      teacher.call("updateParentAssistanceRequest", resolveInput)
    ).resolves.toEqual({ requestId, status: "resolved", revision: 4, alreadyCompleted: true });

    expect((await inboxRef.get()).get("status")).toBe("resolved");
    expect(
      (await organizationRef.collection("parentAssistanceRequests").doc(requestId).get()).data()
    ).toMatchObject({
      status: "resolved",
      revision: 4,
      acknowledgedBy: guardian.uid,
      escalationLevel: 1,
      resolvedBy: teacher.uid
    });
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(4);

    await organizationRef.collection("members").doc(guardian.uid).update({ status: "revoked" });
    await expect(
      guardian.call("updateParentAssistanceRequest", {
        organizationId,
        requestId,
        expectedRevision: 4,
        idempotencyKey: randomUUID(),
        action: "acknowledge"
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });

    const noRecipientRequestId = randomUUID();
    await expect(
      teacher.call("createParentAssistanceRequest", {
        ...createInput,
        category: "general_assistance",
        details: "Synthetic follow-up after membership revocation.",
        idempotencyKey: noRecipientRequestId
      })
    ).resolves.toMatchObject({
      requestId: noRecipientRequestId,
      recipientCount: 0,
      notificationStatus: "no_authorized_recipient"
    });
    expect(
      (
        await organizationRef
          .collection("inbox")
          .doc(guardian.uid)
          .collection("items")
          .doc(`assistance-${noRecipientRequestId}`)
          .get()
      ).exists
    ).toBe(false);
  });

  it("preserves restricted incident review, amendments, neutral notice, and resolution gates", async () => {
    const organizationId = `org-incident-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const classroomId = "room-1";
    const childId = "child-1";
    const incidentId = randomUUID();
    const teacher = await createVerifiedClient("incident-teacher");
    const unrelatedVolunteer = await createVerifiedClient("incident-unrelated-volunteer");
    const administrator = await createVerifiedClient("incident-administrator");
    const guardian = await createVerifiedClient("incident-guardian");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef.collection("members").doc(teacher.uid).set(
      membership({
        organizationId,
        userId: teacher.uid,
        roles: ["teacher"],
        assignedClassroomIds: [classroomId]
      })
    );
    await organizationRef.collection("members").doc(unrelatedVolunteer.uid).set(
      membership({
        organizationId,
        userId: unrelatedVolunteer.uid,
        roles: ["volunteer"],
        assignedClassroomIds: ["room-unrelated"]
      })
    );
    await organizationRef
      .collection("members")
      .doc(administrator.uid)
      .set(membership({ organizationId, userId: administrator.uid, roles: ["ministry_admin"] }));
    await organizationRef
      .collection("members")
      .doc(guardian.uid)
      .set(membership({ organizationId, userId: guardian.uid, roles: ["parent"] }));
    await organizationRef.collection("classrooms").doc(classroomId).set({
      name: "Synthetic Preschool Room",
      status: "active",
      maximumCapacity: 12
    });
    await organizationRef.collection("children").doc(childId).set({
      organizationId,
      preferredName: "Synthetic Child",
      activeClassroomId: classroomId,
      status: "active"
    });
    await organizationRef
      .collection("children")
      .doc(childId)
      .collection("access")
      .doc(guardian.uid)
      .set({
        status: "active",
        relationship: "parent",
        legalGuardian: true,
        recordViewAllowed: true,
        checkInAllowed: true,
        pickupAllowed: true,
        consentAllowed: true,
        emergencyContactAllowed: true,
        effectiveAt: null,
        expiresAt: null,
        permissionVersion: 1
      });
    await serviceRef.set({ name: "Synthetic Service", status: "open" });
    await serviceRef
      .collection("attendance")
      .doc(childId)
      .set(attendanceRecord({ organizationId, serviceInstanceId, childId, classroomId }));

    const createInput = {
      organizationId,
      serviceInstanceId,
      classroomId,
      childId,
      occurredAt: new Date(Date.now() - 60_000).toISOString(),
      category: "injury",
      severity: "moderate",
      description: "Synthetic child tripped near the activity table during the service.",
      actionsTaken: "Teacher followed the synthetic classroom response procedure.",
      followUpRequired: "Administrator review and guardian follow-up are required.",
      parentNotificationRecommended: false,
      idempotencyKey: incidentId
    };
    await expect(unrelatedVolunteer.call("createIncident", createInput)).rejects.toMatchObject({
      code: "functions/permission-denied"
    });
    await expect(teacher.call("createIncident", createInput)).resolves.toEqual({
      incidentId,
      status: "submitted",
      revision: 1,
      parentNotificationStatus: "pending",
      alreadySubmitted: false
    });
    await expect(teacher.call("createIncident", createInput)).resolves.toMatchObject({
      incidentId,
      alreadySubmitted: true
    });
    expect(
      (
        await organizationRef
          .collection("inbox")
          .doc(guardian.uid)
          .collection("items")
          .doc(`incident-${incidentId}`)
          .get()
      ).exists
    ).toBe(false);

    await expect(
      teacher.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        action: "start_review",
        note: "Teacher attempted restricted administrative review."
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });

    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        action: "start_review",
        note: "Administrator began the documented safeguarding review."
      })
    ).resolves.toMatchObject({ status: "under_review", revision: 2 });
    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 2,
        idempotencyKey: randomUUID(),
        action: "start_review",
        note: "A second review start must not overwrite the original reviewer."
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });

    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 1,
        idempotencyKey: randomUUID(),
        action: "amend",
        reason: "Stale synthetic amendment should not be accepted.",
        changes: { actionsTaken: "Stale synthetic change." }
      })
    ).rejects.toMatchObject({ code: "functions/aborted" });

    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 2,
        idempotencyKey: randomUUID(),
        action: "amend",
        reason: "Administrative review clarified the documented response.",
        changes: {
          actionsTaken: "Teacher followed the response procedure and documented the room check."
        }
      })
    ).resolves.toMatchObject({ status: "under_review", revision: 3 });

    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 3,
        idempotencyKey: randomUUID(),
        action: "resolve",
        resolution: "Administrator completed the safeguarding review and follow-up."
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });

    const noticeOperationId = randomUUID();
    const noticeInput = {
      organizationId,
      incidentId,
      expectedRevision: 3,
      idempotencyKey: noticeOperationId,
      action: "record_parent_notification",
      method: "in_app",
      note: "Administrator requested direct guardian follow-up through the secure inbox."
    };
    await expect(administrator.call("updateIncident", noticeInput)).resolves.toEqual({
      incidentId,
      status: "under_review",
      revision: 4,
      parentNotificationStatus: "notified",
      alreadyCompleted: false
    });
    await expect(administrator.call("updateIncident", noticeInput)).resolves.toMatchObject({
      revision: 4,
      alreadyCompleted: true
    });

    const neutralNotice = (
      await organizationRef
        .collection("inbox")
        .doc(guardian.uid)
        .collection("items")
        .doc(`incident-${incidentId}`)
        .get()
    ).data();
    expect(neutralNotice).toMatchObject({
      type: "incident_parent_notice",
      title: "Ministry follow-up available",
      body: "Please open Griggs Kids or contact ministry staff.",
      status: "unread"
    });
    expect(JSON.stringify(neutralNotice)).not.toContain("injury");
    expect(JSON.stringify(neutralNotice)).not.toContain("Synthetic Child");

    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId,
        expectedRevision: 4,
        idempotencyKey: randomUUID(),
        action: "resolve",
        resolution: "Administrator completed the safeguarding review and guardian follow-up."
      })
    ).resolves.toMatchObject({ status: "resolved", revision: 5 });
    expect(
      (await organizationRef.collection("incidents").doc(incidentId).collection("amendments").get())
        .size
    ).toBe(1);
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(5);

    await organizationRef.collection("members").doc(guardian.uid).update({ status: "revoked" });
    const noRecipientIncidentId = randomUUID();
    await expect(
      teacher.call("createIncident", {
        ...createInput,
        category: "medical",
        description: "Synthetic follow-up incident after the guardian membership was revoked.",
        idempotencyKey: noRecipientIncidentId
      })
    ).resolves.toMatchObject({
      incidentId: noRecipientIncidentId,
      parentNotificationStatus: "pending"
    });
    await administrator.call("updateIncident", {
      organizationId,
      incidentId: noRecipientIncidentId,
      expectedRevision: 1,
      idempotencyKey: randomUUID(),
      action: "start_review",
      note: "Administrator began review after the guardian membership was revoked."
    });
    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId: noRecipientIncidentId,
        expectedRevision: 2,
        idempotencyKey: randomUUID(),
        action: "record_parent_notification",
        method: "in_app",
        note: "Attempted a neutral notice after guardian membership revocation."
      })
    ).resolves.toMatchObject({
      revision: 3,
      parentNotificationStatus: "no_authorized_recipient"
    });
    expect(
      (
        await organizationRef
          .collection("inbox")
          .doc(guardian.uid)
          .collection("items")
          .doc(`incident-${noRecipientIncidentId}`)
          .get()
      ).exists
    ).toBe(false);
    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId: noRecipientIncidentId,
        expectedRevision: 3,
        idempotencyKey: randomUUID(),
        action: "resolve",
        resolution: "This must remain blocked until an alternate contact method is recorded."
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await administrator.call("updateIncident", {
      organizationId,
      incidentId: noRecipientIncidentId,
      expectedRevision: 3,
      idempotencyKey: randomUUID(),
      action: "record_parent_notification",
      method: "in_person",
      note: "Administrator documented an authorized in-person guardian contact."
    });
    await expect(
      administrator.call("updateIncident", {
        organizationId,
        incidentId: noRecipientIncidentId,
        expectedRevision: 4,
        idempotencyKey: randomUUID(),
        action: "resolve",
        resolution: "Administrator completed review after documented in-person contact."
      })
    ).resolves.toMatchObject({ status: "resolved", revision: 5 });
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(10);

    await expect(
      administrator.call("updateIncident", {
        organizationId: `unrelated-${organizationId}`,
        incidentId,
        expectedRevision: 5,
        idempotencyKey: randomUUID(),
        action: "resolve",
        resolution: "Cross-organization incident access must remain denied."
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
  });

  it("snapshots physical attendance and requires room-scoped emergency reconciliation", async () => {
    const organizationId = `org-emergency-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const roomA = "room-a";
    const roomB = "room-b";
    const emergencyId = randomUUID();
    const administrator = await createVerifiedClient("emergency-administrator");
    const secondAdministrator = await createVerifiedClient("emergency-second-administrator");
    const teacher = await createVerifiedClient("emergency-teacher");
    const volunteer = await createVerifiedClient("emergency-volunteer");
    const unrelatedVolunteer = await createVerifiedClient("emergency-unrelated");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef
      .collection("members")
      .doc(administrator.uid)
      .set(membership({ organizationId, userId: administrator.uid, roles: ["ministry_admin"] }));
    await organizationRef
      .collection("members")
      .doc(secondAdministrator.uid)
      .set(
        membership({
          organizationId,
          userId: secondAdministrator.uid,
          roles: ["organization_owner"]
        })
      );
    await organizationRef.collection("members").doc(teacher.uid).set(
      membership({
        organizationId,
        userId: teacher.uid,
        roles: ["teacher"],
        assignedClassroomIds: [roomA]
      })
    );
    await organizationRef.collection("members").doc(volunteer.uid).set(
      membership({
        organizationId,
        userId: volunteer.uid,
        roles: ["volunteer"],
        assignedClassroomIds: [roomB]
      })
    );
    await organizationRef.collection("members").doc(unrelatedVolunteer.uid).set(
      membership({
        organizationId,
        userId: unrelatedVolunteer.uid,
        roles: ["volunteer"],
        assignedClassroomIds: ["room-unrelated"]
      })
    );
    for (const [classroomId, name] of [
      [roomA, "Synthetic Preschool"],
      [roomB, "Synthetic Elementary"]
    ] as const) {
      await organizationRef.collection("classrooms").doc(classroomId).set({
        name,
        status: "active",
        maximumCapacity: 20
      });
    }
    for (const [childId, classroomId] of [
      ["child-a", roomA],
      ["child-b", roomB]
    ] as const) {
      await organizationRef.collection("children").doc(childId).set({
        organizationId,
        preferredName: `Synthetic ${childId}`,
        activeClassroomId: classroomId,
        status: "active"
      });
      await serviceRef
        .collection("attendance")
        .doc(childId)
        .set(attendanceRecord({ organizationId, serviceInstanceId, childId, classroomId }));
    }
    await serviceRef.set({ name: "Synthetic Emergency Service", status: "open" }, { merge: true });

    const activation = {
      organizationId,
      serviceInstanceId,
      kind: "evacuation",
      instructions: "Move to the documented synthetic outdoor assembly area.",
      idempotencyKey: emergencyId
    };
    await expect(teacher.call("activateEmergency", activation)).rejects.toMatchObject({
      code: "functions/permission-denied"
    });
    await expect(administrator.call("activateEmergency", activation)).resolves.toEqual({
      emergencyId,
      status: "active",
      revision: 1,
      childCount: 2,
      staffCount: 2,
      alreadyActivated: false
    });
    await expect(administrator.call("activateEmergency", activation)).resolves.toMatchObject({
      emergencyId,
      alreadyActivated: true
    });
    await expect(
      administrator.call("activateEmergency", {
        ...activation,
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await expect(
      administrator.call("transitionAttendance", {
        organizationId,
        serviceInstanceId,
        childId: "child-a",
        action: "request_pickup",
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });

    await expect(
      unrelatedVolunteer.call("reconcileEmergencySubject", {
        organizationId,
        emergencyId,
        subjectType: "child",
        subjectId: "child-a",
        classroomId: roomA,
        expectedRevision: 1,
        status: "accounted",
        note: "Unrelated room attempt must fail.",
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
    const childAOperation = randomUUID();
    const childAInput = {
      organizationId,
      emergencyId,
      subjectType: "child",
      subjectId: "child-a",
      classroomId: roomA,
      expectedRevision: 1,
      status: "accounted",
      note: "Teacher visually confirmed the child at the assembly area.",
      idempotencyKey: childAOperation
    };
    await expect(teacher.call("reconcileEmergencySubject", childAInput)).resolves.toMatchObject({
      subjectId: "child-a",
      status: "accounted",
      revision: 2,
      alreadyCompleted: false
    });
    await expect(teacher.call("reconcileEmergencySubject", childAInput)).resolves.toMatchObject({
      revision: 2,
      alreadyCompleted: true
    });
    await expect(
      teacher.call("reconcileEmergencySubject", {
        ...childAInput,
        status: "evacuated"
      })
    ).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(
      teacher.call("reconcileEmergencySubject", {
        ...childAInput,
        idempotencyKey: randomUUID(),
        status: "evacuated"
      })
    ).rejects.toMatchObject({ code: "functions/aborted" });
    await volunteer.call("reconcileEmergencySubject", {
      organizationId,
      emergencyId,
      subjectType: "child",
      subjectId: "child-b",
      classroomId: roomB,
      expectedRevision: 1,
      status: "evacuated",
      note: "Volunteer confirmed evacuation at the assembly area.",
      idempotencyKey: randomUUID()
    });

    const initialHeadcount = await teacher.call<{ revision: number }>("recordEmergencyHeadcount", {
      organizationId,
      emergencyId,
      classroomId: roomA,
      expectedRevision: 0,
      childCount: 1,
      staffCount: 1,
      note: "Initial room A assembly count.",
      idempotencyKey: randomUUID()
    });
    expect(initialHeadcount.revision).toBe(1);
    const simultaneousHeadcounts = await Promise.allSettled([
      teacher.call("recordEmergencyHeadcount", {
        organizationId,
        emergencyId,
        classroomId: roomA,
        expectedRevision: 1,
        childCount: 1,
        staffCount: 1,
        note: "First concurrent recount.",
        idempotencyKey: randomUUID()
      }),
      teacher.call("recordEmergencyHeadcount", {
        organizationId,
        emergencyId,
        classroomId: roomA,
        expectedRevision: 1,
        childCount: 1,
        staffCount: 1,
        note: "Second concurrent recount.",
        idempotencyKey: randomUUID()
      })
    ]);
    expect(simultaneousHeadcounts.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(simultaneousHeadcounts.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);

    await expect(
      administrator.call("updateEmergency", {
        organizationId,
        emergencyId,
        expectedRevision: 1,
        action: "resolve",
        offlineRecordsUsed: false,
        summary: "Attempted resolution before expected staff reconciliation.",
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await teacher.call("reconcileEmergencySubject", {
      organizationId,
      emergencyId,
      subjectType: "staff",
      subjectId: teacher.uid,
      classroomId: roomA,
      expectedRevision: 1,
      status: "evacuated",
      note: "Teacher confirmed at the assembly area.",
      idempotencyKey: randomUUID()
    });
    await volunteer.call("reconcileEmergencySubject", {
      organizationId,
      emergencyId,
      subjectType: "staff",
      subjectId: volunteer.uid,
      classroomId: roomB,
      expectedRevision: 1,
      status: "evacuated",
      note: "Volunteer confirmed at the assembly area.",
      idempotencyKey: randomUUID()
    });

    await expect(
      administrator.call("updateEmergency", {
        organizationId,
        emergencyId,
        expectedRevision: 1,
        action: "resolve",
        offlineRecordsUsed: true,
        summary: "Live roster reconciled; synthetic paper records also require second review.",
        idempotencyKey: randomUUID()
      })
    ).resolves.toMatchObject({ status: "reconciliation_pending", revision: 2 });
    await expect(
      administrator.call("updateEmergency", {
        organizationId,
        emergencyId,
        expectedRevision: 2,
        action: "complete_offline_reconciliation",
        summary: "Self-review must remain prohibited.",
        idempotencyKey: randomUUID()
      })
    ).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(
      secondAdministrator.call("updateEmergency", {
        organizationId,
        emergencyId,
        expectedRevision: 2,
        action: "complete_offline_reconciliation",
        summary: "Two administrators reconciled the paper log against the live snapshot.",
        idempotencyKey: randomUUID()
      })
    ).resolves.toMatchObject({ status: "resolved", revision: 3 });
    const resolvedEmergency = await organizationRef.collection("emergencies").doc(emergencyId).get();
    expect(resolvedEmergency.get("offlineReconciliationSubmittedBy")).toBe(administrator.uid);
    expect(resolvedEmergency.get("reconciliationReviewedBy")).toBe(secondAdministrator.uid);
    await expect(
      teacher.call("reconcileEmergencySubject", {
        ...childAInput,
        expectedRevision: 2,
        idempotencyKey: randomUUID(),
        status: "evacuated"
      })
    ).rejects.toMatchObject({ code: "functions/failed-precondition" });
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(9);
  });

  it("requires independent review and rejects a stale attendance correction", async () => {
    const organizationId = `org-correction-${randomUUID()}`;
    const serviceInstanceId = "service-1";
    const childId = "child-1";
    const classroomId = "room-1";
    const proposer = await createVerifiedClient("correction-proposer");
    const reviewer = await createVerifiedClient("correction-reviewer");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await organizationRef.set({ status: "active" });
    await organizationRef
      .collection("members")
      .doc(proposer.uid)
      .set(membership({ organizationId, userId: proposer.uid, roles: ["ministry_admin"] }));
    await organizationRef
      .collection("members")
      .doc(reviewer.uid)
      .set(membership({ organizationId, userId: reviewer.uid, roles: ["organization_owner"] }));
    await organizationRef.collection("classrooms").doc(classroomId).set({
      status: "active",
      maximumCapacity: 12
    });
    await serviceRef.set({ status: "closed" });
    await serviceRef
      .collection("attendance")
      .doc(childId)
      .set(
        attendanceRecord({
          organizationId,
          serviceInstanceId,
          childId,
          classroomId,
          state: "present"
        })
      );

    const correctionId = randomUUID();
    const staleCorrectionId = randomUUID();
    const proposal = {
      organizationId,
      serviceInstanceId,
      childId,
      expectedRevision: 1,
      correctedState: "no_show",
      correctedClassroomId: null,
      effectiveAt: "2026-11-30T10:15:00-05:00",
      reason: "Synthetic roster reconciliation confirmed the child was never handed off."
    };
    await expect(
      proposer.call("proposeAttendanceCorrection", {
        ...proposal,
        idempotencyKey: correctionId
      })
    ).resolves.toEqual({ correctionId, status: "pending", alreadySubmitted: false });
    await expect(
      reviewer.call("proposeAttendanceCorrection", {
        ...proposal,
        idempotencyKey: correctionId
      })
    ).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(
      proposer.call("proposeAttendanceCorrection", {
        ...proposal,
        idempotencyKey: staleCorrectionId
      })
    ).resolves.toEqual({
      correctionId: staleCorrectionId,
      status: "pending",
      alreadySubmitted: false
    });

    const review = {
      organizationId,
      serviceInstanceId,
      correctionId,
      decision: "approve",
      reason: "Independent review confirmed the reconciliation evidence and expected revision.",
      idempotencyKey: randomUUID()
    };
    await expect(proposer.call("reviewAttendanceCorrection", review)).rejects.toMatchObject({
      code: "functions/permission-denied"
    });
    await expect(reviewer.call("reviewAttendanceCorrection", review)).resolves.toEqual({
      correctionId,
      status: "approved",
      alreadyReviewed: false,
      revision: 2
    });
    await expect(reviewer.call("reviewAttendanceCorrection", review)).resolves.toEqual({
      correctionId,
      status: "approved",
      alreadyReviewed: true,
      revision: 2
    });
    await expect(
      reviewer.call("reviewAttendanceCorrection", {
        ...review,
        correctionId: staleCorrectionId
      })
    ).rejects.toMatchObject({ code: "functions/already-exists" });

    const correctedAttendance = await serviceRef.collection("attendance").doc(childId).get();
    expect(correctedAttendance.data()).toMatchObject({
      state: "no_show",
      classroomId: null,
      revision: 2,
      lastCorrectionId: correctionId,
      correctionCount: 1
    });
    expect(correctedAttendance.get("presentAt")).toBeNull();
    expect(
      (await serviceRef.collection("attendance").doc(childId).collection("history").get()).size
    ).toBe(1);
    expect((await organizationRef.collection("auditLogs").get()).size).toBe(3);
    expect(
      (
        await serviceRef
          .collection("attendanceCorrectionRequests")
          .doc(staleCorrectionId)
          .get()
      ).get("status")
    ).toBe("pending");
  });

  it("records ordinary classroom headcounts without changing attendance and blocks unsafe closure", async () => {
    const organizationId = `org-headcount-${randomUUID()}`;
    const serviceInstanceId = "service-headcount";
    const classroomId = "room-headcount";
    const childId = "child-headcount";
    const owner = await createVerifiedClient("headcount-owner");
    const teacher = await createVerifiedClient("headcount-teacher");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(teacher.uid).set(membership({ organizationId, userId: teacher.uid, roles: ["teacher"], assignedClassroomIds: [classroomId] })),
      organizationRef.collection("classrooms").doc(classroomId).set({ organizationId, name: "Headcount Room", status: "active", maximumCapacity: 12 }),
      organizationRef.collection("children").doc(childId).set({ organizationId, preferredName: "Headcount Child", status: "active" }),
      serviceRef.set({ organizationId, name: "Headcount Service", status: "open" }),
      serviceRef.collection("attendance").doc(childId).set(attendanceRecord({ organizationId, serviceInstanceId, childId, classroomId }))
    ]);
    const headcountKey = randomUUID();
    await expect(teacher.call<{ status: string; discrepancy: boolean }>("recordClassroomHeadcount", { organizationId, serviceInstanceId, classroomId, expectedRevision: 0, observedChildIds: [childId], unexpectedChildIds: [], note: "All present children physically counted.", idempotencyKey: headcountKey })).resolves.toMatchObject({ status: "resolved", discrepancy: false });
    await expect(teacher.call("recordClassroomHeadcount", { organizationId, serviceInstanceId, classroomId, expectedRevision: 0, observedChildIds: [], unexpectedChildIds: [childId], note: "A conflicting replay must not reuse the prior outcome.", idempotencyKey: headcountKey })).rejects.toMatchObject({ code: "functions/already-exists" });
    expect((await serviceRef.collection("attendance").doc(childId).get()).get("state")).toBe("present");
    const snapshot = await owner.call<{ counts: { present: number }; rooms: Array<{ id: string; revision: number }> }>("getOperationalSnapshot", { organizationId, serviceInstanceId });
    expect(snapshot.counts.present).toBe(1);
    expect(snapshot.rooms.find((room) => room.id === classroomId)?.revision).toBe(1);
    await expect(teacher.call("recordClassroomHeadcount", { organizationId, serviceInstanceId, classroomId, expectedRevision: 1, observedChildIds: [], unexpectedChildIds: [], note: "A child could not be located during the recount.", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "submitted", discrepancy: true });
    await expect(owner.call("closeServiceInstance", { organizationId, serviceInstanceId, idempotencyKey: randomUUID(), reason: "Closure must wait for headcount reconciliation." })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await expect(owner.call("reconcileClassroomHeadcount", { organizationId, serviceInstanceId, classroomId, expectedRevision: 2, resolution: "resolved", note: "Independent administrator confirmed the child was safely accounted for.", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "resolved" });
    await serviceRef.collection("attendance").doc(childId).update({ state: "checked_out" });
    await expect(owner.call("closeServiceInstance", { organizationId, serviceInstanceId, idempotencyKey: randomUUID(), reason: "All children released and classroom reconciliation completed." })).resolves.toMatchObject({ status: "closed" });
  });

  it("applies only supported family changes and keeps specialized safeguarding changes blocked", async () => {
    const organizationId = `org-family-review-${randomUUID()}`;
    const owner = await createVerifiedClient("family-review-owner");
    const parent = await createVerifiedClient("family-review-parent");
    const childId = "child-family-review";
    const householdId = "household-family-review";
    const organizationRef = db.collection("organizations").doc(organizationId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] })),
      organizationRef.collection("households").doc(householdId).set({ organizationId, displayName: "Review Household", status: "active", revision: 1 }),
      organizationRef.collection("children").doc(childId).set({ organizationId, preferredName: "Original Name", status: "active", revision: 1, householdIds: [householdId] }),
      organizationRef.collection("children").doc(childId).collection("access").doc(parent.uid).set({ organizationId, userId: parent.uid, childId, status: "active", updateInfoAllowed: true, recordViewAllowed: true, permissionVersion: 1 })
    ]);
    const safeRequest = randomUUID();
    await parent.call("submitFamilyChangeRequest", { organizationId, childId, kind: "child_profile", reason: "The preferred name needs to match the family record.", proposedChanges: { preferredName: "Updated Name" }, idempotencyKey: safeRequest });
    await expect(owner.call("reviewFamilyChangeRequest", { organizationId, requestId: safeRequest, decision: "approve", reason: "Administrator verified the requested preferred name change.", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "approved" });
    expect((await organizationRef.collection("children").doc(childId).get()).get("preferredName")).toBe("Updated Name");
    const restrictedRequest = randomUUID();
    await parent.call("submitFamilyChangeRequest", { organizationId, childId, kind: "caregiver", reason: "A caregiver change needs administrative review.", proposedChanges: { caregiverUserId: "another-account" }, idempotencyKey: restrictedRequest });
    await expect(owner.call("reviewFamilyChangeRequest", { organizationId, requestId: restrictedRequest, decision: "approve", reason: "This must use the specialized caregiver authorization workflow.", idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/failed-precondition" });
  });

  it("enforces volunteer clearance, classroom scope, conflicts, idempotent publication, and substitute races", async () => {
    const organizationId = `org-volunteers-${randomUUID()}`;
    const serviceInstanceId = "service-volunteer-sunday";
    const classroomId = "room-volunteer";
    const owner = await createVerifiedClient("volunteer-owner");
    const volunteer = await createVerifiedClient("volunteer-primary");
    const substitute = await createVerifiedClient("volunteer-substitute");
    const unrelated = await createVerifiedClient("volunteer-unrelated");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const startsAt = Timestamp.fromDate(new Date("2027-01-04T15:00:00.000Z"));
    const endsAt = Timestamp.fromDate(new Date("2027-01-04T16:30:00.000Z"));
    const profile = (userId: string) => ({
      organizationId, userId, displayName: userId === volunteer.uid ? "Primary Synthetic Volunteer" : "Substitute Synthetic Volunteer", email: "synthetic@example.invalid", phone: "555-0100", status: "active", clearanceStatus: "current", clearanceExpiresAt: "2027-12-31T23:59:59.000Z", qualifications: [], training: [], recurringAvailability: [{ weekday: 1, startTime: "14:00", endTime: "18:00" }], unavailableDates: [], assignedClassroomIds: [classroomId], revision: 0
    });
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(volunteer.uid).set(membership({ organizationId, userId: volunteer.uid, roles: ["volunteer"], assignedClassroomIds: [classroomId] })),
      organizationRef.collection("members").doc(substitute.uid).set(membership({ organizationId, userId: substitute.uid, roles: ["volunteer"], assignedClassroomIds: [classroomId] })),
      organizationRef.collection("members").doc(unrelated.uid).set(membership({ organizationId, userId: unrelated.uid, roles: ["parent"] })),
      organizationRef.collection("volunteers").doc(volunteer.uid).set(profile(volunteer.uid)),
      organizationRef.collection("volunteers").doc(substitute.uid).set(profile(substitute.uid)),
      organizationRef.collection("classrooms").doc(classroomId).set({ organizationId, name: "Volunteer Room", status: "active", minimumStaffing: 1 }),
      organizationRef.collection("serviceInstances").doc(serviceInstanceId).set({ organizationId, name: "Synthetic Sunday Service", status: "scheduled", timeZone: "UTC", startsAt, configurationSnapshot: { classroomIds: [classroomId], durationMinutes: 90 } }),
      organizationRef.collection("serviceInstances").doc("service-volunteer-next").set({ organizationId, name: "Synthetic Next Sunday Service", status: "scheduled", timeZone: "UTC", startsAt: Timestamp.fromDate(new Date("2027-01-11T15:00:00.000Z")), configurationSnapshot: { classroomIds: [classroomId], durationMinutes: 90 } })
    ]);
    await expect(unrelated.call("getVolunteerOperations", { organizationId })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const assignmentInput = {
      organizationId, idempotencyKey: randomUUID(),
      assignment: { serviceInstanceId, classroomId, volunteerId: volunteer.uid, role: "Lead volunteer", status: "published" as const, serviceName: "Synthetic Sunday Service", classroomName: "Volunteer Room", serviceStartsAt: startsAt.toDate().toISOString(), serviceEndsAt: endsAt.toDate().toISOString(), attendanceStatus: "unrecorded" as const }
    };
    await expect(owner.call("saveVolunteerAssignment", assignmentInput)).resolves.toMatchObject({ status: "published", eligibilityWarning: null });
    await expect(owner.call("saveVolunteerAssignment", { ...assignmentInput, idempotencyKey: randomUUID(), assignment: { ...assignmentInput.assignment, status: "accepted" } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    await expect(owner.call("saveVolunteerScheduleTemplate", { organizationId, volunteerId: volunteer.uid, idempotencyKey: randomUUID(), template: { classroomId, role: "Lead volunteer", weekday: 1, startTime: "18:00", endTime: "17:00", startsOn: "2027-01-01", endsOn: null, status: "active" } })).rejects.toMatchObject({ code: "functions/invalid-argument" });
    const templateKey = randomUUID();
    await expect(owner.call("saveVolunteerScheduleTemplate", { organizationId, volunteerId: volunteer.uid, idempotencyKey: templateKey, template: { classroomId, role: "Lead volunteer", weekday: 1, startTime: "14:00", endTime: "18:00", startsOn: "2027-01-01", endsOn: null, status: "active" } })).resolves.toMatchObject({ alreadySaved: false });
    const generationKey = randomUUID();
    const generated = await owner.call<{ generated: number; existing: number; skipped: Array<{ reason: string }> }>("generateVolunteerSchedule", { organizationId, fromDate: "2027-01-01", toDate: "2027-01-18", idempotencyKey: generationKey });
    expect(generated.generated).toBe(1);
    expect(generated.skipped.some((item) => item.reason.includes("overlapping assignment"))).toBe(true);
    await expect(owner.call("generateVolunteerSchedule", { organizationId, fromDate: "2027-01-01", toDate: "2027-01-18", idempotencyKey: generationKey })).resolves.toEqual(generated);
    await expect(owner.call("generateVolunteerSchedule", { organizationId, fromDate: "2027-01-01", toDate: "2027-01-19", idempotencyKey: generationKey })).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(owner.call("saveVolunteerAssignment", { ...assignmentInput, assignment: { ...assignmentInput.assignment, role: "Changed role" } })).rejects.toMatchObject({ code: "functions/already-exists" });
    const operations = await owner.call<{ assignments: Array<{ id: string; revision: number }> }>("getVolunteerOperations", { organizationId });
    const assignmentId = operations.assignments[0]?.id;
    expect(assignmentId).toBeTruthy();
    await expect(volunteer.call("respondToVolunteerAssignment", { organizationId, assignmentId, expectedRevision: 1, response: "accept", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "accepted", revision: 2 });
    await expect(owner.call("saveVolunteerAssignment", { organizationId, idempotencyKey: randomUUID(), assignment: { ...assignmentInput.assignment, volunteerId: volunteer.uid, role: "Overlapping", status: "published", serviceName: "Synthetic Sunday Service", classroomName: "Volunteer Room", serviceStartsAt: startsAt.toDate().toISOString(), serviceEndsAt: endsAt.toDate().toISOString(), attendanceStatus: "unrecorded" } })).rejects.toMatchObject({ code: "functions/already-exists" });
    const substituteRequest = await volunteer.call<{ requestId: string }>("requestVolunteerSubstitute", { organizationId, assignmentId, idempotencyKey: randomUUID(), reason: "Synthetic volunteer needs a substitute." });
    await expect(substitute.call("acceptVolunteerSubstitute", { organizationId, requestId: substituteRequest.requestId, expectedRevision: 1, idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "accepted", assignmentId });
    await expect(volunteer.call("acceptVolunteerSubstitute", { organizationId, requestId: substituteRequest.requestId, expectedRevision: 1, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/aborted" });
    const updated = await organizationRef.collection("volunteerAssignments").doc(assignmentId!).get();
    expect(updated.data()).toMatchObject({ volunteerId: substitute.uid, status: "accepted" });
    await expect(owner.call("recordVolunteerAttendance", { organizationId, assignmentId, expectedRevision: 3, attendanceStatus: "attended", idempotencyKey: randomUUID() })).resolves.toMatchObject({ attendanceStatus: "attended", revision: 4 });
  });

  it("keeps community publication moderated and reactions/comments organization-scoped", async () => {
    const organizationId = `org-community-${randomUUID()}`;
    const owner = await createVerifiedClient("community-owner");
    const parent = await createVerifiedClient("community-parent");
    const organizationRef = db.collection("organizations").doc(organizationId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] })),
      organizationRef.collection("classrooms").doc("room-community").set({ organizationId, status: "active", name: "Synthetic Community Room" }),
      organizationRef.collection("children").doc("child-community").set({ organizationId, status: "active", classroomId: "room-community", householdIds: ["household-community"], preferredName: "Synthetic Community Child" }),
      organizationRef.collection("children").doc("child-community").collection("access").doc(parent.uid).set({ organizationId, userId: parent.uid, childId: "child-community", status: "active", recordViewAllowed: true, effectiveAt: null, expiresAt: null, permissionVersion: 1 })
    ]);
    const approved = await owner.call<{ postId: string; revision: number; status: string }>("createCommunityPost", { organizationId, idempotencyKey: randomUUID(), audience: "organization", classroomId: null, type: "announcement", title: "Synthetic welcome", body: "A synthetic approved ministry update.", allowComments: true, scheduledAt: null });
    expect(approved).toMatchObject({ status: "approved", revision: 1 });
    const parentFeed = await parent.call<{ posts: Array<{ post: { id: string } }>; preferences: { revision: number } }>("getCommunityFeed", { organizationId, limit: 10 });
    expect(parentFeed.posts.map((entry) => entry.post.id)).toContain(approved.postId);
    const classroomPost = await owner.call<{ postId: string }>("createCommunityPost", { organizationId, idempotencyKey: randomUUID(), audience: "classroom", classroomId: "room-community", type: "announcement", title: "Synthetic classroom update", body: "Only the explicitly authorized classroom family should receive this.", allowComments: true, scheduledAt: null });
    const classroomFeed = await parent.call<{ posts: Array<{ post: { id: string } }> }>("getCommunityFeed", { organizationId, limit: 10 });
    expect(classroomFeed.posts.map((entry) => entry.post.id)).toContain(classroomPost.postId);
    await organizationRef.collection("children").doc("child-community").collection("access").doc(parent.uid).update({ status: "revoked", permissionVersion: 2 });
    const revokedClassroomFeed = await parent.call<{ posts: Array<{ post: { id: string } }> }>("getCommunityFeed", { organizationId, limit: 10 });
    expect(revokedClassroomFeed.posts.map((entry) => entry.post.id)).not.toContain(classroomPost.postId);
    await expect(parent.call("addCommunityComment", { organizationId, postId: approved.postId, body: "Synthetic comment", idempotencyKey: randomUUID() })).resolves.toMatchObject({ alreadyAdded: false });
    await expect(parent.call("reactToCommunityPost", { organizationId, postId: approved.postId, reaction: "like", idempotencyKey: randomUUID() })).resolves.toMatchObject({ active: true });
    await expect(parent.call("saveNotificationPreferences", { organizationId, expectedRevision: parentFeed.preferences.revision, idempotencyKey: randomUUID(), preferences: { inAppEnabled: false, pushEnabled: false, emailEnabled: true, quietHoursStart: null, quietHoursEnd: null } })).resolves.toMatchObject({ revision: 1 });
    const installationId = `synthetic-fid-${randomUUID()}`;
    const registrationInput = { organizationId, installationId, platform: "web", permission: "granted", idempotencyKey: randomUUID() };
    await expect(parent.call("registerNotificationDevice", registrationInput)).resolves.toMatchObject({ installationId, status: "active", alreadyRegistered: false });
    await expect(parent.call("registerNotificationDevice", registrationInput)).resolves.toMatchObject({ installationId, status: "active", alreadyRegistered: false });
    const notificationContext = await parent.call<{ devices: Array<{ installationId: string; status: string }> }>("getNotificationContext", { organizationId });
    expect(notificationContext.devices).toEqual([expect.objectContaining({ installationId, status: "active" })]);
    await expect(owner.call("unregisterNotificationDevice", { organizationId, installationId, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(parent.call("unregisterNotificationDevice", { organizationId, installationId, idempotencyKey: randomUUID() })).resolves.toMatchObject({ installationId, status: "revoked" });
    const notificationJobInput = { organizationId, idempotencyKey: randomUUID(), recipientUserIds: [owner.uid, parent.uid], category: "community", title: "Synthetic community update", body: "Review the authenticated community feed for details.", externalPreview: "You have a new ministry update.", channels: ["in_app", "fcm", "email"], deepLinkPath: "/community", scheduledAt: null };
    const notificationJob = await owner.call<{ jobId: string; status: string }>("createNotificationDeliveryJob", notificationJobInput);
    expect(notificationJob).toMatchObject({ status: "queued" });
    await expect(owner.call("createNotificationDeliveryJob", notificationJobInput)).resolves.toEqual(notificationJob);
    const processed = await owner.call<{ jobId: string; status: string; delivered: number; skipped: number; provider: string }>("processNotificationDeliveryJob", { organizationId, jobId: notificationJob.jobId, idempotencyKey: randomUUID() });
    expect(processed).toMatchObject({ jobId: notificationJob.jobId, status: "partially_failed", delivered: 3, skipped: 3, provider: "simulated" });
    const report = await owner.call<{ jobs: Array<{ id: string; status: string; lastResult: { delivered: number } | null }> }>("getNotificationDeliveryReport", { organizationId, limit: 10 });
    expect(report.jobs.find((job) => job.id === notificationJob.jobId)).toMatchObject({ status: "partially_failed", lastResult: { delivered: 3 } });
    await expect(parent.call("getNotificationDeliveryReport", { organizationId, limit: 10 })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const futureJob = await owner.call<{ jobId: string; status: string }>("createNotificationDeliveryJob", { ...notificationJobInput, idempotencyKey: randomUUID(), scheduledAt: "2099-01-01T12:00:00.000Z", channels: ["in_app"] });
    await expect(owner.call("processNotificationDeliveryJob", { organizationId, jobId: futureJob.jobId, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/failed-precondition" });
    await expect(owner.call("cancelNotificationDeliveryJob", { organizationId, jobId: futureJob.jobId, reason: "Synthetic test cancellation.", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "cancelled" });
    const pending = await parent.call<{ postId: string; status: string; revision: number }>("createCommunityPost", { organizationId, idempotencyKey: randomUUID(), audience: "organization", classroomId: null, type: "parent_post", title: "Synthetic parent post", body: "This must be reviewed.", allowComments: true, scheduledAt: null });
    expect(pending).toMatchObject({ status: "pending", revision: 1 });
    const ownerFeed = await owner.call<{ posts: Array<{ post: { id: string; status: string } }> }>("getCommunityFeed", { organizationId, limit: 10 });
    expect(ownerFeed.posts.find((entry) => entry.post.id === pending.postId)?.post.status).toBe("pending");
    await expect(owner.call("reviewCommunityPost", { organizationId, postId: pending.postId, expectedRevision: 1, decision: "approve", reason: "Synthetic moderation approval", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "approved", revision: 2 });
    await expect(parent.call("reviewCommunityPost", { organizationId, postId: approved.postId, expectedRevision: 1, decision: "archive", reason: "Not authorized", idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const poll = await owner.call<{ postId: string; status: string }>("createCommunityPost", { organizationId, idempotencyKey: randomUUID(), audience: "organization", classroomId: null, type: "poll", title: "Synthetic ministry poll", body: "Choose one synthetic option.", allowComments: false, scheduledAt: null, poll: { options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }], allowMultiple: false, resultsVisibility: "after_vote", closesAt: null } });
    expect(poll).toMatchObject({ status: "approved" });
    const pollFeed = await parent.call<{ posts: Array<{ post: { id: string }; poll: { options: Array<{ id: string }>; viewerHasVoted: boolean; results: Array<{ optionId: string; count: number }> } | null }> }>("getCommunityFeed", { organizationId, limit: 20 });
    const pollEntry = pollFeed.posts.find((entry) => entry.post.id === poll.postId);
    expect(pollEntry?.poll).toMatchObject({ viewerHasVoted: false, results: [] });
    await expect(parent.call("respondToCommunityPoll", { organizationId, postId: poll.postId, optionIds: ["yes"], idempotencyKey: randomUUID() })).resolves.toMatchObject({ optionIds: ["yes"] });
    const answeredFeed = await parent.call<{ posts: Array<{ post: { id: string }; poll: { viewerHasVoted: boolean; results: Array<{ optionId: string; count: number }> } | null }> }>("getCommunityFeed", { organizationId, limit: 20 });
    expect(answeredFeed.posts.find((entry) => entry.post.id === poll.postId)?.poll).toMatchObject({ viewerHasVoted: true, results: [{ optionId: "yes", count: 1 }, { optionId: "no", count: 0 }] });
    const resource = await owner.call<{ resourceId: string; status: string }>("saveCommunityResource", { organizationId, idempotencyKey: randomUUID(), title: "Synthetic family resource", description: "A safe external synthetic resource.", category: "Family support", externalUrl: "https://example.org/synthetic-resource", audience: "organization", classroomId: null, pinned: true, publish: true });
    expect(resource).toMatchObject({ status: "published" });
    const resourceFeed = await parent.call<{ resources: Array<{ id: string; title: string }> }>("getCommunityResources", { organizationId, limit: 20 });
    expect(resourceFeed.resources).toEqual([expect.objectContaining({ id: resource.resourceId, title: "Synthetic family resource" })]);
    await expect(parent.call("saveCommunityResource", { organizationId, idempotencyKey: randomUUID(), title: "Unauthorized resource", description: "Should not publish.", category: "Test", externalUrl: "https://example.org/unauthorized", audience: "organization", classroomId: null, pinned: false, publish: true })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(owner.call("reviewCommunityResource", { organizationId, resourceId: resource.resourceId, expectedRevision: 1, decision: "archive", reason: "Synthetic moderation archive.", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "archived" });
    expect((await parent.call<{ resources: Array<{ id: string }> }>("getCommunityResources", { organizationId, limit: 20 })).resources).toEqual([]);
    const scheduled = await owner.call<{ postId: string; status: string }>("createCommunityPost", { organizationId, idempotencyKey: randomUUID(), audience: "organization", classroomId: null, type: "announcement", title: "Synthetic scheduled post", body: "This is published by the server maintenance path.", allowComments: true, scheduledAt: "2027-01-01T12:00:00.000Z" });
    expect(scheduled.status).toBe("scheduled");
    expect(await publishDueCommunityPosts(Timestamp.fromDate(new Date("2027-01-01T12:01:00.000Z")), db)).toBe(1);
    expect(await publishDueCommunityPosts(Timestamp.fromDate(new Date("2027-01-01T12:02:00.000Z")), db)).toBe(0);
    const scheduledFeed = await owner.call<{ posts: Array<{ post: { id: string; status: string } }> }>("getCommunityFeed", { organizationId, limit: 10 });
    expect(scheduledFeed.posts.some((entry) => entry.post.id === scheduled.postId && entry.post.status === "approved")).toBe(true);
  }, 120_000);

  it("publishes immutable consent versions and accepts only consent-authorized parent responses", async () => {
    const organizationId = `org-forms-${randomUUID()}`;
    const owner = await createVerifiedClient("forms-owner");
    const parent = await createVerifiedClient("forms-parent");
    const restricted = await createVerifiedClient("forms-restricted");
    const householdId = "household-forms";
    const childId = "child-forms";
    const organizationRef = db.collection("organizations").doc(organizationId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] })),
      organizationRef.collection("members").doc(restricted.uid).set(membership({ organizationId, userId: restricted.uid, roles: ["parent"] })),
      organizationRef.collection("households").doc(householdId).set({ organizationId, displayName: "Synthetic Forms Household", status: "active" }),
      organizationRef.collection("households").doc(householdId).collection("access").doc(parent.uid).set({ status: "active", recordViewAllowed: true }),
      organizationRef.collection("children").doc(childId).set({ organizationId, preferredName: "Synthetic Forms Child", status: "active", householdIds: [householdId] }),
      organizationRef.collection("children").doc(childId).collection("access").doc(parent.uid).set({ organizationId, childId, status: "active", consentAllowed: true, recordViewAllowed: true, permissionVersion: 1, effectiveAt: null, expiresAt: null }),
      organizationRef.collection("children").doc(childId).collection("access").doc(restricted.uid).set({ organizationId, childId, status: "active", consentAllowed: false, recordViewAllowed: true, permissionVersion: 1, effectiveAt: null, expiresAt: null })
    ]);
    const fields = [
      { id: "ack", label: "I acknowledge the synthetic policy.", type: "acknowledgment", required: true, helpText: "Synthetic test wording." },
      { id: "notes", label: "Notes", type: "long_text", required: false, helpText: "Optional." }
    ];
    const saved = await owner.call<{ formId: string; versionId: string; revision: number }>("saveFormVersion", { organizationId, idempotencyKey: randomUUID(), form: { title: "Synthetic consent", description: "Synthetic versioned consent form.", audience: "parent", subject: "child", fields, publish: true, consentCategory: "photography", renewalIntervalDays: 365 } });
    const context = await parent.call<{ forms: Array<{ formId: string; versionId: string }>; targets: { children: Array<{ id: string }> } }>("getFormsContext", { organizationId });
    expect(context.forms).toEqual([{ organizationId, formId: saved.formId, versionId: saved.versionId, title: "Synthetic consent", description: "Synthetic versioned consent form.", audience: "parent", subject: "child", fields, status: "published", revision: 1, publishedAt: expect.any(String), consentCategory: "photography", renewalIntervalDays: 365 }]);
    expect(context.targets.children).toEqual([{ id: childId, preferredName: "Synthetic Forms Child" }]);
    const responseInput = { organizationId, formId: saved.formId, versionId: saved.versionId, householdId: null, childId, answers: { ack: true, notes: "Synthetic response" }, idempotencyKey: randomUUID() };
    const submitted = await parent.call<{ responseId: string; status: string; alreadySubmitted: boolean }>("submitFormResponse", responseInput);
    expect(submitted).toMatchObject({ status: "submitted", alreadySubmitted: false });
    await expect(parent.call("submitFormResponse", responseInput)).resolves.toMatchObject({ status: "submitted", alreadySubmitted: false });
    const ownerContext = await owner.call<{ responses: Array<{ formTitle: string; targetLabel: string; respondentUserId: string; answers: Record<string, unknown> }> }>("getFormsContext", { organizationId });
    expect(ownerContext.responses).toEqual([expect.objectContaining({ formTitle: "Synthetic consent", targetLabel: "Synthetic Forms Child", respondentUserId: parent.uid, answers: responseInput.answers })]);
    expect(context).not.toHaveProperty("responses.0.answers");
    await expect(parent.call("revokeFormConsent", { organizationId, responseId: submitted.responseId, reason: "Synthetic family preference changed", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "revoked", alreadyRevoked: false });
    const revokedContext = await parent.call<{ responses: Array<{ id: string; consentStatus: string; answers?: unknown }> }>("getFormsContext", { organizationId });
    expect(revokedContext.responses).toEqual([expect.objectContaining({ id: submitted.responseId, consentStatus: "revoked" })]);
    const renewed = await parent.call<{ responseId: string; status: string; alreadySubmitted: boolean }>("submitFormResponse", { ...responseInput, idempotencyKey: randomUUID() });
    expect(renewed).toMatchObject({ status: "submitted", alreadySubmitted: false });
    expect(renewed.responseId).not.toBe(submitted.responseId);
    await organizationRef.collection("formResponses").doc(renewed.responseId).update({ consentExpiresAt: Timestamp.fromMillis(Date.now() - 1) });
    const expiredContext = await parent.call<{ responses: Array<{ id: string; consentStatus: string }> }>("getFormsContext", { organizationId });
    expect(expiredContext.responses).toEqual(expect.arrayContaining([expect.objectContaining({ id: renewed.responseId, consentStatus: "expired" })]));
    const renewedAfterExpiry = await parent.call<{ responseId: string; status: string }>("submitFormResponse", { ...responseInput, idempotencyKey: randomUUID() });
    expect(renewedAfterExpiry).toMatchObject({ status: "submitted" });
    expect(renewedAfterExpiry.responseId).not.toBe(renewed.responseId);
    await expect(restricted.call("submitFormResponse", { ...responseInput, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(parent.call("submitFormResponse", { ...responseInput, answers: { ack: false, notes: "Changed" } })).rejects.toMatchObject({ code: "functions/already-exists" });
    const next = await owner.call<{ versionId: string; revision: number; status: string }>("saveFormVersion", { organizationId, formId: saved.formId, expectedRevision: 1, idempotencyKey: randomUUID(), form: { title: "Synthetic consent", description: "Updated synthetic wording.", audience: "parent", subject: "child", fields, publish: false } });
    expect(next).toMatchObject({ versionId: "v2", revision: 2, status: "draft" });
    expect((await organizationRef.collection("forms").doc(saved.formId).collection("versions").doc(saved.versionId).get()).exists).toBe(true);
  });

  it("processes community media through quarantine and blocks revoked photography consent", async () => {
    const organizationId = `org-media-${randomUUID()}`;
    const owner = await createVerifiedClient("media-owner");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const childId = "child-media";
    const postId = "post-media";
    const responseId = "response-media";
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("children").doc(childId).set({ organizationId, status: "active", preferredName: "Synthetic Media Child", classroomId: "room-media" }),
      organizationRef.collection("forms").doc("form-photo").collection("versions").doc("v1").set({ organizationId, formId: "form-photo", versionId: "v1", status: "published", consentCategory: "photography" }),
      organizationRef.collection("formResponses").doc(responseId).set({ organizationId, formId: "form-photo", versionId: "v1", childId, respondentUserId: owner.uid, consentStatus: "active", consentExpiresAt: null }),
      organizationRef.collection("communityPosts").doc(postId).set({ organizationId, authorId: owner.uid, status: "approved", audience: "organization", classroomId: null, revision: 1 })
    ]);
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4z8AAAAMBAQCc479ZAAAAAElFTkSuQmCC";
    const upload = await owner.call<{ mediaId: string; status: string; storagePath: string; thumbnailPath: string }>("uploadCommunityMedia", { organizationId, postId, childId, idempotencyKey: randomUUID(), contentType: "image/png", fileName: "synthetic-photo.png", dataBase64: png });
    expect(upload).toMatchObject({ status: "ready", storagePath: expect.stringContaining("processed.webp"), thumbnailPath: expect.stringContaining("thumbnail.webp") });
    const media = await organizationRef.collection("communityMedia").doc(upload.mediaId).get();
    expect(media.data()).toMatchObject({ status: "ready", consentResponseId: responseId, sourcePath: expect.stringContaining("community-quarantine") });
    const [processedExists, sourceExists] = await Promise.all([
      getAdminStorage(adminApp).bucket("demo-griggs-kids-integration-test.appspot.com").file(upload.storagePath).exists(),
      getAdminStorage(adminApp).bucket("demo-griggs-kids-integration-test.appspot.com").file(media.get("sourcePath")).exists()
    ]);
    expect(processedExists[0]).toBe(true);
    expect(sourceExists[0]).toBe(false);
    await organizationRef.collection("formResponses").doc(responseId).update({ consentStatus: "revoked" });
    await expect(owner.call("uploadCommunityMedia", { organizationId, postId, childId, idempotencyKey: randomUUID(), contentType: "image/png", fileName: "synthetic-photo.png", dataBase64: png })).rejects.toMatchObject({ code: "functions/failed-precondition" });
  }, 120_000);

  it("records annual family verification, routes requested changes for review, and keeps completion scoped to a legal guardian", async () => {
    const organizationId = `org-family-verification-${randomUUID()}`;
    const owner = await createVerifiedClient("verification-owner");
    const guardian = await createVerifiedClient("verification-guardian");
    const unrelated = await createVerifiedClient("verification-unrelated");
    const householdId = "household-verification";
    const childId = "child-verification";
    const organizationRef = db.collection("organizations").doc(organizationId);
    await Promise.all([
      organizationRef.set({ status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(guardian.uid).set(membership({ organizationId, userId: guardian.uid, roles: ["parent"] })),
      organizationRef.collection("members").doc(unrelated.uid).set(membership({ organizationId, userId: unrelated.uid, roles: ["parent"] })),
      organizationRef.collection("households").doc(householdId).set({ organizationId, displayName: "Synthetic Verification Household", status: "active", revision: 2, primaryContact: { name: "Synthetic Guardian", email: "guardian@example.invalid", phone: "555-0100" }, communicationPreferences: { email: true, sms: false, phone: true } }),
      organizationRef.collection("households").doc(householdId).collection("access").doc(guardian.uid).set({ organizationId, userId: guardian.uid, status: "active", recordViewAllowed: true, permissionVersion: 3 }),
      organizationRef.collection("children").doc(childId).set({ organizationId, preferredName: "Synthetic Verification Child", status: "active", revision: 4, householdIds: [householdId] }),
      organizationRef.collection("children").doc(childId).collection("access").doc(guardian.uid).set({ organizationId, userId: guardian.uid, childId, status: "active", legalGuardian: true, recordViewAllowed: true, updateInfoAllowed: true, permissionVersion: 5, effectiveAt: null, expiresAt: null })
    ]);
    const before = await guardian.call<{ policy: { verificationIntervalDays: number }; targets: Array<{ id: string; status: string }>; viewer: { administrator: boolean } }>("getFamilyVerificationContext", { organizationId });
    expect(before.policy.verificationIntervalDays).toBe(365);
    expect(before.targets).toEqual(expect.arrayContaining([expect.objectContaining({ id: childId, status: "due" }), expect.objectContaining({ id: householdId, status: "due" })]));
    expect(before.viewer.administrator).toBe(false);
    await expect(unrelated.call("completeFamilyVerification", { organizationId, householdId, childIds: [childId], reviewedSections: ["contact", "emergency_contacts", "child_information", "medical_and_allergies", "existing_consents"], idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const completed = await guardian.call<{ verificationId: string; status: string; requestIds: string[] }>("completeFamilyVerification", {
      organizationId,
      householdId,
      childIds: [childId],
      reviewedSections: ["contact", "emergency_contacts", "child_information", "medical_and_allergies", "existing_consents"],
      contactChange: { householdId, proposedChanges: { primaryContact: { name: "Updated Synthetic Guardian", email: "updated@example.invalid", phone: "555-0101" } } },
      idempotencyKey: randomUUID()
    });
    expect(completed).toMatchObject({ status: "completed" });
    expect(completed.requestIds).toHaveLength(1);
    expect((await organizationRef.collection("familyVerifications").doc(completed.verificationId).get()).data()).toMatchObject({ reviewerUserId: guardian.uid, householdId, childIds: [childId], status: "completed" });
    expect((await organizationRef.collection("familyChangeRequests").doc(completed.requestIds[0]!).get()).data()).toMatchObject({ origin: "family_verification", status: "submitted", kind: "contact" });
    const after = await guardian.call<{ targets: Array<{ id: string; status: string }>; recent: Array<{ id: string }> }>("getFamilyVerificationContext", { organizationId });
    expect(after.targets).toEqual(expect.arrayContaining([expect.objectContaining({ id: childId, status: "current" }), expect.objectContaining({ id: householdId, status: "current" })]));
    await expect(owner.call("reviewFamilyChangeRequest", { organizationId, requestId: completed.requestIds[0], decision: "approve", reason: "Synthetic verification change reviewed", idempotencyKey: randomUUID() })).resolves.toMatchObject({ status: "approved" });
    expect((await organizationRef.collection("households").doc(householdId).get()).get("primaryContact")).toMatchObject({ name: "Updated Synthetic Guardian" });
  }, 120_000);

  it("returns bounded organization reports and audits idempotent aggregate exports", async () => {
    const organizationId = `org-reporting-${randomUUID()}`;
    const otherOrganizationId = `org-reporting-other-${randomUUID()}`;
    const serviceInstanceId = "service-reporting";
    const classroomId = "room-reporting";
    const owner = await createVerifiedClient("reporting-owner");
    const teacher = await createVerifiedClient("reporting-teacher");
    const organizationRef = db.collection("organizations").doc(organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
    const startsAt = Timestamp.fromDate(new Date("2026-12-07T15:00:00.000Z"));
    const exportKey = randomUUID();
    await Promise.all([
      organizationRef.set({ organizationId, status: "active", timeZone: "America/New_York", settings: { reporting: { absenceThresholdServices: 3 } } }),
      db.collection("organizations").doc(otherOrganizationId).set({ organizationId: otherOrganizationId, status: "active", timeZone: "UTC" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(teacher.uid).set(membership({ organizationId, userId: teacher.uid, roles: ["teacher"], assignedClassroomIds: [classroomId] })),
      organizationRef.collection("classrooms").doc(classroomId).set({ organizationId, name: "Synthetic Report Room", status: "active", minimumAgeMonths: 0, maximumAgeMonths: 120, eligibleGrades: ["K"], maximumCapacity: 12 }),
      organizationRef.collection("households").doc("household-reporting").set({ organizationId, status: "active", createdAt: startsAt }),
      organizationRef.collection("children").doc("child-reporting-present").set({ organizationId, status: "active", dateOfBirth: Timestamp.fromDate(new Date("2020-12-15T00:00:00.000Z")), householdIds: ["household-reporting"], activeClassroomId: classroomId, grade: "K" }),
      serviceRef.set({ organizationId, name: "Synthetic Report Service", status: "closed", startsAt, timeZone: "America/New_York" }),
      serviceRef.collection("attendance").doc("child-reporting-present").set(attendanceRecord({ organizationId, serviceInstanceId, childId: "child-reporting-present", classroomId, state: "present" })),
      serviceRef.collection("attendance").doc("child-reporting-out").set({ ...attendanceRecord({ organizationId, serviceInstanceId, childId: "child-reporting-out", classroomId, state: "present" }), state: "checked_out", checkedOutAt: startsAt }),
      organizationRef.collection("volunteerAssignments").doc("assignment-reporting").set({ organizationId, serviceInstanceId, status: "accepted", attendanceStatus: "attended" }),
      organizationRef.collection("forms").doc("form-reporting").set({ organizationId, status: "published" }),
      organizationRef.collection("formResponses").doc("response-reporting").set({ organizationId, status: "submitted", submittedAt: startsAt }),
      organizationRef.collection("communityPosts").doc("post-reporting").set({ organizationId, status: "approved", publishedAt: startsAt })
    ]);
    await expect(teacher.call("getReportingContext", { organizationId, fromDate: "2026-12-01", toDate: "2026-12-31" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const context = await owner.call<{ attendance: { serviceCount: number; physicalAttendance: number; completedReleases: number; services: Array<{ name: string }> }; volunteers: { attended: number }; engagement: { publishedForms: number; formResponses: number }; families: { activeChildren: number; newlyRegisteredHouseholds: number; firstTimeFamilies: number; returningFamilies: number; upcomingBirthdays: number }; historical: { serviceCount: number; recordedAbsences: number; childrenAtAbsenceThreshold: number; absenceThresholdServices: number }; aggregation: { status: string } }>("getReportingContext", { organizationId, fromDate: "2026-12-01", toDate: "2026-12-31" });
    expect(context).toMatchObject({ attendance: { serviceCount: 1, physicalAttendance: 2, completedReleases: 1 }, volunteers: { attended: 1 }, engagement: { publishedForms: 1, formResponses: 1 }, families: { activeChildren: 1, newlyRegisteredHouseholds: 1, firstTimeFamilies: 1, returningFamilies: 0, upcomingBirthdays: 1 }, historical: { serviceCount: 1, recordedAbsences: 0, childrenAtAbsenceThreshold: 0, absenceThresholdServices: 3 }, aggregation: { status: "not_scheduled" } });
    expect(await refreshReportingAggregateForOrganization(organizationId, new Date("2026-12-12T15:00:00.000Z"), db)).toBe(true);
    expect(await refreshReportingAggregateForOrganization(organizationId, new Date("2026-12-12T15:15:00.000Z"), db)).toBe(false);
    expect((await organizationRef.collection("reportingAggregates").doc("current").get()).get("source")).toBe("scheduled-maintenance");
    expect(context.attendance.services[0]?.name).toBe("Synthetic Report Service");
    const exported = await owner.call<{ fileName: string; content: string; alreadyExported: boolean }>("exportReport", { organizationId, fromDate: "2026-12-01", toDate: "2026-12-31", format: "csv", idempotencyKey: exportKey });
    expect(exported).toMatchObject({ fileName: "griggs-kids-report-2026-12-01-2026-12-31.csv", alreadyExported: false });
    expect(exported.content).toContain("Physical attendance records,2");
    expect(exported.content).not.toContain("child-reporting");
    const pdf = await owner.call<{ fileName: string; contentType: string; content: string }>("exportReport", { organizationId, fromDate: "2026-12-01", toDate: "2026-12-31", format: "pdf", idempotencyKey: randomUUID() });
    expect(pdf).toMatchObject({ fileName: "griggs-kids-report-2026-12-01-2026-12-31.pdf", contentType: "application/pdf" });
    expect(Buffer.from(pdf.content, "base64").subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    await expect(owner.call("exportReport", { organizationId, fromDate: "2026-12-01", toDate: "2026-12-30", format: "csv", idempotencyKey: exportKey })).rejects.toMatchObject({ code: "functions/already-exists" });
    await expect(owner.call("getReportingContext", { organizationId: otherOrganizationId, fromDate: "2026-12-01", toDate: "2026-12-31" })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const reportAudits = await organizationRef.collection("auditLogs").where("action", "==", "report_exported").get();
    expect(reportAudits.size).toBe(2);
    expect(reportAudits.docs.map((audit) => audit.get("format")).sort()).toEqual(["csv", "pdf"]);
  });

  it("previews synthetic migrations without creating access or imported family records", async () => {
    const organizationId = `org-migration-${randomUUID()}`;
    const owner = await createVerifiedClient("migration-owner");
    const parent = await createVerifiedClient("migration-parent");
    const organizationRef = db.collection("organizations").doc(organizationId);
    await Promise.all([
      organizationRef.set({ organizationId, status: "active" }),
      organizationRef.collection("members").doc(owner.uid).set(membership({ organizationId, userId: owner.uid, roles: ["organization_owner"] })),
      organizationRef.collection("members").doc(parent.uid).set(membership({ organizationId, userId: parent.uid, roles: ["parent"] }))
    ]);
    const migrationId = randomUUID();
    const rows = [
      { entity: "household", externalId: "SYNTH-HH-1", displayName: "Synthetic Migration Household" },
      { entity: "guardian", externalId: "SYNTH-G-1", householdExternalId: "SYNTH-HH-1", displayName: "Synthetic Guardian", relationship: "parent" },
      { entity: "child", externalId: "SYNTH-C-1", householdExternalId: "SYNTH-HH-1", guardianExternalId: "SYNTH-G-1", preferredName: "Synthetic Migrated Child", dateOfBirth: "2019-01-01", grade: "K" }
    ];
    await expect(parent.call("previewMigration", { organizationId, migrationId: randomUUID(), sourceType: "csv", sourceLabel: "SYNTHETIC rehearsal", rows })).rejects.toMatchObject({ code: "functions/permission-denied" });
    const preview = await owner.call<{ migrationId: string; status: string; revision: number; counts: { total: number; households: number; guardians: number; children: number }; errors: string[] }>("previewMigration", { organizationId, migrationId, sourceType: "csv", sourceLabel: "SYNTHETIC rehearsal", rows });
    expect(preview).toMatchObject({ migrationId, status: "previewed", revision: 1, counts: { total: 3, households: 1, guardians: 1, children: 1 }, errors: [] });
    await expect(owner.call("reviewMigration", { organizationId, migrationId, expectedRevision: 1, idempotencyKey: randomUUID(), decision: "approve_rehearsal", reason: "Synthetic rehearsal only; no real import is authorized." })).resolves.toMatchObject({ migrationId, status: "approved_for_rehearsal", revision: 2 });
    const firstBatchKey = randomUUID();
    await expect(owner.call("executeMigrationRehearsal", { organizationId, migrationId, expectedRevision: 1, idempotencyKey: randomUUID(), batchSize: 2 })).rejects.toMatchObject({ code: "functions/aborted" });
    await expect(owner.call("executeMigrationRehearsal", { organizationId, migrationId, expectedRevision: 2, idempotencyKey: firstBatchKey, batchSize: 2 })).resolves.toMatchObject({ migrationId, status: "rehearsal_in_progress", processed: 2, completed: 2, remaining: 1, revision: 3 });
    await expect(parent.call("getOperationStatus", { organizationId, command: "execute_migration_rehearsal", idempotencyKey: firstBatchKey })).rejects.toMatchObject({ code: "functions/permission-denied" });
    await expect(owner.call("getOperationStatus", { organizationId, command: "execute_migration_rehearsal", idempotencyKey: firstBatchKey })).resolves.toMatchObject({ status: "committed", command: "execute_migration_rehearsal", result: { completed: 2 } });
    await expect(owner.call("executeMigrationRehearsal", { organizationId, migrationId, expectedRevision: 3, idempotencyKey: randomUUID(), batchSize: 2 })).resolves.toMatchObject({ migrationId, status: "rehearsal_completed", processed: 1, completed: 3, remaining: 0, revision: 4 });
    const rollbackKey = randomUUID();
    await expect(owner.call("rollbackMigrationRehearsal", { organizationId, migrationId, expectedRevision: 4, idempotencyKey: rollbackKey, reason: "Synthetic compensating rollback rehearsal." })).resolves.toMatchObject({ migrationId, status: "rehearsal_rolled_back", compensatedRecords: 3, revision: 5 });
    expect((await organizationRef.collection("households").get()).empty).toBe(true);
    expect((await organizationRef.collection("children").get()).empty).toBe(true);
    expect((await organizationRef.collection("migrations").doc(migrationId).get()).get("stagedRows")).toHaveLength(3);
    expect((await organizationRef.collection("migrationRehearsalRecords").where("migrationId", "==", migrationId).get()).docs.every((record) => record.get("status") === "rolled_back")).toBe(true);
  });
});
