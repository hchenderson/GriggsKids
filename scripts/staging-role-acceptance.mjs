import { chromium } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const STAGING_PROJECT = "griggskids-abe36";
export const STAGING_URL = "https://griggskids--griggskids-abe36.us-east4.hosted.app";
export const CONFIRMATION = "I_UNDERSTAND_SYNTHETIC_STAGING_ONLY";

export const rolePlans = Object.freeze({
  owner: { allowed: ["/dashboard", "/organization", "/staff", "/reports"], prohibited: ["/admin/debug", "/admin/raw-data"] },
  administrator: { allowed: ["/dashboard", "/families", "/attendance", "/reports"], prohibited: ["/organization/owner-only", "/admin/raw-data"] },
  teacher: { allowed: ["/dashboard", "/classrooms", "/attendance"], prohibited: ["/organization", "/families/all"] },
  volunteer: { allowed: ["/dashboard", "/volunteers", "/community"], prohibited: ["/organization", "/reports/identified"] },
  parent: { allowed: ["/dashboard", "/family", "/check-in", "/pickup"], prohibited: ["/organization", "/attendance/all"] },
  restricted: { allowed: ["/dashboard", "/family"], prohibited: ["/attendance/all", "/pickup/override"] },
  pending: { allowed: ["/dashboard", "/onboarding"], prohibited: ["/family", "/attendance"] },
  caregiver: { allowed: ["/dashboard", "/pickup"], prohibited: ["/family/history", "/organization"] },
});

export function parseArguments(argv = []) {
  const values = new Map();
  for (const value of argv) {
    if (!value.startsWith("--")) continue;
    const [key, ...rest] = value.slice(2).split("=");
    values.set(key, rest.join("=") || true);
  }
  return {
    role: values.get("role") || "owner",
    viewport: values.get("viewport") || "desktop",
    confirmation: values.get("confirm") || "",
    headed: !values.has("headless"),
  };
}

export function viewportSize(viewport) {
  const sizes = { desktop: { width: 1440, height: 1000 }, tablet: { width: 1024, height: 900 }, mobile: { width: 402, height: 844 } };
  if (!sizes[viewport]) throw new Error(`Viewport ${viewport} is not allowlisted.`);
  return sizes[viewport];
}

export function validateExecution(options) {
  if (!rolePlans[options.role]) throw new Error(`Role ${options.role} is not allowlisted.`);
  viewportSize(options.viewport);
  if (options.confirmation !== CONFIRMATION) throw new Error(`Explicit synthetic-only warning confirmation is required.`);
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" || Object.keys(process.env).some((key) => key.endsWith("_EMULATOR_HOST"))) {
    throw new Error("Emulator configuration is not permitted for deployed role acceptance.");
  }
  if (STAGING_PROJECT !== "griggskids-abe36" || !STAGING_URL.startsWith("https://")) throw new Error("Staging target validation failed.");
  return true;
}

async function waitForOwnerSignIn(page) {
  await page.goto(`${STAGING_URL}/sign-in`, { waitUntil: "domcontentloaded" });
  console.log("Manual action required: sign in to the synthetic role in the visible Chrome window. Do not paste credentials into Terminal or chat.");
  await page.getByRole("button", { name: /your account menu/i }).waitFor({ state: "visible", timeout: 300000 });
}

async function probeRoute(page, route) {
  const response = await page.goto(`${STAGING_URL}${route}`, { waitUntil: "domcontentloaded" });
  const status = response?.status() ?? 0;
  const redirectedToSignIn = page.url().includes("/sign-in");
  return { route, status, redirectedToSignIn };
}

export async function runRoleAcceptance(options) {
  validateExecution(options);
  const profile = await mkdtemp(join(tmpdir(), "griggs-staging-role-")).catch(() => undefined);
  const browser = await chromium.launch({ headless: !options.headed, args: options.headed ? ["--start-maximized", "--disable-sync", "--disable-extensions"] : [] });
  try {
    const context = await browser.newContext({ viewport: viewportSize(options.viewport), storageState: undefined });
    const page = await context.newPage();
    await waitForOwnerSignIn(page);
    const plan = rolePlans[options.role];
    const allowed = [];
    for (const route of plan.allowed) allowed.push(await probeRoute(page, route));
    const prohibited = [];
    for (const route of plan.prohibited) prohibited.push(await probeRoute(page, route));
    await page.getByRole("button", { name: /your account menu/i }).click();
    await page.getByRole("menuitem", { name: /sign out/i }).click();
    await page.waitForURL(/\/sign-in/);
    await page.goBack().catch(() => undefined);
    const privateContentRestored = await page.getByRole("button", { name: /your account menu/i }).count() > 0;
    return { role: options.role, viewport: options.viewport, project: STAGING_PROJECT, allowed, prohibited, sessionBoundary: { signOutCompleted: true, privateContentRestored } };
  } finally {
    await browser.close();
    if (profile) await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const options = parseArguments(process.argv.slice(2));
  runRoleAcceptance(options).then((result) => console.log(JSON.stringify(result))).catch((error) => { console.error(JSON.stringify({ code: "STAGING_ROLE_ACCEPTANCE_FAILED", message: error.message })); process.exitCode = 1; });
}
