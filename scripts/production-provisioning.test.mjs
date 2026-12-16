import { describe, expect, it } from "vitest";
import { PRODUCTION_CONFIRMATION, provisioningSteps, validateProvisioningRequest } from "./production-provisioning.mjs";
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

  it("keeps postflight synthetic-only and separate from staging", () => {
    expect(() => validatePostflightTarget("griggskids-production", true)).not.toThrow();
    expect(() => validatePostflightTarget("griggskids-abe36", true)).toThrow("staging project");
    expect(() => validatePostflightTarget("griggskids-production-demo", false)).toThrow("synthetic-only");
  });
});
