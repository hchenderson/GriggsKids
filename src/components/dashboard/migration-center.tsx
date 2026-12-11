"use client";

import { FileCheck2, Loader2, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";

import type { PreviewMigrationInput } from "@griggs-kids/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId } from "@/lib/firebase/client";
import { executeMigrationRehearsalCommand, previewMigrationCommand, reviewMigrationCommand, rollbackMigrationRehearsalCommand, type MigrationPreviewResult } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

const syntheticSample = JSON.stringify([
  { entity: "household", externalId: "SYNTH-HH-001", displayName: "SYNTHETIC Household One" },
  { entity: "guardian", externalId: "SYNTH-G-001", householdExternalId: "SYNTH-HH-001", displayName: "SYNTHETIC Guardian One", relationship: "parent" },
  { entity: "child", externalId: "SYNTH-C-001", householdExternalId: "SYNTH-HH-001", guardianExternalId: "SYNTH-G-001", preferredName: "SYNTHETIC Child One", dateOfBirth: "2019-01-01", grade: "K" }
], null, 2);

export function MigrationCenter() {
  const [source, setSource] = useState(syntheticSample);
  const [preview, setPreview] = useState<MigrationPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  async function previewSource() {
    const organizationId = getConfiguredOrganizationId();
    if (!organizationId) return;
    setBusy(true); setMessage(null); setError(null);
    try {
      const rows = JSON.parse(source) as unknown;
      const result = await previewMigrationCommand({ organizationId, migrationId: crypto.randomUUID(), sourceType: "csv", sourceLabel: "SYNTHETIC Planning Center rehearsal", rows: (Array.isArray(rows) ? rows : []) as PreviewMigrationInput["rows"] });
      setPreview(result); setMessage("Synthetic migration preview created. No household, child, guardian, membership, or pickup records were imported.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Migration preview could not be created."); }
    finally { setBusy(false); }
  }

  async function approveRehearsal() {
    const organizationId = getConfiguredOrganizationId();
    if (!organizationId || !preview) return;
    setBusy(true); setMessage(null); setError(null);
    try {
      const signature = `review:${preview.migrationId}:${preview.revision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "review_migration",
        idempotencyKey,
        execute: (key) => reviewMigrationCommand({ organizationId, migrationId: preview.migrationId, expectedRevision: preview.revision, idempotencyKey: key, decision: "approve_rehearsal", reason: "Synthetic rehearsal only; no real source records or access grants are authorized." })
      });
      if (outcome.status === "unknown") { setError("Migration review outcome is unknown. Refresh the migration record before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      const result = outcome.value;
      setPreview({ ...preview, status: result.status, revision: result.revision }); setMessage("Synthetic rehearsal approved for review. Applying imported records remains separately gated.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Migration review could not be completed."); }
    finally { setBusy(false); }
  }

  async function executeRehearsal() {
    const organizationId = getConfiguredOrganizationId();
    if (!organizationId || !preview) return;
    setBusy(true); setMessage(null); setError(null);
    try {
      const signature = `execute:${preview.migrationId}:${preview.revision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "execute_migration_rehearsal",
        idempotencyKey,
        execute: (key) => executeMigrationRehearsalCommand({ organizationId, migrationId: preview.migrationId, expectedRevision: preview.revision, idempotencyKey: key, batchSize: 25 })
      });
      if (outcome.status === "unknown") { setError("Migration batch outcome is unknown. Review the rehearsal status before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      const result = outcome.value;
      setPreview({ ...preview, status: result.status, revision: result.revision });
      setMessage(`Synthetic batch processed: ${result.completed} complete, ${result.remaining} remaining. No access grants were created.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Synthetic rehearsal batch could not be executed."); }
    finally { setBusy(false); }
  }

  async function rollbackRehearsal() {
    const organizationId = getConfiguredOrganizationId();
    if (!organizationId || !preview) return;
    setBusy(true); setMessage(null); setError(null);
    try {
      const signature = `rollback:${preview.migrationId}:${preview.revision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "rollback_migration_rehearsal",
        idempotencyKey,
        execute: (key) => rollbackMigrationRehearsalCommand({ organizationId, migrationId: preview.migrationId, expectedRevision: preview.revision, idempotencyKey: key, reason: "Synthetic rehearsal compensating rollback." })
      });
      if (outcome.status === "unknown") { setError("Migration rollback outcome is unknown. Do not rerun the batch until the rehearsal status is reviewed."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      const result = outcome.value;
      setPreview({ ...preview, status: result.status, revision: result.revision });
      setMessage(`Synthetic rehearsal rolled back through ${result.compensatedRecords} compensating records. Historical audit evidence remains.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Synthetic rehearsal rollback could not be completed."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6"><Card className="overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-start gap-3"><ShieldCheck className="mt-1 size-5 text-ocean-700" /><div><h1 className="text-2xl font-extrabold">Planning Center migration</h1><p className="mt-1 text-sm text-slate-500">Synthetic dry-run tooling only. Source records never create account access, guardian grants, or pickup authority.</p></div></div></div><div className="p-5 sm:p-6"><label><span className="label">Synthetic normalized rows</span><textarea className="input min-h-72 font-mono text-xs" value={source} onChange={(event) => setSource(event.target.value)} /><span className="field-help">Use only invented records. The rehearsal validates, batches, reconciles, and compensates rehearsal records only.</span></label><div className="mt-4 flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void previewSource()} variant="ocean">{busy ? <Loader2 className="size-4 animate-spin" /> : <FileCheck2 className="size-4" />}Preview synthetic migration</Button>{preview && preview.status === "previewed" ? <Button disabled={busy || preview.errors.length > 0} onClick={() => void approveRehearsal()} variant="secondary">Approve rehearsal only</Button> : null}{preview && ["approved_for_rehearsal", "rehearsal_in_progress"].includes(preview.status) ? <Button disabled={busy} onClick={() => void executeRehearsal()} variant="secondary">Run next synthetic batch</Button> : null}{preview && ["rehearsal_in_progress", "rehearsal_completed"].includes(preview.status) ? <Button disabled={busy} onClick={() => void rollbackRehearsal()} variant="ghost">Compensate rehearsal</Button> : null}</div></div></Card>{message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}{error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}{preview ? <Card className="p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-extrabold">Preview result</h2><Badge tone={preview.errors.length ? "warning" : "success"}>{preview.status}</Badge></div><div className="mt-4 grid gap-3 sm:grid-cols-4"><div><p className="text-xs font-bold uppercase text-slate-500">Rows</p><p className="text-2xl font-extrabold">{preview.counts.total}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Households</p><p className="text-2xl font-extrabold">{preview.counts.households}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Guardians</p><p className="text-2xl font-extrabold">{preview.counts.guardians}</p></div><div><p className="text-xs font-bold uppercase text-slate-500">Children</p><p className="text-2xl font-extrabold">{preview.counts.children}</p></div></div>{preview.errors.length ? <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><p className="font-bold">Review required</p><ul className="mt-2 list-disc pl-5">{preview.errors.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}{preview.warnings.length ? <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700"><p className="font-bold">Warnings</p><ul className="mt-2 list-disc pl-5">{preview.warnings.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}<p className="mt-5 text-sm text-slate-600">Approval records reviewer evidence. Batch execution writes only isolated synthetic rehearsal records with authorizationGranted=false; rollback marks those records compensated and preserves audit history. Real API/CSV credentials, exports, and production import remain blocked.</p></Card> : null}</div>;
}
