import { describe, expect, it } from "vitest";
import { buildPlan } from "./production-provisioning-plan.mjs";

describe("production provisioning plan", () => {
  it("keeps production separate from synthetic staging", () => {
    expect(() => buildPlan({ projectId: "griggskids-abe36" })).toThrow("must not equal");
    expect(buildPlan({ projectId: "griggskids-production" }).mode).toBe("plan-only");
  });

  it("fails closed instead of creating resources", () => {
    expect(() => buildPlan({ projectId: "griggskids-production", apply: true })).toThrow("intentionally disabled");
  });
});
