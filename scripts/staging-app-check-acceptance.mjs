import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

export const STAGING_PROJECT = "griggskids-abe36";
export const STAGING_URL = "https://griggskids--griggskids-abe36.us-east4.hosted.app";
export const FUNCTION_NAME = "getReportingContext";
export const FUNCTION_REGION = "us-central1";
export const CONFIRMATION = "I_UNDERSTAND_SYNTHETIC_STAGING_ONLY";

const appCheckHeader = "x-firebase-appcheck";
const businessMutationFunctions = new Set([
  "transitionAttendance", "transferAttendance", "issuePickupCredential", "replacePickupCredential",
  "verifyPickupCredential", "releaseChild", "recordClassroomHeadcount", "reconcileClassroomHeadcount",
  "activateEmergency", "recordEmergencyHeadcount", "proposeAttendanceCorrection", "reviewAttendanceCorrection",
  "reviewFamilyChangeRequest", "closeService", "respondToVolunteerAssignment", "acceptVolunteerSubstitute",
  "submitFormResponse", "revokeFormConsent", "executeMigrationRehearsal"
]);

function errorWithCode(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function parseArguments(argv) {
  const options = { mode: "all", browser: "chrome", cdpPort: null, confirm: process.env.STAGING_APP_CHECK_CONFIRM ?? "" };
  for (const argument of argv) {
    if (argument.startsWith("--mode=")) options.mode = argument.slice("--mode=".length);
    else if (argument.startsWith("--browser=")) options.browser = argument.slice("--browser=".length);
    else if (argument.startsWith("--cdp-port=")) options.cdpPort = Number(argument.slice("--cdp-port=".length));
    else if (argument.startsWith("--confirm=")) options.confirm = argument.slice("--confirm=".length);
    else throw errorWithCode("Only --mode, --browser, --cdp-port, and --confirm are supported.", "APP_CHECK_ARGUMENT_INVALID");
  }
  if (!["all", "valid", "missing", "invalid"].includes(options.mode)) {
    throw errorWithCode("The App Check test mode is not allowlisted.", "APP_CHECK_MODE_INVALID");
  }
  if (!["chrome", "chromium"].includes(options.browser)) {
    throw errorWithCode("The browser is not allowlisted.", "APP_CHECK_BROWSER_INVALID");
  }
  if (options.cdpPort !== null && (!Number.isInteger(options.cdpPort) || options.cdpPort < 1024 || options.cdpPort > 65535)) {
    throw errorWithCode("The CDP port is invalid.", "APP_CHECK_CDP_PORT_INVALID");
  }
  return options;
}

export function validateStagingExecution(env = process.env, options = {}) {
  if (options.confirm !== CONFIRMATION) {
    throw errorWithCode(`Set STAGING_APP_CHECK_CONFIRM=${CONFIRMATION} after reviewing the synthetic-only warning.`, "APP_CHECK_CONFIRMATION_REQUIRED");
  }
  if (env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" || env.FUNCTIONS_EMULATOR === "true" ||
    Object.keys(env).some((key) => key.endsWith("_EMULATOR_HOST"))) {
    throw errorWithCode("Emulator configuration is present; refusing deployed staging execution.", "APP_CHECK_EMULATOR_ENVIRONMENT");
  }
  return { project: STAGING_PROJECT, endpoint: `${STAGING_URL}/reports`, functionName: FUNCTION_NAME, region: FUNCTION_REGION };
}

export function classifyCallableResult({ mode, httpStatus, callableErrorStatus, authSessionVisible, matchedRequestCount, businessMutationCount, logValues }) {
  const expectedLogValue = mode === "valid" ? "VALID" : mode === "missing" ? "MISSING" : "INVALID";
  const serverRejected = httpStatus === 401 || callableErrorStatus === "UNAUTHENTICATED";
  const logConfirmed = logValues.includes(expectedLogValue);
  const safeBase = {
    mode,
    authSessionVisible,
    matchedRequestCount,
    httpStatus,
    callableErrorStatus,
    businessMutationCount,
    expectedLogValue,
    logValues
  };
  if (mode === "valid" && authSessionVisible && matchedRequestCount > 0 && httpStatus === 200 && !callableErrorStatus) {
    return { ...safeBase, classification: logConfirmed ? "app_check_validated" : "authenticated_callable_success_log_correlation_pending" };
  }
  if (mode !== "valid" && authSessionVisible && matchedRequestCount > 0 && serverRejected && businessMutationCount === 0) {
    return { ...safeBase, classification: logConfirmed ? "app_check_rejection_verified" : "app_check_rejection_log_correlation_pending" };
  }
  return { ...safeBase, classification: "inconclusive_requires_operator_review" };
}

function isTargetRequest(request) {
  try {
    const url = new URL(request.url());
    return url.protocol === "https:" && url.hostname === `${FUNCTION_REGION}-${STAGING_PROJECT}.cloudfunctions.net` && url.pathname === `/${FUNCTION_NAME}`;
  } catch {
    return false;
  }
}

function isBusinessMutationRequest(request) {
  if (request.method() !== "POST") return false;
  try {
    const url = new URL(request.url());
    return url.hostname === `${FUNCTION_REGION}-${STAGING_PROJECT}.cloudfunctions.net` && [...businessMutationFunctions].some(name => url.pathname === `/${name}`);
  } catch {
    return false;
  }
}

function hasHeader(headers, name) {
  return Object.keys(headers).some(key => key.toLowerCase() === name);
}

async function sanitizedResponse(response) {
  if (!response) return { httpStatus: null, callableErrorStatus: null };
  let callableErrorStatus = null;
  try {
    const body = await response.json();
    const status = body?.error?.status;
    if (typeof status === "string" && ["UNAUTHENTICATED", "PERMISSION_DENIED", "INVALID_ARGUMENT", "INTERNAL"].includes(status)) {
      callableErrorStatus = status;
    }
  } catch {
    // The body is intentionally never printed or retained.
  }
  return { httpStatus: response.status(), callableErrorStatus };
}

export function sanitizeVerificationLogs(payload) {
  if (!Array.isArray(payload)) return [];
  return payload.map(entry => {
    const app = entry?.jsonPayload?.verifications?.appCheck;
    return {
      timestamp: typeof entry?.timestamp === "string" ? entry.timestamp : null,
      severity: typeof entry?.severity === "string" ? entry.severity : null,
      functionName: typeof entry?.resource?.labels?.function_name === "string" ? entry.resource.labels.function_name : null,
      region: typeof entry?.resource?.labels?.region === "string" ? entry.resource.labels.region : null,
      appCheck: ["VALID", "INVALID", "MISSING"].includes(app) ? app : "OTHER"
    };
  });
}

export function readSanitizedVerificationLogs(from, to, env = process.env) {
  const filter = [
    `resource.type="cloud_function"`,
    `resource.labels.function_name="${FUNCTION_NAME}"`,
    `resource.labels.region="${FUNCTION_REGION}"`,
    `labels.firebase-log-type="callable-request-verification"`,
    `timestamp >= "${from}"`,
    `timestamp <= "${to}"`
  ].join("\n");
  const configuration = env.GRIGGS_GCLOUD_CONFIGURATION;
  if (!configuration) return { status: "unavailable", reason: "APP_CHECK_CONFIGURATION_REQUIRED", entries: [] };
  if (configuration && !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/.test(configuration)) {
    return { status: "unavailable", reason: "APP_CHECK_CONFIGURATION_INVALID", entries: [] };
  }
  const args = [];
  if (configuration) args.push("--configuration", configuration);
  args.push("logging", "read", filter, "--project", STAGING_PROJECT, "--limit", "50", "--format=json", "--quiet");
  const result = spawnSync("gcloud", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (result.error || result.status !== 0) return { status: "unavailable", reason: "APP_CHECK_LOG_QUERY_UNAVAILABLE", entries: [] };
  try {
    return { status: "available", entries: sanitizeVerificationLogs(JSON.parse(result.stdout)) };
  } catch {
    return { status: "unavailable", reason: "APP_CHECK_LOG_RESPONSE_INVALID", entries: [] };
  }
}

async function waitForOwnerSignIn(page) {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await readline.question("A staging browser is open. Sign in only through the browser UI with the synthetic account, then press Enter here. Never type a password, token, or credential into Terminal. ");
  } finally {
    readline.close();
  }
  await page.waitForURL(url => url.hostname === new URL(STAGING_URL).hostname && url.pathname !== "/sign-in", { timeout: 120_000 });
}

async function reserveLocalPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : null;
  await new Promise(resolve => server.close(resolve));
  if (!port) throw errorWithCode("Unable to allocate a local browser control port.", "APP_CHECK_BROWSER_PORT_UNAVAILABLE");
  return port;
}

export function chromeLaunchArguments({ port, userDataDir }) {
  return [
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    "--disable-extensions",
    "--disable-component-update",
    "--disable-popup-blocking",
    "--start-maximized",
    "--new-window",
    `${STAGING_URL}/sign-in`
  ];
}

async function launchVisibleChrome() {
  const port = await reserveLocalPort();
  const userDataDir = await mkdtemp(join(tmpdir(), "griggs-app-check-chrome-"));
  const executable = "/Applications/Google Chrome.app";
  const chromeProcess = spawn("/usr/bin/open", ["-na", executable, "--args", ...chromeLaunchArguments({ port, userDataDir })], {
    stdio: ["ignore", "ignore", "ignore"]
  });
  const deadline = Date.now() + 20_000;
  let browser;
  while (Date.now() < deadline) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      break;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  if (!browser) {
    chromeProcess.kill("SIGTERM");
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
    throw errorWithCode("Visible Chrome did not expose its local control endpoint.", "APP_CHECK_BROWSER_START_FAILED");
  }
  return { browser, chromeProcess, userDataDir };
}

async function assertAuthenticatedReports(page) {
  await page.goto(`${STAGING_URL}/reports`, { waitUntil: "domcontentloaded" });
  await page.getByText("SYNTHETIC Griggs Kids reporting", { exact: false }).waitFor({ state: "visible", timeout: 45_000 });
  return await page.getByRole("button", { name: /Your account menu/i }).isVisible().catch(() => false);
}

export async function runMode(page, mode, gcloudEnv) {
  const requestRecords = [];
  const mutationRequests = [];
  const requestListener = request => {
    if (isTargetRequest(request)) requestRecords.push({ authorizationPresent: hasHeader(request.headers(), "authorization") });
    if (isBusinessMutationRequest(request)) mutationRequests.push(request.url().split("/").pop());
  };
  page.on("request", requestListener);
  let routeHandler;
  if (mode !== "valid") {
    routeHandler = async route => {
      const headers = { ...route.request().headers() };
      if (mode === "missing") delete headers[appCheckHeader];
      else headers[appCheckHeader] = "invalid-synthetic-attestation";
      await route.continue({ headers });
    };
    await page.route(`**/${FUNCTION_NAME}`, routeHandler);
  }
  const startedAt = new Date().toISOString();
  try {
    const responsePromise = page.waitForResponse(response => isTargetRequest(response.request()), { timeout: 45_000 }).catch(() => null);
    await page.reload({ waitUntil: "domcontentloaded" });
    const response = await responsePromise;
    const responseData = await sanitizedResponse(response);
    const finishedAt = new Date().toISOString();
    const logs = readSanitizedVerificationLogs(startedAt, finishedAt, gcloudEnv);
    const authSessionVisible = await page.getByRole("button", { name: /Your account menu/i }).isVisible().catch(() => false);
    return classifyCallableResult({
      mode,
      ...responseData,
      authSessionVisible,
      matchedRequestCount: requestRecords.length,
      businessMutationCount: mutationRequests.length,
      logValues: logs.entries.map(entry => entry.appCheck)
    });
  } finally {
    page.removeListener("request", requestListener);
    if (routeHandler) await page.unroute(`**/${FUNCTION_NAME}`, routeHandler);
  }
}

export async function runStagingAcceptance(options, env = process.env) {
  validateStagingExecution(env, options);
  const attached = options.cdpPort !== null;
  const launched = attached ? { browser: await chromium.connectOverCDP(`http://127.0.0.1:${options.cdpPort}`), chromeProcess: null, userDataDir: null } : await launchVisibleChrome();
  const { browser } = launched;
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? await context.newPage();
  try {
    if (!attached) {
      await page.goto(`${STAGING_URL}/sign-in`, { waitUntil: "domcontentloaded" });
      await page.bringToFront();
      try {
        const cdp = await context.newCDPSession(page);
        const { windowId } = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
      } catch {
        // Window management is best-effort; the harness remains safe if the host disallows it.
      }
      await waitForOwnerSignIn(page);
    }
    if (!await assertAuthenticatedReports(page)) {
      throw errorWithCode("The synthetic authenticated session was not visible on the report page.", "APP_CHECK_AUTH_SESSION_UNAVAILABLE");
    }
    const results = [];
    if (["all", "valid"].includes(options.mode)) results.push(await runMode(page, "valid", env));
    if (["all", "missing"].includes(options.mode)) results.push(await runMode(page, "missing", env));
    if (["all", "invalid"].includes(options.mode)) results.push(await runMode(page, "invalid", env));
    return {
      project: STAGING_PROJECT,
      function: `${FUNCTION_REGION}/${FUNCTION_NAME}`,
      browser: options.browser,
      credentials: "manual browser entry only; not captured",
      tokenHandling: "Firebase client SDK only; no token read, printed, or persisted",
      results
    };
  } finally {
    if (!attached) {
      await browser.close().catch(() => undefined);
      launched.chromeProcess.kill("SIGTERM");
      await new Promise(resolve => setTimeout(resolve, 500));
      await rm(launched.userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
    } else {
      // Detach from an owner-controlled browser without closing that browser.
      browser._connection?.close?.();
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = parseArguments(process.argv.slice(2));
  runStagingAcceptance(options)
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => {
      console.error(JSON.stringify({ status: "stopped", code: error?.code ?? "APP_CHECK_HARNESS_FAILED", message: error?.message ?? "Safe staging verification failed." }));
      process.exitCode = 1;
    });
}
