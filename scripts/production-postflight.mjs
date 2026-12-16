import { STAGING_PROJECT } from "./production-provisioning.mjs";

export const postflightChecks = Object.freeze([
  "project identity and billing ownership",
  "App Hosting rollout source correspondence and serving revision",
  "Firestore/Storage/Functions isolation from staging",
  "Authentication invitation-only and administrator approval controls",
  "App Check registration and enforcement",
  "private Storage access and metadata validation",
  "backup/restore and credential-invalidation readiness",
  "registration, feature activation, emergency suspension, and rollback flags"
]);

export function validatePostflightTarget(projectId, syntheticOnly = false) {
  if (projectId === STAGING_PROJECT) throw new Error("Postflight refuses the synthetic staging project.");
  if (!/^griggskids-production(?:-[a-z0-9-]{2,25})?$/.test(projectId ?? "")) throw new Error("Postflight requires an allowlisted production project ID.");
  if (!syntheticOnly) throw new Error("Postflight requires --synthetic-only until production activation is separately authorized.");
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Map(process.argv.slice(2).filter((value) => value.startsWith("--")).map((value) => { const [key, ...rest] = value.slice(2).split("="); return [key, rest.join("=") || true]; }));
  try {
    const projectId = args.get("project");
    validatePostflightTarget(projectId, args.has("synthetic-only"));
    console.log(JSON.stringify({ mode: "synthetic-only-postflight", projectId, checks: postflightChecks, liveEvidence: "owner-required" }));
  } catch (error) {
    console.error(JSON.stringify({ code: "PRODUCTION_POSTFLIGHT_STOPPED", message: error instanceof Error ? error.message : "Postflight stopped." }));
    process.exitCode = 1;
  }
}
