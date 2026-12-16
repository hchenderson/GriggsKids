import { describe, expect, it } from "vitest";
import { PRODUCTION_CONFIRMATION, buildProvisioningManifest, provisioningSteps, validateProvisioningRequest } from "./production-provisioning.mjs";
import { validatePostflightTarget } from "./production-postflight.mjs";

describe("production provisioning guardrails", () => {
  it("requires an allowlisted separate project and explicit billing", () => {
    expect(() => validateProvisioningRequest({ projectId: "griggskids-abe36", billingAccount: "test" })).toThrow("cannot target synthetic staging");
    expect(() => validateProvisioningRequest({ projectId: "other-project", billingAccount: "test" })).toThrow("allowlisted");
    expect(() => validateProvisioningRequest({ projectId: "griggskids-production", billingAccount: "test" })).not.toThrow();
    expect(() => validateProvisioningRequest({ projectId: "griggskids-production-demo", billingAccount: "" })).toThrow("billing account");
  });

  it("requires two independent confirmations for execution", () => {
    expect(() => validateProvisioningRequest({ projectId: "griggskids-production-demo", billingAccount: "ABC", reviewedCommit: "1234567", execute: true })).toThrow("confirmation");
    expect(() => validateProvisioningRequest({ projectId: "griggskids-production-demo", billingAccount: "ABC", reviewedCommit: "1234567", execute: true, confirmation: PRODUCTION_CONFIRMATION })).toThrow("GRIGGS_PRODUCTION_PROVISION_APPROVED");
    expect(() => validateProvisioningRequest({ projectId: "griggskids-production-demo", billingAccount: "ABC", reviewedCommit: "not-a-sha", execute: true, confirmation: PRODUCTION_CONFIRMATION, approval: "YES" })).toThrow("reviewed commit");
  });

  it("has unique, project-explicit, resumable steps", () => {
    expect(new Set(provisioningSteps.map((step) => step.id)).size).toBe(provisioningSteps.length);
    expect(provisioningSteps.every((step) => step.command("griggskids-production", "ABC", "1234567").flat().some((part) => part.includes("griggskids-production") || part.includes("1234567")))).toBe(true);
  });

  it("uses an explicit quota project and configures the approved $1 budget", () => {
    const manifest = buildProvisioningManifest({ projectId: "griggskids-production", billingAccount: "013D65-7E5CB9-FD3496", reviewedCommit: "1234567" });
    const billing = manifest.steps.find((step) => step.id === "billing");
    const budget = manifest.steps.find((step) => step.id === "budget");
    expect(billing.command).toContain("gcloud billing projects link griggskids-production --billing-account=013D65-7E5CB9-FD3496 --billing-project=griggskids-abe36");
    expect(budget.command).toContain("gcloud billing budgets create");
    expect(budget.command).toContain("--budget-amount=1USD");
    expect(budget.command).toContain("--filter-projects=projects/griggskids-production");
    expect(budget.command).toContain("--threshold-rule=percent=0.25");
    expect(budget.command).toContain("--threshold-rule=percent=0.50");
    expect(budget.command).toContain("--threshold-rule=percent=0.75");
    expect(budget.command).toContain("--threshold-rule=percent=1.0");
  });

  it("keeps postflight synthetic-only and separate from staging", () => {
    expect(() => validatePostflightTarget("griggskids-production", true)).not.toThrow();
    expect(() => validatePostflightTarget("griggskids-abe36", true)).toThrow("staging project");
    expect(() => validatePostflightTarget("griggskids-production-demo", false)).toThrow("synthetic-only");
  });
});
