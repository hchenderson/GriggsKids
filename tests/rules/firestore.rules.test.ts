import { readFileSync } from "node:fs";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  where
} from "firebase/firestore";
import { afterAll, afterEach, beforeAll, describe, it } from "vitest";

let environment: RulesTestEnvironment;

const member = {
  organizationId: "org-a",
  userId: "parent-1",
  roles: ["parent"],
  additionalPermissions: [],
  assignedClassroomIds: [],
  permissionVersion: 1,
  status: "active"
};

async function seed(): Promise<void> {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "organizations/org-a"), {
      status: "active",
      publicRegistration: true
    });
    await setDoc(doc(db, "organizations/org-b"), {
      status: "active",
      publicRegistration: true
    });
    await setDoc(doc(db, "organizations/org-a/members/parent-1"), member);
    await setDoc(doc(db, "organizations/org-a/members/admin-1"), {
      ...member,
      userId: "admin-1",
      roles: ["ministry_admin"]
    });
    await setDoc(doc(db, "organizations/org-a/members/teacher-1"), {
      ...member,
      userId: "teacher-1",
      roles: ["teacher"],
      assignedClassroomIds: ["room-a"]
    });
    await setDoc(doc(db, "organizations/org-a/members/volunteer-1"), {
      ...member,
      userId: "volunteer-1",
      roles: ["volunteer"],
      assignedClassroomIds: ["room-b"]
    });
    await setDoc(doc(db, "organizations/org-a/members/kiosk-1"), {
      ...member,
      userId: "kiosk-1",
      roles: ["kiosk"]
    });
    for (const [userId, role] of [["printer-1", "printing_agent"], ["owner-1", "organization_owner"], ["platform-1", "platform_admin"]]) {
      await setDoc(doc(db, `organizations/org-a/members/${userId}`), { ...member, userId, roles: [role] });
    }
    await setDoc(doc(db, "organizations/org-a/schedules/schedule-volunteer"), {
      organizationId: "org-a",
      volunteerId: "volunteer-1",
      classroomId: "room-b",
      status: "published"
    });
    await setDoc(doc(db, "organizations/org-a/schedules/schedule-other"), {
      organizationId: "org-a",
      volunteerId: "teacher-1",
      classroomId: "room-a",
      status: "published"
    });
    await setDoc(doc(db, "organizations/org-a/children/child-1"), {
      preferredName: "Sample Child",
      activeClassroomId: "room-a"
    });
    await setDoc(doc(db, "organizations/org-a/children/child-2"), {
      preferredName: "Second Sample",
      activeClassroomId: "room-b"
    });
    await setDoc(doc(db, "organizations/org-a/children/child-2/private/medical"), {
      summary: "Synthetic restricted record"
    });
    await setDoc(doc(db, "organizations/org-a/children/child-1/access/parent-1"), {
      status: "active",
      recordViewAllowed: true,
      checkInAllowed: true,
      pickupAllowed: true
    });
    await setDoc(doc(db, "organizations/org-a/serviceInstances/service-1"), {
      status: "open"
    });
    await setDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-1"), {
      childId: "child-1",
      state: "present",
      classroomId: "room-a"
    });
    await setDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-2"), {
      childId: "child-2",
      state: "present",
      classroomId: "room-b"
    });
    await setDoc(
      doc(
        db,
        "organizations/org-a/serviceInstances/service-1/attendanceCorrectionRequests/correction-1"
      ),
      {
        childId: "child-1",
        status: "pending"
      }
    );
    await setDoc(doc(db, "organizations/org-b/serviceInstances/service-1/attendance/child-2"), {
      childId: "child-2",
      state: "present"
    });
    await setDoc(doc(db, "organizations/org-a/registrationRequests/parent-1"), {
      status: "submitted"
    });
    await setDoc(doc(db, "organizations/org-a/households/household-1"), {
      displayName: "Synthetic Household"
    });
    await setDoc(doc(db, "organizations/org-a/inbox/rejected-1/items/decision-1"), {
      type: "registration_decision",
      title: "Registration update",
      status: "unread"
    });
    await setDoc(doc(db, "organizations/org-a/inbox/parent-1/items/assistance-request-1"), {
      type: "parent_assistance",
      title: "Classroom assistance requested",
      status: "unread"
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/approved-1"), {
      organizationId: "org-a",
      authorId: "admin-1",
      audience: "organization",
      status: "approved",
      allowComments: true
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/pending-1"), {
      organizationId: "org-a",
      authorId: "parent-1",
      audience: "organization",
      status: "pending",
      allowComments: true
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/classroom-1"), {
      organizationId: "org-a",
      authorId: "admin-1",
      audience: "classroom",
      classroomId: "room-a",
      status: "approved",
      allowComments: true
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/approved-1/comments/comment-1"), {
      status: "visible",
      body: "Synthetic comment"
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/approved-1/reactions/parent-1"), {
      reaction: "like"
    });
    await setDoc(doc(db, "organizations/org-a/notificationPreferences/parent-1"), {
      inAppEnabled: true
    });
    await setDoc(doc(db, "organizations/org-a/parentAssistanceRequests/request-1"), {
      childId: "child-1",
      classroomId: "room-a",
      recipientUserIds: ["parent-1"],
      status: "open"
    });
    await setDoc(doc(db, "organizations/org-a/parentAssistanceRequests/request-2"), {
      childId: "child-2",
      classroomId: "room-b",
      recipientUserIds: [],
      status: "open"
    });
    await setDoc(doc(db, "organizations/org-a/incidents/incident-1"), {
      organizationId: "org-a",
      classroomId: "room-a",
      childId: "child-1",
      status: "under_review",
      revision: 2
    });
    await setDoc(doc(db, "organizations/org-a/incidents/incident-1/amendments/amendment-1"), {
      organizationId: "org-a",
      incidentId: "incident-1",
      revision: 2,
      reason: "Synthetic administrative clarification"
    });
    await setDoc(doc(db, "organizations/org-b/incidents/incident-2"), {
      organizationId: "org-b",
      classroomId: "room-b",
      status: "submitted"
    });
    await setDoc(doc(db, "organizations/org-a/emergencies/emergency-1"), {
      organizationId: "org-a",
      serviceInstanceId: "service-1",
      status: "active",
      snapshotAt: Timestamp.now()
    });
    await setDoc(doc(db, "organizations/org-a/emergencies/emergency-1/children/child-1"), {
      organizationId: "org-a",
      emergencyId: "emergency-1",
      childId: "child-1",
      classroomId: "room-a",
      status: "unreconciled"
    });
    await setDoc(doc(db, "organizations/org-a/emergencies/emergency-1/children/child-2"), {
      organizationId: "org-a",
      emergencyId: "emergency-1",
      childId: "child-2",
      classroomId: "room-b",
      status: "unreconciled"
    });
    await setDoc(doc(db, "organizations/org-a/emergencies/emergency-1/headcounts/room-a"), {
      organizationId: "org-a",
      emergencyId: "emergency-1",
      classroomId: "room-a",
      revision: 1
    });
  });
}

describe("organization isolation rules", () => {
  beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: "griggs-kids-rules-test",
      firestore: { rules: readFileSync("firestore.rules", "utf8") }
    });
  });

  afterEach(async () => {
    await environment.clearFirestore();
  });

  afterAll(async () => {
    await environment.cleanup();
  });

  it("allows a verified guardian to read an explicitly authorized child and attendance", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(db, "organizations/org-a/children/child-1")));
    await assertSucceeds(
      getDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-1"))
    );
  });

  it("blocks cross-organization record access", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(
      getDoc(doc(db, "organizations/org-b/serviceInstances/service-1/attendance/child-2"))
    );
  });

  it("takes membership revocation into account without waiting for a token refresh", async () => {
    await seed();
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "organizations/org-a/members/parent-1"), {
        ...member,
        status: "revoked"
      });
    });
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-1")));
  });

  it("allows an applicant to read only their own request and never enumerate requests", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(db, "organizations/org-a/registrationRequests/parent-1")));
    await assertFails(getDocs(collection(db, "organizations/org-a/registrationRequests")));
  });

  it("rejects direct attendance writes even for an authorized guardian", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-1"), {
        state: "checked_out"
      })
    );
  });

  it("protects server-only pickup records and preserves authorized read-only release evidence", async () => {
    await seed();
    const paths = ["pickupCredentials", "pickupCredentialOwners", "pickupCredentialOperations", "pickupVerifications", "pickupReleases", "attendanceOperations"];
    await environment.withSecurityRulesDisabled(async (context) => {
      for (const path of paths) {
        await setDoc(doc(context.firestore(), `organizations/org-a/serviceInstances/service-1/${path}/synthetic-record`), { synthetic: true });
      }
    });
    for (const uid of ["parent-1", "teacher-1", "volunteer-1", "admin-1", "owner-1", "platform-1", "kiosk-1", "printer-1"]) {
      const db = environment.authenticatedContext(uid, { email_verified: true }).firestore();
      for (const path of paths) {
        const ref = doc(db, `organizations/org-a/serviceInstances/service-1/${path}/synthetic-record`);
        if (path === "pickupReleases" && ["admin-1", "owner-1"].includes(uid)) {
          await assertSucceeds(getDoc(ref));
        } else {
          await assertFails(getDoc(ref));
        }
        await assertFails(setDoc(ref, { consumedAt: null }));
        await assertFails(getDocs(collection(db, `organizations/org-b/serviceInstances/service-1/${path}`)));
      }
    }
  });

  it("restricts attendance-correction review records to administrators", async () => {
    await seed();
    const parentDb = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    const correctionPath =
      "organizations/org-a/serviceInstances/service-1/attendanceCorrectionRequests/correction-1";
    await assertFails(getDoc(doc(parentDb, correctionPath)));
    await assertSucceeds(getDoc(doc(adminDb, correctionPath)));
  });

  it("denies direct attendance-correction decisions even to administrators", async () => {
    await seed();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(
        doc(
          adminDb,
          "organizations/org-a/serviceInstances/service-1/attendanceCorrectionRequests/correction-1"
        ),
        { status: "approved" },
        { merge: true }
      )
    );
  });

  it("blocks a guardian from another family's child", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-2")));
  });

  it("allows only an explicit sensitive grant to read a child-private record", async () => {
    await seed();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    const privateRecord = doc(parentDb, "organizations/org-a/children/child-2/private/medical");
    await assertFails(getDoc(privateRecord));
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "organizations/org-a/children/child-2/access/parent-1"), {
        organizationId: "org-a", userId: "parent-1", childId: "child-2", status: "active", recordViewAllowed: true, sensitiveInfoAllowed: true,
        effectiveAt: null, expiresAt: null
      });
    });
    await assertSucceeds(getDoc(privateRecord));
  });

  it("limits classroom leaders to assigned classrooms", async () => {
    await seed();
    const db = environment
      .authenticatedContext("teacher-1", { email_verified: true })
      .firestore();
    // Staff receive child names through the server-authorized classroom projection;
    // the broad child document is no longer directly readable by classroom staff.
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-1")));
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-2")));
    await assertFails(
      getDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-2"))
    );
  });

  it("limits a volunteer roster access to their assigned classroom", async () => {
    await seed();
    const db = environment
      .authenticatedContext("volunteer-1", { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-1")));
    // Volunteers likewise use role-scoped projections and cannot read child profiles.
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-2")));
    await assertFails(
      getDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-1"))
    );
    await assertSucceeds(
      getDoc(doc(db, "organizations/org-a/serviceInstances/service-1/attendance/child-2"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "organizations/org-a/serviceInstances/service-1/attendance"),
          where("classroomId", "==", "room-b")
        )
      )
    );
    await assertFails(getDocs(collection(db, "organizations/org-a/children")));
    await assertFails(
      getDoc(doc(db, "organizations/org-a/children/child-2/private/medical"))
    );
  });

  it("limits schedule records to authorized scheduling staff and the assigned volunteer", async () => {
    await seed();
    const volunteerDb = environment.authenticatedContext("volunteer-1", { email_verified: true }).firestore();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(volunteerDb, "organizations/org-a/schedules/schedule-volunteer")));
    await assertFails(getDoc(doc(volunteerDb, "organizations/org-a/schedules/schedule-other")));
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/schedules/schedule-volunteer")));
    await assertFails(setDoc(doc(volunteerDb, "organizations/org-a/schedules/schedule-volunteer"), { status: "accepted" }, { merge: true }));
  });

  it("does not let an organization administrator cross organization boundaries", async () => {
    await seed();
    const db = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(
      getDoc(doc(db, "organizations/org-b/serviceInstances/service-1/attendance/child-2"))
    );
  });

  it("prevents a member from modifying their own roles", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(
        doc(db, "organizations/org-a/members/parent-1"),
        { ...member, roles: ["organization_owner"] },
        { merge: true }
      )
    );
  });

  it("security review: household reads require current explicit record access", async () => {
    await seed();
    const db = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    const path = "organizations/org-a/households/household-1/access/parent-1";
    for (const grant of [
      { status: "revoked", recordViewAllowed: true },
      { status: "active", recordViewAllowed: false },
      { status: "active", recordViewAllowed: true, expiresAt: Timestamp.fromMillis(Date.now() - 1000) },
      { status: "active", recordViewAllowed: true, effectiveAt: Timestamp.fromMillis(Date.now() + 600000) }
    ]) {
      await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), path), grant));
      await assertFails(getDoc(doc(db, "organizations/org-a/households/household-1")));
    }
    await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), path), { status: "active", recordViewAllowed: true }));
    await assertSucceeds(getDoc(doc(db, "organizations/org-a/households/household-1")));
  });

  it("security review: a past assistance recipient loses details when child authority is revoked", async () => {
    await seed();
    const db = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    const request = doc(db, "organizations/org-a/parentAssistanceRequests/request-1");
    await assertSucceeds(getDoc(request));
    await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), "organizations/org-a/children/child-1/access/parent-1"), { status: "revoked", recordViewAllowed: true, emergencyContactAllowed: true }));
    await assertFails(getDoc(request));
  });

  it("prevents a kiosk from enumerating household records", async () => {
    await seed();
    const db = environment
      .authenticatedContext("kiosk-1", { email_verified: true })
      .firestore();
    await assertFails(getDocs(collection(db, "organizations/org-a/households")));
  });

  it("denies an expired guardian access grant", async () => {
    await seed();
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "organizations/org-a/children/child-1/access/parent-1"),
        { expiresAt: Timestamp.fromMillis(Date.now() - 60_000) },
        { merge: true }
      );
    });
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(db, "organizations/org-a/children/child-1")));
  });

  it("allows a rejected applicant to read only their own decision inbox", async () => {
    await seed();
    const db = environment
      .authenticatedContext("rejected-1", { email_verified: true })
      .firestore();
    await assertSucceeds(
      getDoc(doc(db, "organizations/org-a/inbox/rejected-1/items/decision-1"))
    );
    await assertFails(
      getDoc(doc(db, "organizations/org-a/inbox/parent-1/items/decision-1"))
    );
  });

  it("allows a guardian to read only parent-assistance requests addressed to them", async () => {
    await seed();
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertSucceeds(
      getDoc(doc(db, "organizations/org-a/parentAssistanceRequests/request-1"))
    );
    await assertFails(
      getDoc(doc(db, "organizations/org-a/parentAssistanceRequests/request-2"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "organizations/org-a/parentAssistanceRequests"),
          where("recipientUserIds", "array-contains", "parent-1"),
          where("childId", "==", "child-1")
        )
      )
    );
    await assertFails(
      getDocs(collection(db, "organizations/org-a/parentAssistanceRequests"))
    );
  });

  it("limits classroom personnel to assistance requests in assigned rooms", async () => {
    await seed();
    const teacherDb = environment
      .authenticatedContext("teacher-1", { email_verified: true })
      .firestore();
    const volunteerDb = environment
      .authenticatedContext("volunteer-1", { email_verified: true })
      .firestore();
    await assertSucceeds(
      getDoc(doc(teacherDb, "organizations/org-a/parentAssistanceRequests/request-1"))
    );
    await assertFails(
      getDoc(doc(teacherDb, "organizations/org-a/parentAssistanceRequests/request-2"))
    );
    await assertSucceeds(
      getDoc(doc(volunteerDb, "organizations/org-a/parentAssistanceRequests/request-2"))
    );
    await assertFails(
      getDoc(doc(volunteerDb, "organizations/org-a/parentAssistanceRequests/request-1"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(volunteerDb, "organizations/org-a/parentAssistanceRequests"),
          where("classroomId", "==", "room-b")
        )
      )
    );
  });

  it("denies all direct parent-assistance writes", async () => {
    await seed();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(
        doc(adminDb, "organizations/org-a/parentAssistanceRequests/request-1"),
        { status: "resolved" },
        { merge: true }
      )
    );
  });

  it("revokes access to operational inbox items immediately", async () => {
    await seed();
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "organizations/org-a/members/parent-1"),
        { status: "revoked" },
        { merge: true }
      );
    });
    const db = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertFails(
      getDoc(doc(db, "organizations/org-a/inbox/parent-1/items/assistance-request-1"))
    );
  });

  it("restricts incident records and amendments to authorized administrators", async () => {
    await seed();
    const parentDb = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    const teacherDb = environment
      .authenticatedContext("teacher-1", { email_verified: true })
      .firestore();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/incidents/incident-1")));
    await assertFails(getDoc(doc(teacherDb, "organizations/org-a/incidents/incident-1")));
    await assertSucceeds(getDoc(doc(adminDb, "organizations/org-a/incidents/incident-1")));
    await assertSucceeds(
      getDoc(
        doc(
          adminDb,
          "organizations/org-a/incidents/incident-1/amendments/amendment-1"
        )
      )
    );
    await assertFails(getDoc(doc(adminDb, "organizations/org-b/incidents/incident-2")));
  });

  it("denies every direct incident and incident-operation write", async () => {
    await seed();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(
        doc(adminDb, "organizations/org-a/incidents/incident-1"),
        { status: "resolved" },
        { merge: true }
      )
    );
    await assertFails(
      setDoc(doc(adminDb, "organizations/org-a/incidentOperations/operation-1"), {
        action: "resolve"
      })
    );
  });

  it("limits emergency roster and headcount reads to assigned classrooms", async () => {
    await seed();
    const teacherDb = environment
      .authenticatedContext("teacher-1", { email_verified: true })
      .firestore();
    const volunteerDb = environment
      .authenticatedContext("volunteer-1", { email_verified: true })
      .firestore();
    const parentDb = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(teacherDb, "organizations/org-a/emergencies/emergency-1")));
    await assertSucceeds(
      getDoc(doc(teacherDb, "organizations/org-a/emergencies/emergency-1/children/child-1"))
    );
    await assertFails(
      getDoc(doc(teacherDb, "organizations/org-a/emergencies/emergency-1/children/child-2"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(teacherDb, "organizations/org-a/emergencies/emergency-1/children"),
          where("classroomId", "==", "room-a")
        )
      )
    );
    await assertSucceeds(
      getDoc(doc(volunteerDb, "organizations/org-a/emergencies/emergency-1/children/child-2"))
    );
    await assertSucceeds(
      getDoc(doc(teacherDb, "organizations/org-a/emergencies/emergency-1/headcounts/room-a"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(teacherDb, "organizations/org-a/emergencies/emergency-1/headcounts"),
          where("classroomId", "==", "room-a")
        )
      )
    );
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/emergencies/emergency-1")));
  });

  it("denies all direct emergency and reconciliation-operation writes", async () => {
    await seed();
    const adminDb = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(
        doc(adminDb, "organizations/org-a/emergencies/emergency-1"),
        { status: "resolved" },
        { merge: true }
      )
    );
    await assertFails(
      setDoc(
        doc(adminDb, "organizations/org-a/emergencies/emergency-1/operations/operation-1"),
        { command: "resolve" }
      )
    );
  });

  it("exposes approved community content and private preferences without allowing direct writes", async () => {
    await seed();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    const adminDb = environment.authenticatedContext("admin-1", { email_verified: true }).firestore();
    const teacherDb = environment.authenticatedContext("teacher-1", { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(parentDb, "organizations/org-a/communityPosts/approved-1")));
    await assertSucceeds(getDoc(doc(parentDb, "organizations/org-a/communityPosts/pending-1")));
    await assertSucceeds(getDoc(doc(parentDb, "organizations/org-a/communityPosts/approved-1/comments/comment-1")));
    await assertSucceeds(getDoc(doc(parentDb, "organizations/org-a/communityPosts/approved-1/reactions/parent-1")));
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/communityPosts/classroom-1")));
    await assertSucceeds(getDoc(doc(teacherDb, "organizations/org-a/communityPosts/classroom-1")));
    await assertSucceeds(getDoc(doc(parentDb, "organizations/org-a/notificationPreferences/parent-1")));
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/notificationPreferences/admin-1")));
    await assertFails(setDoc(doc(parentDb, "organizations/org-a/communityPosts/approved-1"), { status: "approved" }, { merge: true }));
    await assertSucceeds(getDoc(doc(adminDb, "organizations/org-a/communityPosts/pending-1")));
  });

  it("keeps form versions, responses, and operation records behind callable authorization", async () => {
    await seed();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    const adminDb = environment.authenticatedContext("admin-1", { email_verified: true }).firestore();
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/forms/form-1")));
    await assertFails(getDoc(doc(parentDb, "organizations/org-a/forms/form-1/versions/v1")));
    await assertFails(setDoc(doc(parentDb, "organizations/org-a/forms/form-1"), { status: "published" }, { merge: true }));
    await assertFails(setDoc(doc(adminDb, "organizations/org-a/formResponses/response-1"), { status: "submitted" }));
    await assertFails(setDoc(doc(adminDb, "organizations/org-a/formOperations/op-1"), { command: "submit_form_response" }));
  });

  it("keeps report projections, exports, and report operations behind callable authorization", async () => {
    await seed();
    const adminDb = environment.authenticatedContext("admin-1", { email_verified: true }).firestore();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    await assertFails(getDoc(doc(adminDb, "organizations/org-a/reportOperations/export-1")));
    await assertFails(setDoc(doc(adminDb, "organizations/org-a/reportOperations/export-1"), { command: "export_report" }));
    await assertFails(getDocs(collection(parentDb, "organizations/org-a/reportOperations")));
  });

  it("keeps migration previews and review operations behind callable authorization", async () => {
    await seed();
    const adminDb = environment.authenticatedContext("admin-1", { email_verified: true }).firestore();
    const parentDb = environment.authenticatedContext("parent-1", { email_verified: true }).firestore();
    await assertFails(getDoc(doc(adminDb, "organizations/org-a/migrations/migration-1")));
    await assertFails(setDoc(doc(adminDb, "organizations/org-a/migrationOperations/op-1"), { command: "review_migration" }));
    await assertFails(getDoc(doc(adminDb, "organizations/org-a/migrationRehearsalRecords/migration-1-0")));
    await assertFails(setDoc(doc(adminDb, "organizations/org-a/migrationRehearsalRecords/migration-1-0"), { authorizationGranted: true }));
    await assertFails(getDocs(collection(parentDb, "organizations/org-a/migrations")));
  });
});
