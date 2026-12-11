"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { CheckCircle2, FileClock, Info, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { reviewFamilyChangeRequestCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ChangeRequest = { id: string; kind: string; reason: string; requesterUserId: string; childId: string | null; householdId: string | null; proposedChanges: Record<string, unknown>; status: string };

export function FamilyChangeReviewCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());
  useEffect(() => {
    if (!organizationId || !isFirebaseConfigured()) return;
    const { auth, db } = getFirebaseServices(); let stop: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => { stop?.(); if (!user) { setError("Sign in as an authorized administrator to review family changes."); return; } stop = onSnapshot(query(collection(db, "organizations", organizationId, "familyChangeRequests"), where("status", "in", ["submitted", "needs_information"])), (snapshot) => setRequests(snapshot.docs.map((item) => ({ id: item.id, kind: String(item.get("kind") ?? "unknown"), reason: String(item.get("reason") ?? "No reason supplied"), requesterUserId: String(item.get("requesterUserId") ?? "unknown"), childId: item.get("childId") ?? null, householdId: item.get("householdId") ?? null, proposedChanges: (item.get("proposedChanges") ?? {}) as Record<string, unknown>, status: String(item.get("status") ?? "submitted") }))), () => setError("The family change queue is unavailable or this account is not authorized.")); });
    return () => { stop?.(); stopAuth(); };
  }, [organizationId]);
  async function decide(request: ChangeRequest, decision: "approve" | "reject" | "request_information") {
    const reviewReason = reason[request.id]?.trim() ?? "";
    if (!organizationId || reviewReason.length < 10) { setError("Document at least ten characters of review evidence."); return; }
    setBusy(request.id); setError(null); setMessage(null);
    const signature = `family-review:${request.id}:${decision}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "review_family_change_request", idempotencyKey, execute: (key) => reviewFamilyChangeRequestCommand({ organizationId, requestId: request.id, decision, reason: reviewReason, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Family change review outcome is unknown. Refresh the request before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(`Family request ${decision === "request_information" ? "returned for more information" : `${decision}d`} with audit history.`);
    } catch { setError("This request was not changed. Sensitive guardian, custody, caregiver, and medical changes require their specialized safeguarded workflow or may be stale."); }
    finally { setBusy(null); }
  }
  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to review live family requests.</Card>;
  return <div className="space-y-4">{error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}{message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}{requests.map((request) => <Card className="p-5" key={request.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-ocean-700">{request.kind.replaceAll("_", " ")}</p><h2 className="mt-1 font-extrabold">Request {request.id.slice(0, 12)}</h2><p className="mt-1 text-sm text-slate-600">Requester {request.requesterUserId} · {request.childId ? `Child ${request.childId}` : request.householdId ? `Household ${request.householdId}` : "No target supplied"}</p></div><Badge tone="warning">{request.status}</Badge></div><p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6">{request.reason}</p><pre className="mt-3 overflow-auto rounded-xl bg-ink p-3 text-xs text-slate-100">{JSON.stringify(request.proposedChanges, null, 2)}</pre><label className="mt-4 block text-sm font-bold">Review evidence<textarea className="input mt-1 min-h-20" onChange={(event) => setReason((current) => ({ ...current, [request.id]: event.target.value }))} placeholder="Explain the decision and any verification performed." value={reason[request.id] ?? ""} /></label><div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy === request.id} onClick={() => void decide(request, "approve")} size="sm" variant="ocean"><CheckCircle2 className="size-4" /> Approve supported change</Button><Button disabled={busy === request.id} onClick={() => void decide(request, "request_information")} size="sm" variant="secondary"><Info className="size-4" /> Request information</Button><Button disabled={busy === request.id} onClick={() => void decide(request, "reject")} size="sm" variant="ghost"><XCircle className="size-4" /> Reject</Button></div><p className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-500"><FileClock className="mt-0.5 size-4 shrink-0" /> Approval only applies supported contact or low-risk child-profile fields. Guardian, custody, pickup, caregiver, medical, and sensitive changes remain in their specialized command paths.</p></Card>)}{requests.length === 0 ? <Card className="p-8 text-center text-sm text-slate-600">No family change requests require review.</Card> : null}</div>;
}
