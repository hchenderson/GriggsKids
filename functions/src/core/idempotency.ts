import { createHash } from "node:crypto";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export function requestHash(actorId: string, command: string, input: unknown): string {
  const payload = input && typeof input === "object"
    ? Object.fromEntries(Object.entries(input as Record<string, unknown>).filter(([key]) => key !== "idempotencyKey"))
    : input;
  return createHash("sha256").update(JSON.stringify(canonical({ actorId, command, payload }))).digest("hex");
}

export function assertIdempotentReplay(operation: DocumentSnapshot, expected: { actorId: string; command: string; requestHash: string }): void {
  if (!operation.exists || operation.get("actorId") !== expected.actorId || operation.get("command") !== expected.command || operation.get("requestHash") !== expected.requestHash) {
    throw new HttpsError("already-exists", "This idempotency key was already used for a different operation.");
  }
}
