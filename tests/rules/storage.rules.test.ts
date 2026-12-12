import { readFileSync } from "node:fs";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, setDoc, Timestamp } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, afterEach, beforeAll, describe, it } from "vitest";

let environment: RulesTestEnvironment;

const activeParent = {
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
    await setDoc(doc(db, "organizations/org-a/members/parent-1"), activeParent);
    await setDoc(doc(db, "organizations/org-a/members/author-1"), {
      ...activeParent,
      userId: "author-1"
    });
    await setDoc(doc(db, "organizations/org-a/members/revoked-1"), {
      ...activeParent,
      userId: "revoked-1",
      status: "revoked"
    });
    await setDoc(doc(db, "organizations/org-a/members/admin-1"), {
      ...activeParent,
      userId: "admin-1",
      roles: ["ministry_admin"]
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/approved-post"), {
      status: "approved",
      authorId: "author-1"
    });
    await setDoc(doc(db, "organizations/org-a/communityPosts/pending-post"), {
      status: "pending_review",
      authorId: "author-1"
    });

    const storage = context.storage();
    const image = new Uint8Array([137, 80, 78, 71]);
    await uploadBytes(
      ref(storage, "organizations/org-a/community/approved-post/photo.png"),
      image,
      { contentType: "image/png" }
    );
    await uploadBytes(
      ref(storage, "organizations/org-a/community/pending-post/photo.png"),
      image,
      { contentType: "image/png" }
    );
    await uploadBytes(
      ref(storage, "organizations/org-a/branding/primary/synthetic-logo.webp"),
      image,
      { contentType: "image/webp" }
    );
  });
}

describe("private media storage rules", () => {
  beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: "griggs-kids-rules-test",
      firestore: { rules: readFileSync("firestore.rules", "utf8") },
      storage: { rules: readFileSync("storage.rules", "utf8") }
    });
  });

  afterEach(async () => {
    await environment.clearFirestore();
    await environment.clearStorage();
  });

  afterAll(async () => {
    await environment.cleanup();
  });

  it("allows active members to read approved community media", async () => {
    await seed();
    const storage = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .storage();
    await assertSucceeds(
      getBytes(ref(storage, "organizations/org-a/community/approved-post/photo.png"))
    );
  });

  it("allows an author, but not another parent, to read pending media", async () => {
    await seed();
    const authorStorage = environment
      .authenticatedContext("author-1", { email_verified: true })
      .storage();
    const parentStorage = environment
      .authenticatedContext("parent-1", { email_verified: true })
      .storage();
    const path = "organizations/org-a/community/pending-post/photo.png";
    await assertSucceeds(getBytes(ref(authorStorage, path)));
    await assertFails(getBytes(ref(parentStorage, path)));
  });

  it("immediately denies private media after membership revocation", async () => {
    await seed();
    const storage = environment
      .authenticatedContext("revoked-1", { email_verified: true })
      .storage();
    await assertFails(
      getBytes(ref(storage, "organizations/org-a/community/approved-post/photo.png"))
    );
  });

  it("allows active members to read branding assets and denies revoked members", async () => {
    await seed();
    const activeStorage = environment.authenticatedContext("parent-1", { email_verified: true }).storage();
    const revokedStorage = environment.authenticatedContext("revoked-1", { email_verified: true }).storage();
    const path = "organizations/org-a/branding/primary/synthetic-logo.webp";
    await assertSucceeds(getBytes(ref(activeStorage, path)));
    await assertFails(getBytes(ref(revokedStorage, path)));
  });

  it("requires community uploads to use the protected processing pipeline", async () => {
    await seed();
    const storage = environment
      .authenticatedContext("author-1", { email_verified: true })
      .storage();
    await assertFails(
      uploadBytes(
        ref(storage, "organizations/org-a/community/pending-post/new-photo.png"),
        new Uint8Array([137, 80, 78, 71]),
        { contentType: "image/png" }
      )
    );
  });

  it("prevents direct child profile uploads from bypassing metadata removal", async () => {
    await seed();
    const storage = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .storage();
    await assertFails(
      uploadBytes(
        ref(storage, "organizations/org-a/children/child-1/profile/photo.jpg"),
        new Uint8Array([255, 216, 255]),
        { contentType: "image/jpeg" }
      )
    );
  });

  it("requires an effective, unexpired guardian grant for private child photographs", async () => {
    await seed();
    const path = "organizations/org-a/children/child-1/profile/photo.jpg";
    const grantPath = "organizations/org-a/children/child-1/access/parent-1";
    await environment.withSecurityRulesDisabled(async (context) => {
      await uploadBytes(ref(context.storage(), path), new Uint8Array([255, 216, 255]), { contentType: "image/jpeg" });
      await setDoc(doc(context.firestore(), grantPath), {
        status: "active", recordViewAllowed: true,
        effectiveAt: Timestamp.fromMillis(Date.now() - 60_000), expiresAt: null
      });
    });
    const storage = environment.authenticatedContext("parent-1", { email_verified: true }).storage();
    await assertSucceeds(getBytes(ref(storage, path)));
    for (const change of [
      { effectiveAt: Timestamp.fromMillis(Date.now() + 3600_000), expiresAt: null },
      { effectiveAt: null, expiresAt: Timestamp.fromMillis(Date.now() - 60_000) },
      { effectiveAt: null, expiresAt: null, status: "revoked" }
    ]) {
      await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), grantPath), change, { merge: true });
      });
      await assertFails(getBytes(ref(storage, path)));
    }
  });

  it("rechecks the media projection and photography consent on every processed-image read", async () => {
    await seed();
    const path = "organizations/org-a/community/approved-post/media-1/processed.webp";
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "organizations/org-a/children/child-1"), { status: "active", classroomId: "room-1" });
      await setDoc(doc(context.firestore(), "organizations/org-a/children/child-1/access/parent-1"), { status: "active", recordViewAllowed: true, effectiveAt: null, expiresAt: null });
      await setDoc(doc(context.firestore(), "organizations/org-a/formResponses/response-1"), { consentStatus: "active", consentExpiresAt: null });
      await setDoc(doc(context.firestore(), "organizations/org-a/communityMedia/media-1"), { organizationId: "org-a", postId: "approved-post", childId: "child-1", consentResponseId: "response-1", status: "ready" });
      await uploadBytes(ref(context.storage(), path), new Uint8Array([1, 2, 3]), { contentType: "image/webp" });
    });
    const storage = environment.authenticatedContext("parent-1", { email_verified: true }).storage();
    await assertSucceeds(getBytes(ref(storage, path)));
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "organizations/org-a/formResponses/response-1"), { consentStatus: "revoked" }, { merge: true });
    });
    await assertFails(getBytes(ref(storage, path)));
  });

  it("keeps incident evidence uploads closed until the inspection pipeline exists", async () => {
    await seed();
    const storage = environment
      .authenticatedContext("admin-1", { email_verified: true })
      .storage();
    await assertFails(
      uploadBytes(
        ref(storage, "organizations/org-a/incidents/incident-1/evidence.pdf"),
        new Uint8Array([37, 80, 68, 70]),
        { contentType: "application/pdf" }
      )
    );
  });
});
