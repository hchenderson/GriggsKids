"use client";

import { ClipboardList, FileCheck2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { FormConsentCategory, FormField, FormVersion } from "@griggs-kids/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { getFormsContextCommand, revokeFormConsentCommand, saveFormVersionCommand, submitFormResponseCommand, type FormsContext } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

function fieldValue(value: string | boolean | null | undefined): string {
  return typeof value === "boolean" ? (value ? "yes" : "no") : value ?? "";
}

function responseKey(formId: string, targetId: string): string {
  return `${formId}:${targetId}`;
}

export function FormsCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [context, setContext] = useState<FormsContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState<"household" | "child">("child");
  const [consentCategory, setConsentCategory] = useState<FormConsentCategory>("general");
  const [expiresAt, setExpiresAt] = useState("");
  const [renewalIntervalDays, setRenewalIntervalDays] = useState("365");
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, Record<string, string | boolean | null>>>({});
  const pendingCommands = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    try { setContext(await getFormsContextCommand({ organizationId })); setError(null); } catch { setError("Forms are unavailable or this account is not authorized."); } finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createForm() {
    if (!organizationId || !title.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    const fields: FormField[] = [
      { id: "acknowledgment", label: "I confirm that the information provided is accurate and I understand the ministry guidance.", type: "acknowledgment", required: true, helpText: "This acknowledgment is recorded with the published form version." },
      { id: "notes", label: "Additional information", type: "long_text", required: false, helpText: "Optional information for the ministry team." }
    ];
    const signature = `form-version:${title.trim()}:${subject}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "save_form_version", idempotencyKey, execute: (key) => saveFormVersionCommand({ organizationId, idempotencyKey: key, form: { title: title.trim(), description: description.trim(), audience: "parent", subject, fields, publish: true, consentCategory, expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString() : null, renewalIntervalDays: renewalIntervalDays ? Number(renewalIntervalDays) : null } }) });
      if (outcome.status === "unknown") { setError("Form publication outcome is unknown. Refresh the form list before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setTitle(""); setDescription(""); setMessage("A new immutable form version was published."); await refresh();
    } catch { setError("The form was not saved. Review the fields and your administrative permission."); } finally { setBusy(false); }
  }

  async function revoke(response: FormsContext["responses"][number]) {
    if (!organizationId || response.consentStatus === "revoked") return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `form-revoke:${response.id}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "revoke_form_consent", idempotencyKey, execute: (key) => revokeFormConsentCommand({ organizationId, responseId: response.id, reason: "Consent withdrawn by the authorized account.", idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Consent revocation outcome is unknown. Refresh the response history before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature); setMessage("Consent was revoked. The historical acknowledgment remains available to authorized reviewers."); await refresh();
    } catch { setError("Consent could not be revoked. Refresh and verify the response authority."); } finally { setBusy(false); }
  }

  async function submit(form: FormVersion) {
    if (!organizationId) return;
    const targetId = targets[form.formId];
    if (!targetId) { setError("Select the household or child this response concerns."); return; }
    setBusy(true); setError(null); setMessage(null);
    const target = form.subject === "child" ? { childId: targetId, householdId: null } : { childId: null, householdId: targetId };
    const signature = `form-response:${form.formId}:${form.versionId}:${targetId}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "submit_form_response", idempotencyKey, execute: (key) => submitFormResponseCommand({ organizationId, formId: form.formId, versionId: form.versionId, ...target, answers: answers[form.formId] ?? {}, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Form response outcome is unknown. Review the submitted-response state before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage("Your response was submitted and recorded with this form version."); await refresh();
    } catch { setError("The response was not submitted. The form may have changed or this account may no longer have consent permission."); } finally { setBusy(false); }
  }

  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to use digital forms.</Card>;
  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading authorized forms…</Card>;
  const responses = new Set(context?.responses.filter((response) => response.consentStatus === "active").map((response) => responseKey(response.formId, response.childId ?? response.householdId ?? "")) ?? []);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2"><Badge tone="success">Versioned and audited</Badge><span className="text-sm text-slate-500">Published wording is immutable; each response records the exact version and signer.</span></div>
    {error ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{error}</div> : null}
    {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700" role="status">{message}</div> : null}
    {context?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-3"><ShieldCheck className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Publish a form version</h2><p className="text-sm text-slate-500">Use concise, church-approved language. Existing responses remain tied to their original version.</p></div></div><div className="mt-4 grid gap-3 md:grid-cols-2"><label><span className="label">Form title</span><input className="input" maxLength={160} onChange={(event) => setTitle(event.target.value)} value={title} /></label><label><span className="label">Applies to</span><select className="input" onChange={(event) => setSubject(event.target.value as "household" | "child")} value={subject}><option value="child">A child</option><option value="household">A household</option></select></label><label><span className="label">Consent category</span><select className="input" onChange={(event) => setConsentCategory(event.target.value as FormConsentCategory)} value={consentCategory}><option value="general">General consent</option><option value="photography">Photography consent</option></select></label><label><span className="label">Renewal interval (days)</span><input className="input" min="30" max="730" onChange={(event) => setRenewalIntervalDays(event.target.value)} type="number" value={renewalIntervalDays} /></label><label><span className="label">Version expiration (optional)</span><input className="input" onChange={(event) => setExpiresAt(event.target.value)} type="date" value={expiresAt} /></label><label className="md:col-span-2"><span className="label">Description</span><textarea className="input min-h-20" maxLength={2000} onChange={(event) => setDescription(event.target.value)} value={description} /></label></div><Button className="mt-4" disabled={busy || title.trim().length < 2} onClick={() => void createForm()} variant="ocean"><FileCheck2 className="size-4" />Publish version</Button></Card> : null}
    {context?.viewer.administrator ? <Card className="p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-extrabold">Response review</h2><p className="text-sm text-slate-500">Authorized reviewers see bounded submitted responses without exposing them through direct Firestore reads.</p></div><Badge tone={context.responses.length > 0 ? "info" : "neutral"}>{context.responses.length} submitted</Badge></div>{context.responses.length > 0 ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[52rem] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Form</th><th className="px-3 py-2">For</th><th className="px-3 py-2">Submitted</th><th className="px-3 py-2">Consent</th><th className="px-3 py-2">Answers</th><th className="px-3 py-2">Action</th></tr></thead><tbody>{context.responses.map((response) => <tr className="border-b border-slate-100 align-top" key={response.id}><td className="px-3 py-3 font-semibold">{response.formTitle}<span className="block text-xs font-normal text-slate-500">{response.versionId}</span></td><td className="px-3 py-3">{response.targetLabel}<span className="block text-xs text-slate-500">{response.childId ? "Child" : "Household"}</span></td><td className="px-3 py-3 text-slate-600">{response.submittedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(response.submittedAt)) : "Pending timestamp"}</td><td className="px-3 py-3"><Badge tone={response.consentStatus === "active" ? "success" : "warning"}>{response.consentStatus}</Badge></td><td className="px-3 py-3"><div className="max-w-sm space-y-1">{Object.entries(response.answers ?? {}).map(([key, value]) => <div key={key}><span className="font-medium">{key}:</span> {typeof value === "boolean" ? value ? "Yes" : "No" : value || "—"}</div>)}</div></td><td className="px-3 py-3"><Button disabled={busy || response.consentStatus === "revoked"} onClick={() => void revoke(response)} size="sm" variant="ghost">Revoke</Button></td></tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-slate-500">No submitted responses require review.</p>}</Card> : null}
    {!context?.viewer.administrator && context?.responses.length ? <Card className="p-5"><h2 className="font-extrabold">My consent history</h2><p className="mt-1 text-sm text-slate-500">Revoking consent changes future authorization; historical acknowledgments remain preserved.</p><div className="mt-3 space-y-2">{context.responses.map((response) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={response.id}><span>{response.formTitle} · {response.targetLabel}<span className="block text-xs text-slate-500">{response.consentStatus}</span></span><Button disabled={busy || response.consentStatus === "revoked"} onClick={() => void revoke(response)} size="sm" variant="secondary">Revoke consent</Button></div>)}</div></Card> : null}
    <div className="space-y-4">{context?.forms.map((form) => {
      const targetOptions = form.subject === "child" ? context.targets.children : context.targets.households;
      const submitted = targetOptions.some((target) => responses.has(responseKey(form.formId, target.id)));
      return <Card className="p-5" key={`${form.formId}-${form.versionId}`}><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><ClipboardList className="size-5 text-ocean-700" /><h2 className="text-lg font-extrabold">{form.title}</h2><Badge tone={form.status === "published" ? "success" : "neutral"}>{form.status}</Badge></div><p className="mt-2 text-sm text-slate-600">{form.description || "No additional description."}</p><p className="mt-2 text-xs text-slate-500">Version {form.versionId} · {form.subject === "child" ? "child-specific" : "household-level"}</p></div></div>{context?.viewer.administrator ? <p className="mt-4 text-sm text-slate-500">Administrators review submitted responses through the versioned response records and audit history.</p> : <div className="mt-4 space-y-3"><label><span className="label">Complete for</span><select className="input" onChange={(event) => setTargets((current) => ({ ...current, [form.formId]: event.target.value }))} value={targets[form.formId] ?? ""}><option value="">Select {form.subject}</option>{targetOptions.map((target) => <option key={target.id} value={target.id}>{"displayName" in target ? target.displayName : target.preferredName}</option>)}</select></label>{form.fields.map((field) => <label key={field.id}><span className="label">{field.label}{field.required ? " *" : ""}</span>{field.helpText ? <span className="mb-1 block text-xs text-slate-500">{field.helpText}</span> : null}{field.type === "acknowledgment" || field.type === "yes_no" ? <select className="input" onChange={(event) => setAnswers((current) => ({ ...current, [form.formId]: { ...current[form.formId], [field.id]: event.target.value === "" ? null : event.target.value === "yes" } }))} value={fieldValue(answers[form.formId]?.[field.id]) === "yes" ? "yes" : fieldValue(answers[form.formId]?.[field.id]) === "no" ? "no" : ""}><option value="">Select an answer</option><option value="yes">Yes</option><option value="no">No</option></select> : <textarea className="input min-h-20" onChange={(event) => setAnswers((current) => ({ ...current, [form.formId]: { ...current[form.formId], [field.id]: event.target.value } }))} value={fieldValue(answers[form.formId]?.[field.id])} />}</label>)}<Button disabled={busy || submitted} onClick={() => void submit(form)} variant="ocean">{submitted ? "Already submitted" : "Submit response"}</Button></div>}</Card>;
    })}</div>
    {context?.forms.length === 0 ? <Card className="p-8 text-center text-sm text-slate-500">No published forms are available for this account.</Card> : null}
  </div>;
}
