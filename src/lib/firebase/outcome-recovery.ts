import { getOperationStatusCommand, type OperationStatusResult } from "./commands";

export type ConsequentialOutcome<T> =
  | { status: "confirmed"; idempotencyKey: string; value: T }
  | { status: "unknown"; idempotencyKey: string; reason: string }
  | { status: "rejected"; idempotencyKey: string; error: unknown };

type RecoveryInput<T> = {
  organizationId: string;
  command: Parameters<typeof getOperationStatusCommand>[0]["command"];
  serviceInstanceId?: string;
  emergencyId?: string;
  idempotencyKey?: string;
  execute: (idempotencyKey: string) => Promise<T>;
  lookup?: (input: Parameters<typeof getOperationStatusCommand>[0]) => Promise<OperationStatusResult>;
};

function isUncertainTransportFailure(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : "";
  return ["deadline-exceeded", "unavailable", "internal", "functions/deadline-exceeded", "functions/unavailable", "functions/internal"].includes(code);
}

/**
 * Executes one consequential command with a stable key. A transport failure is
 * never reported as success: the committed operation is looked up, otherwise
 * the caller receives an explicit unknown result and can retry with the same key.
 */
export async function executeWithOutcomeRecovery<T>(input: RecoveryInput<T>): Promise<ConsequentialOutcome<T>> {
  const idempotencyKey = input.idempotencyKey ?? crypto.randomUUID();
  try {
    return { status: "confirmed", idempotencyKey, value: await input.execute(idempotencyKey) };
  } catch (error) {
    if (!isUncertainTransportFailure(error)) return { status: "rejected", idempotencyKey, error };
    try {
      const result = await (input.lookup ?? getOperationStatusCommand)({
        organizationId: input.organizationId,
        command: input.command,
        idempotencyKey,
        serviceInstanceId: input.serviceInstanceId,
        emergencyId: input.emergencyId
      });
      if (result.status === "committed") return { status: "confirmed", idempotencyKey, value: result.result as T };
      return { status: "unknown", idempotencyKey, reason: "The server has not confirmed this operation. Retry with the same identifier or request staff review." };
    } catch (lookupError) {
      return { status: "unknown", idempotencyKey, reason: lookupError instanceof Error ? lookupError.message : "Operation status could not be recovered." };
    }
  }
}
