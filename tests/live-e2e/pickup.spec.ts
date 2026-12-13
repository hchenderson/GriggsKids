import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const projectId = "demo-griggs-kids-integration-test";
const organizationId = "synthetic-browser-org";
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const admin = initializeApp({ projectId }, "synthetic-browser-tests");
const db = getFirestore(admin);
const auth = getAuth(admin);
const org = db.collection("organizations").doc(organizationId);
const service = org.collection("serviceInstances").doc("synthetic-service");
const child = org.collection("children").doc("synthetic-child");
let uid: string;
let email: string;
let password: string;

test.beforeEach(async () => {
  for (const endpoint of [
    `http://${firestoreEmulatorHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    `http://${authEmulatorHost}/emulator/v1/projects/${projectId}/accounts`
  ]) {
    const response = await fetch(endpoint, { method: "DELETE" });
    if (!response.ok) throw new Error("Unable to clear the synthetic emulator project.");
  }
  email = `synthetic-${randomUUID()}@example.invalid`;
  password = `Synthetic-only-${randomUUID()}`;
  uid = (await auth.createUser({ email, password, emailVerified: true })).uid;
  await Promise.all([
    org.set({ status: "active" }),
    org.collection("members").doc(uid).set({ organizationId, userId: uid, status: "active", roles: ["parent"], additionalPermissions: [], assignedClassroomIds: [], permissionVersion: 1 }),
    service.set({ name: "Synthetic Browser Service", status: "open" }),
    child.set({ status: "active", preferredName: "Synthetic Browser Child" }),
    child.collection("access").doc(uid).set({ organizationId, userId: uid, childId: child.id, status: "active", pickupAllowed: true, permissionVersion: 1, effectiveAt: null, expiresAt: null }),
    service.collection("attendance").doc(child.id).set({ organizationId, serviceInstanceId: service.id, childId: child.id, classroomId: "synthetic-room", state: "present", revision: 1, presentAt: Timestamp.now() })
  ]);
});

test.afterAll(async () => { await deleteApp(admin); });

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/pickup");
  await expect(page.getByText("Synthetic Browser Child", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue selected pickup pass" })).toBeEnabled();
}

const qr = (page: Page) => page.getByLabel("Secure scannable pickup credential", { exact: true });

test("connected modules do not expose the unfinished placeholder or unsafe controls", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Staging integration in progress" })).toBeVisible();
  await expect(page.getByText(/no check-in, arrival, checkout, notification, or printing action has been completed/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /confirm arrival|complete checkout|print label/i })).toHaveCount(0);
  for (const path of ["/community", "/volunteers", "/forms", "/reports"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Staging integration in progress" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /confirm arrival|complete checkout|print label/i })).toHaveCount(0);
  }
  await page.goto("/check-in");
  await expect(page.getByRole("heading", { name: "Staging integration in progress" })).toHaveCount(0);
  await expect(page.getByText("No assigned live check-in rooms are available for this account.", { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("connected classroom route exposes live roster integration without a staff grant", async ({ page }) => {
  await signIn(page);
  await page.goto("/classrooms");
  await expect(page.getByRole("heading", { name: "Staging integration in progress" })).toHaveCount(0);
  await expect(page.getByText("No assigned live classroom roster is available for this account.", { exact: true })).toBeVisible();
});

test("issues and replaces a real emulator pass, hides it offline, and signs out completely", async ({ page, context }, testInfo) => {
  await page.goto("/pickup");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Sign in");
  await expect(qr(page)).toHaveCount(0);
  await expect(page.getByText("Synthetic preview · actions disabled")).toHaveCount(0);
  await signIn(page);
  const issuance = page.waitForResponse((response) => response.url().endsWith("/issuePickupCredential") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Issue selected pickup pass" }).click();
  const result = await (await issuance).json() as { result: { credential: string; }; };
  await expect(qr(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh access" })).toBeEnabled();
  expect((await service.collection("pickupCredentials").get()).size).toBe(1);
  expect(await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))).not.toContain(result.result.credential);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env.GRIGGS_CAPTURE_SCREENSHOTS === "true") {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.screenshot({ path: `docs/screenshots/pickup-${testInfo.project.name}.png`, fullPage: true, scale: "css" });
  }

  await context.setOffline(true);
  await expect(qr(page)).toHaveCount(0);
  await expect(page.getByText(/Offline · pickup passes are hidden/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue selected pickup pass" })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Revoke and replace" })).toBeEnabled();
  await page.getByRole("button", { name: "Revoke and replace" }).click();
  await expect(qr(page)).toBeVisible();
  const credentials = await service.collection("pickupCredentials").get();
  expect(credentials.size).toBe(2);
  expect(credentials.docs.filter((credential) => credential.get("revokedAt") !== null)).toHaveLength(1);

  await page.getByRole("button", { name: /account menu/i }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/pickup");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Sign in");
  await expect(qr(page)).toHaveCount(0);
  await expect(page.getByText("Synthetic Browser Child", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Issue selected pickup pass" })).toBeDisabled();
});

test("revocation discards a late credential response rather than restoring private state", async ({ page }) => {
  await signIn(page);
  let finishResponse!: () => void;
  const heldResponse = new Promise<void>((resolve) => { finishResponse = resolve; });
  let backendFinished!: () => void;
  const backendResponse = new Promise<void>((resolve) => { backendFinished = resolve; });
  await page.route("**/issuePickupCredential", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    backendFinished();
    await heldResponse;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Issue selected pickup pass" }).click();
  await backendResponse;
  await org.collection("members").doc(uid).update({ status: "revoked" });
  await expect(page.getByText("Synthetic Browser Child", { exact: true })).toHaveCount(0);
  const delivered = page.waitForResponse((response) => response.url().endsWith("/issuePickupCredential") && response.request().method() === "POST");
  finishResponse();
  await (await delivered).finished();
  // Let the delivered response and React's queued render settle before asserting absence.
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(qr(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Issue selected pickup pass" })).toBeDisabled();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  expect((await service.collection("pickupCredentials").get()).size).toBe(1);
});
