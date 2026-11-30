import { readFileSync } from "node:fs";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, collection } from "firebase/firestore";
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
    await setDoc(doc(db, "organizations/org-a/children/child-1"), {
      preferredName: "Sample Child"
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
      state: "present"
    });
    await setDoc(doc(db, "organizations/org-b/serviceInstances/service-1/attendance/child-2"), {
      childId: "child-2",
      state: "present"
    });
    await setDoc(doc(db, "organizations/org-a/registrationRequests/parent-1"), {
      status: "submitted"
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
});
