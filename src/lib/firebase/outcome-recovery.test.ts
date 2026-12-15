import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { executeWithOutcomeRecovery } from "./outcome-recovery";

describe("executeWithOutcomeRecovery", () => {
  const base = {
    organizationId: "org-synthetic",
    command: "transition_attendance" as const,
    idempotencyKey: randomUUID()
  };

  it("returns the command result without a lookup after success", async () => {
    const lookup = vi.fn();
    await expect(executeWithOutcomeRecovery({ ...base, execute: async () => ({ state: "present" }), lookup })).resolves.toEqual({ status: "confirmed", idempotencyKey: base.idempotencyKey, value: { state: "present" } });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("recovers a committed result after a lost transport response", async () => {
    const lookup = vi.fn().mockResolvedValue({ status: "committed", command: base.command, idempotencyKey: base.idempotencyKey, result: { state: "present", revision: 2 } });
    const execute = vi.fn().mockRejectedValue(Object.assign(new Error("connection lost"), { code: "functions/unavailable" }));
    await expect(executeWithOutcomeRecovery({ ...base, execute, lookup })).resolves.toMatchObject({ status: "confirmed", value: { state: "present", revision: 2 } });
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining(base));
  });

  it("keeps an absent result explicitly unknown", async () => {
    const lookup = vi.fn().mockResolvedValue({ status: "not_found", command: base.command, idempotencyKey: base.idempotencyKey });
    const execute = vi.fn().mockRejectedValue(Object.assign(new Error("timeout"), { code: "deadline-exceeded" }));
    await expect(executeWithOutcomeRecovery({ ...base, execute, lookup })).resolves.toMatchObject({ status: "unknown", idempotencyKey: base.idempotencyKey });
  });

  it("preserves the invitation operation key without retrying after an unknown outcome", async () => {
    const idempotencyKey = randomUUID();
    const lookup = vi.fn().mockResolvedValue({ status: "not_found", command: "create_staff_invitation", idempotencyKey });
    const execute = vi.fn().mockRejectedValue(Object.assign(new Error("connection lost"), { code: "functions/unavailable" }));
    await expect(executeWithOutcomeRecovery({
      organizationId: base.organizationId,
      command: "create_staff_invitation",
      idempotencyKey,
      execute,
      lookup
    })).resolves.toMatchObject({ status: "unknown", idempotencyKey });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ command: "create_staff_invitation", idempotencyKey }));
  });

  it("does not hide a rejected authorization or validation error", async () => {
    const lookup = vi.fn();
    const error = new Error("permission denied");
    await expect(executeWithOutcomeRecovery({ ...base, execute: async () => { throw error; }, lookup })).resolves.toEqual({ status: "rejected", idempotencyKey: base.idempotencyKey, error });
    expect(lookup).not.toHaveBeenCalled();
  });
});
