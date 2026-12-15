import { describe, expect, it } from "vitest";

import {
  canonicalDocuments,
  documentChecksum,
  restorePlan,
  restoreOrganizationId,
  sourceOrganizationId
} from "./synthetic-restore-exercise.mjs";

describe("synthetic restore exercise", () => {
  it("rewrites only the isolated synthetic organization", () => {
    const source = [{
      path: `organizations/${sourceOrganizationId}/auditLogs/one`,
      data: { organizationId: sourceOrganizationId, synthetic: true, nested: { owner: sourceOrganizationId } }
    }];
    const plan = restorePlan(source);
    expect(plan[0].path).toContain(`organizations/${restoreOrganizationId}/`);
    expect(plan[0].data).toEqual({ organizationId: restoreOrganizationId, synthetic: true, nested: { owner: restoreOrganizationId } });
  });

  it("canonicalizes document order for stable reconciliation", () => {
    const a = [{ path: "b", data: { value: 2 } }, { path: "a", data: { value: 1 } }];
    const b = [...a].reverse();
    expect(canonicalDocuments(a)).toEqual(canonicalDocuments(b));
    expect(documentChecksum(a)).toBe(documentChecksum(b));
  });

  it("keeps the source and restore plans bounded and distinct", () => {
    const source = [{ path: `organizations/${sourceOrganizationId}/one`, data: { synthetic: true } }];
    const plan = restorePlan(source);
    expect(plan).toHaveLength(1);
    expect(plan[0].path).not.toBe(source[0].path);
    expect(plan[0].path).not.toContain(sourceOrganizationId);
  });
});
