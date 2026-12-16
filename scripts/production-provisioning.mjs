import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { productionResources } from "./production-provisioning-plan.mjs";

export const STAGING_PROJECT = "griggskids-abe36";
export const PRODUCTION_CONFIRMATION = "I_UNDERSTAND_PRODUCTION_PROVISIONING_IS_APPROVED";
export const APPROVAL_ENV = "GRIGGS_PRODUCTION_PROVISION_APPROVED";
export const STATE_FILE = ".griggs-production-provision-state.local.json";
export const PRODUCTION_PROJECT_PATTERN = /^griggskids-production(?:-[a-z0-9-]{2,25})?$/;
export const REVIEWED_COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

export const provisioningSteps = Object.freeze([
  { id: "project", purpose: "Create the separately owned production project", command: (p) => ["gcloud", ["projects", "create", p, "--name=Griggs Kids Production"]] },
  { id: "billing", purpose: "Link the explicitly approved billing account", command: (p, b) => ["gcloud", ["billing", "projects", "link", p, `--billing-account=${b}`, `--billing-project=${STAGING_PROJECT}`]] },
  { id: "budget", purpose: "Configure the approved $1 monthly project budget and alerts", command: (p, b) => ["gcloud", ["billing", "budgets", "create", `--billing-account=${b}`, "--display-name=Griggs Kids Production $1 Monthly Budget", "--budget-amount=1USD", `--filter-projects=projects/${p}`, "--calendar-period=month", "--threshold-rule=percent=0.25", "--threshold-rule=percent=0.50", "--threshold-rule=percent=0.75", "--threshold-rule=percent=1.0", `--billing-project=${STAGING_PROJECT}`]] },
  { id: "apis", purpose: "Enable only required Google APIs", command: (p) => ["gcloud", ["services", "enable", "firebase.googleapis.com", "firestore.googleapis.com", "cloudfunctions.googleapis.com", "run.googleapis.com", "storage.googleapis.com", "artifactregistry.googleapis.com", "cloudscheduler.googleapis.com", "logging.googleapis.com", "monitoring.googleapis.com", "secretmanager.googleapis.com", `--project=${p}`]] },
  { id: "firebase-backend", purpose: "Deploy rules, indexes, Storage rules, and Functions from reviewed source", command: (p) => ["firebase", ["deploy", "--project", p, "--only", "firestore:rules,firestore:indexes,storage,functions"]] },
  { id: "apphosting", purpose: "Create the approved App Hosting backend, then roll out the exact reviewed commit", command: (p, b, commit = "<REVIEWED_COMMIT>") => ["firebase", ["apphosting:rollouts:create", "griggskids-production", "--project", p, "--git-commit", commit]] },
  { id: "verification", purpose: "Run post-deployment health, source, isolation, and launch-control checks", command: (p) => ["node", ["scripts/production-postflight.mjs", `--project=${p}`, "--synthetic-only"]] }
]);

export function validateProvisioningRequest({ projectId, billingAccount, reviewedCommit = "", confirmation = "", execute = false, approval = "" } = {}) {
  if (projectId === STAGING_PROJECT) throw new Error("Production provisioning cannot target synthetic staging.");
  if (!PRODUCTION_PROJECT_PATTERN.test(projectId ?? "")) throw new Error("Production project must use the allowlisted griggskids-production naming convention.");
  if (!billingAccount) throw new Error("An explicitly approved billing account is required; no billing account was inferred.");
  if (execute && !REVIEWED_COMMIT_PATTERN.test(reviewedCommit)) throw new Error("Execution requires an explicit reviewed commit SHA.");
  if (execute && confirmation !== PRODUCTION_CONFIRMATION) throw new Error("Explicit production provisioning confirmation is required.");
  if (execute && approval !== "YES") throw new Error(`Set ${APPROVAL_ENV}=YES only after owner approval of project, billing, IAM, and launch scope.`);
  return true;
}

export function buildProvisioningManifest({ projectId, billingAccount, reviewedCommit = "" }) {
  validateProvisioningRequest({ projectId, billingAccount });
  return {
    projectId,
    stagingProject: STAGING_PROJECT,
    resources: productionResources,
    steps: provisioningSteps.map((step) => {
      const [command, args] = step.command(projectId, billingAccount, reviewedCommit || "<REVIEWED_COMMIT>");
      return { id: step.id, purpose: step.purpose, command: [command, ...args].join(" ") };
    }),
    safeguards: ["No staging users, hashes, credentials, secrets, incident artifacts, or real records are copied.", "Every step is project-explicit and resumable by step ID.", "Unexpected existing state stops execution for operator review; no destructive rollback is automatic.", "Registration starts invitation-only and live child-release remains disabled until separate launch approval."]
  };
}

function readState() {
  if (!existsSync(STATE_FILE)) return { completed: [] };
  const parsed = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  if (!Array.isArray(parsed.completed) || parsed.completed.some((id) => !provisioningSteps.some((step) => step.id === id))) throw new Error("Provisioning state is invalid; stop for review.");
  return parsed;
}

export function executeProvisioning({ projectId, billingAccount, reviewedCommit, confirmation, approval }) {
  validateProvisioningRequest({ projectId, billingAccount, reviewedCommit, confirmation, execute: true, approval });
  const state = readState();
  for (const step of provisioningSteps) {
    if (state.completed.includes(step.id)) continue;
    const [command, args] = step.command(projectId, billingAccount, reviewedCommit);
    const result = spawnSync(command, args, { stdio: "inherit" });
    if (result.error || result.status !== 0) throw new Error(`Provisioning stopped after step ${step.id}; resume only after operator review.`);
    state.completed.push(step.id);
    writeFileSync(STATE_FILE, JSON.stringify({ projectId, completed: state.completed }, null, 2), { mode: 0o600 });
  }
  return state;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Map(process.argv.slice(2).filter((value) => value.startsWith("--")).map((value) => { const [key, ...rest] = value.slice(2).split("="); return [key, rest.join("=") || true]; }));
  const projectId = args.get("project");
  const billingAccount = args.get("billing-account");
  try {
    if (args.has("execute")) {
      const result = executeProvisioning({ projectId, billingAccount, reviewedCommit: args.get("commit"), confirmation: args.get("confirm"), approval: process.env[APPROVAL_ENV] });
      console.log(JSON.stringify({ mode: "executed", projectId, completed: result.completed }));
    } else {
      console.log(JSON.stringify({ mode: "dry-run", ...buildProvisioningManifest({ projectId, billingAccount, reviewedCommit: args.get("commit") }) }));
    }
  } catch (error) {
    console.error(JSON.stringify({ code: "PRODUCTION_PROVISIONING_STOPPED", message: error instanceof Error ? error.message : "Provisioning stopped." }));
    process.exitCode = 1;
  }
}
