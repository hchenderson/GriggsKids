const stagingProject = "griggskids-abe36";
const confirmation = "I_UNDERSTAND_PRODUCTION_REQUIRES_EXPLICIT_APPROVAL";

export const productionResources = [
  "Firebase project and billing ownership",
  "Authentication providers and administrator MFA policy",
  "Firestore (default database), indexes, and rules",
  "Cloud Functions with dedicated least-privilege runtime identities",
  "Cloud Storage with private rules and lifecycle policy",
  "App Hosting backend with production environment variables",
  "App Check registration and enforcement",
  "FCM registration and approved delivery policy",
  "Secret Manager secrets provisioned independently from staging",
  "Cloud Scheduler, Logging, Monitoring, budgets, and backups"
];

export function buildPlan({ projectId, confirm = "", apply = false } = {}) {
  if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) throw new Error("A valid production project ID is required.");
  if (projectId === stagingProject) throw new Error("Production project must not equal the synthetic staging project.");
  if (apply) throw new Error("Production provisioning is intentionally disabled until explicit owner approval and billing/IAM confirmation.");
  return {
    mode: confirm === confirmation ? "approved-plan-not-applied" : "plan-only",
    projectId,
    stagingProject,
    resources: productionResources,
    isolation: ["No staging Auth users, password hashes, credentials, secrets, incident artifacts, or real records are copied.", "Production App Check, Storage, Firestore, Functions identities, Scheduler jobs, and App Hosting backend are distinct.", "Registration remains invitation-only until ministry approval and pilot authorization."],
    nextApproval: "Owner must explicitly approve project creation/billing, IAM identities, and production activation separately."
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Map(process.argv.slice(2).filter((value) => value.startsWith("--")).map((value) => { const [key, ...rest] = value.slice(2).split("="); return [key, rest.join("=") || true]; }));
  console.log(JSON.stringify(buildPlan({ projectId: args.get("project"), confirm: args.get("confirm") ?? "", apply: args.has("apply") })));
}
