"use client";

import {
  childRelationshipKinds,
  type ReviewRegistrationInput
} from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query, where, type DocumentData } from "firebase/firestore";
import { CheckCircle2, ChevronDown, ShieldCheck, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import { reviewParentRegistrationCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ProposedChild = {
  legalName: string;
  preferredName: string;
  dateOfBirth: string;
  grade: string | null;
};

type RegistrationRequest = {
  id: string;
  email: string;
  guardian: { legalName: string; preferredName: string; phone: string };
  householdRequest: { kind: "new" } | { kind: "existing"; householdReference: string };
  proposedChildren: ProposedChild[];
  status: "submitted" | "under_review";
  synthetic?: boolean;
};

type ApprovalInput = Extract<ReviewRegistrationInput, { decision: "approve" }>;
type AccessInput = ApprovalInput["children"][number]["access"];

type ResolutionDraft = {
  kind: "create" | "link_existing";
  childId: string;
  access: AccessInput;
};

const accessLabels: Array<[keyof AccessInput, string]> = [
  ["legalGuardian", "Legal guardian"],
  ["recordViewAllowed", "View record"],
  ["checkInAllowed", "Check in"],
  ["pickupAllowed", "Pick up"],
  ["consentAllowed", "Sign consent"],
  ["emergencyContactAllowed", "Emergency contact"]
];

const syntheticRequest: RegistrationRequest = {
  id: "synthetic-applicant",
  email: "guardian@example.invalid",
  guardian: {
    legalName: "Synthetic Guardian",
    preferredName: "Demo Guardian",
    phone: "(555) 010-1200"
  },
  householdRequest: { kind: "existing", householdReference: "Synthetic Household 02" },
  proposedChildren: [
    {
      legalName: "Synthetic Child",
      preferredName: "Demo Child",
      dateOfBirth: "2021-05-12",
      grade: "Pre-K"
    }
  ],
  status: "submitted",
  synthetic: true
};

function parseRequest(id: string, data: DocumentData): RegistrationRequest | null {
  if (!["submitted", "under_review"].includes(data.status)) {
    return null;
  }
  if (!data.guardian || !Array.isArray(data.proposedChildren)) {
    return null;
  }
  return {
    id,
    email: typeof data.email === "string" ? data.email : "Verified account",
    guardian: {
      legalName: String(data.guardian.legalName ?? "Unknown"),
      preferredName: String(data.guardian.preferredName ?? "Unknown"),
      phone: String(data.guardian.phone ?? "Not supplied")
    },
    householdRequest:
      data.householdRequest?.kind === "existing"
        ? {
            kind: "existing",
            householdReference: String(data.householdRequest.householdReference ?? "")
          }
        : { kind: "new" },
    proposedChildren: data.proposedChildren.map((child: DocumentData) => ({
      legalName: String(child.legalName ?? "Unknown"),
      preferredName: String(child.preferredName ?? "Unknown"),
      dateOfBirth: String(child.dateOfBirth ?? ""),
      grade: typeof child.grade === "string" ? child.grade : null
    })),
    status: data.status
  };
}

export function RegistrationReviewQueue() {
  const [requests, setRequests] = useState<RegistrationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"live" | "preview">("preview");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const organizationId = getConfiguredOrganizationId();
    if (!isFirebaseConfigured() || !organizationId) {
      setRequests([syntheticRequest]);
      setLoading(false);
      return;
    }

    const { auth, db } = getFirebaseServices();
    let stopSnapshot: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopSnapshot?.();
      if (!user) {
        setLoadError("Sign in as an authorized administrator to review registrations.");
        setRequests([]);
        setLoading(false);
        return;
      }
      stopSnapshot = onSnapshot(
        query(
          collection(db, "organizations", organizationId, "registrationRequests"),
          where("status", "in", ["submitted", "under_review"])
        ),
        (snapshot) => {
          setRequests(
            snapshot.docs
              .map((request) => parseRequest(request.id, request.data()))
              .filter((request): request is RegistrationRequest => request !== null)
          );
          setSource("live");
          setLoadError(null);
          setLoading(false);
        },
        () => {
          setLoadError("The registration queue is unavailable or this account is not authorized.");
          setLoading(false);
        }
      );
    });

    return () => {
      stopSnapshot?.();
      stopAuth();
    };
  }, []);

  if (loading) {
    return <Card className="p-6 text-sm text-slate-600">Loading authorized registration requests…</Card>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Household matches never grant access by themselves. Review every child and permission separately.
        </p>
        <Badge tone={source === "live" ? "success" : "warning"}>
          {source === "live" ? "Live authorized queue" : "Synthetic preview · actions disabled"}
        </Badge>
      </div>
      {loadError ? (
        <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">
          {loadError}
        </div>
      ) : null}
      {requests.length === 0 && !loadError ? (
        <Card className="p-8 text-center">
          <CheckCircle2 aria-hidden="true" className="mx-auto size-7 text-emerald-600" />
          <h2 className="mt-3 font-extrabold">No registrations waiting</h2>
          <p className="mt-1 text-sm text-slate-500">The authorized queue is clear.</p>
        </Card>
      ) : null}
      {requests.map((request) => (
        <RegistrationRequestCard
          enabled={source === "live" && !request.synthetic}
          key={request.id}
          onResolved={() => setRequests((current) => current.filter((item) => item.id !== request.id))}
          request={request}
        />
      ))}
    </div>
  );
}

function RegistrationRequestCard({
  request,
  enabled,
  onResolved
}: {
  request: RegistrationRequest;
  enabled: boolean;
  onResolved: () => void;
}) {
  const organizationId = getConfiguredOrganizationId() ?? "demo-griggs";
  const [open, setOpen] = useState(false);
  const [householdKind, setHouseholdKind] = useState<"create" | "existing">(
    request.householdRequest.kind === "existing" ? "existing" : "create"
  );
  const [householdId, setHouseholdId] = useState("");
  const [householdName, setHouseholdName] = useState(`${request.guardian.preferredName} household`);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolutions, setResolutions] = useState<ResolutionDraft[]>(
    request.proposedChildren.map(() => ({
      kind: "create",
      childId: "",
      access: {
        relationship: "parent",
        legalGuardian: false,
        recordViewAllowed: false,
        updateInfoAllowed: false,
        sensitiveInfoAllowed: false,
        checkInAllowed: false,
        pickupAllowed: false,
        consentAllowed: false,
        emergencyContactAllowed: false
      }
    }))
  );

  function updateResolution(index: number, update: Partial<ResolutionDraft>) {
    setResolutions((current) =>
      current.map((resolution, position) =>
        position === index ? { ...resolution, ...update } : resolution
      )
    );
  }

  function updateAccess(index: number, key: keyof AccessInput, value: boolean | string) {
    setResolutions((current) =>
      current.map((resolution, position) =>
        position === index
          ? { ...resolution, access: { ...resolution.access, [key]: value } }
          : resolution
      )
    );
  }

  async function decide(decision: "approve" | "reject") {
    setError(null);
    if (!enabled) {
      return;
    }
    if (reason.trim().length < 3) {
      setError("Document a review reason before making a decision.");
      return;
    }
    if (decision === "approve") {
      if (householdKind === "existing" && !householdId.trim()) {
        setError("Select the verified household record before approval.");
        return;
      }
      if (householdKind === "create" && householdName.trim().length < 2) {
        setError("Enter the new household display name.");
        return;
      }
      if (resolutions.some((resolution) => resolution.kind === "link_existing" && !resolution.childId.trim())) {
        setError("Every existing child link requires the verified child record ID.");
        return;
      }
    }

    setBusy(true);
    try {
      const input: ReviewRegistrationInput =
        decision === "reject"
          ? {
              organizationId,
              applicantUserId: request.id,
              idempotencyKey: crypto.randomUUID(),
              decision: "reject",
              reason: reason.trim()
            }
          : {
              organizationId,
              applicantUserId: request.id,
              idempotencyKey: crypto.randomUUID(),
              decision: "approve",
              reason: reason.trim(),
              household:
                householdKind === "create"
                  ? { kind: "create", displayName: householdName.trim() }
                  : { kind: "existing", householdId: householdId.trim() },
              children: resolutions.map((resolution, index) =>
                resolution.kind === "create"
                  ? { kind: "create", proposedChildIndex: index, access: resolution.access }
                  : {
                      kind: "link_existing",
                      proposedChildIndex: index,
                      childId: resolution.childId.trim(),
                      access: resolution.access
                    }
              )
            };
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "review_parent_registration",
        idempotencyKey: input.idempotencyKey,
        execute: () => reviewParentRegistrationCommand(input)
      });
      if (outcome.status === "unknown") throw new Error("registration_review_unknown");
      if (outcome.status === "rejected") throw outcome.error;
      onResolved();
    } catch {
      setError("The decision was not saved. Refresh the queue and verify current authorization.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <button
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 p-5 text-left hover:bg-slate-50 sm:p-6"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span>
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold">{request.guardian.legalName}</span>
            <Badge tone="warning">{request.status === "submitted" ? "Submitted" : "Under review"}</Badge>
          </span>
          <span className="mt-1 block text-sm text-slate-500">
            {request.email} · {request.proposedChildren.length} {request.proposedChildren.length === 1 ? "child" : "children"}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={`mt-1 size-5 shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className="space-y-6 border-t border-slate-100 p-5 sm:p-6">
          <section className="grid gap-4 sm:grid-cols-3">
            <DataPoint label="Preferred name" value={request.guardian.preferredName} />
            <DataPoint label="Phone" value={request.guardian.phone} />
            <DataPoint
              label="Applicant request"
              value={
                request.householdRequest.kind === "existing"
                  ? request.householdRequest.householdReference
                  : "Create a new household"
              }
            />
          </section>

          <section>
            <h3 className="font-extrabold">Verified household resolution</h3>
            <p className="mt-1 text-sm text-slate-500">Applicant text is only a lead. Use verified staff records.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-bold">
                Resolution
                <select
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3"
                  onChange={(event) => setHouseholdKind(event.target.value as "create" | "existing")}
                  value={householdKind}
                >
                  <option value="create">Create new household</option>
                  <option value="existing">Link verified household</option>
                </select>
              </label>
              <label className="text-sm font-bold">
                {householdKind === "create" ? "Household display name" : "Verified household record ID"}
                <input
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3"
                  onChange={(event) =>
                    householdKind === "create"
                      ? setHouseholdName(event.target.value)
                      : setHouseholdId(event.target.value)
                  }
                  value={householdKind === "create" ? householdName : householdId}
                />
              </label>
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="font-extrabold">Child-by-child relationship grants</h3>
            {request.proposedChildren.map((child, index) => {
              const resolution = resolutions[index]!;
              return (
                <div className="rounded-2xl border border-slate-200 p-4" key={`${request.id}-${index}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="font-extrabold">{child.legalName}</h4>
                      <p className="mt-1 text-sm text-slate-500">
                        Uses {child.preferredName} · born {child.dateOfBirth} · {child.grade ?? "grade not supplied"}
                      </p>
                    </div>
                    <select
                      aria-label={`Record resolution for ${child.preferredName}`}
                      className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold"
                      onChange={(event) =>
                        updateResolution(index, {
                          kind: event.target.value as "create" | "link_existing"
                        })
                      }
                      value={resolution.kind}
                    >
                      <option value="create">Create new child record</option>
                      <option value="link_existing">Link verified child</option>
                    </select>
                  </div>
                  {resolution.kind === "link_existing" ? (
                    <label className="mt-4 block text-sm font-bold">
                      Verified child record ID
                      <input
                        className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3"
                        onChange={(event) => updateResolution(index, { childId: event.target.value })}
                        value={resolution.childId}
                      />
                    </label>
                  ) : null}
                  <label className="mt-4 block text-sm font-bold">
                    Relationship
                    <select
                      className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 sm:w-72"
                      onChange={(event) => updateAccess(index, "relationship", event.target.value)}
                      value={resolution.access.relationship}
                    >
                      {childRelationshipKinds.map((kind) => (
                        <option key={kind} value={kind}>{kind.replaceAll("_", " ")}</option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {accessLabels.map(([key, label]) => (
                      <label className="flex min-h-11 items-center gap-3 rounded-xl bg-slate-50 px-3 text-sm font-semibold" key={key}>
                        <input
                          checked={Boolean(resolution.access[key])}
                          onChange={(event) => updateAccess(index, key, event.target.checked)}
                          type="checkbox"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>

          <label className="block text-sm font-bold">
            Review reason and evidence summary
            <textarea
              className="mt-2 min-h-24 w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
              onChange={(event) => setReason(event.target.value)}
              placeholder="Example: identity and relationship verified in person by…"
              value={reason}
            />
          </label>
          {error ? <p className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">{error}</p> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button disabled={!enabled || busy} onClick={() => decide("reject")} variant="danger">
              <XCircle aria-hidden="true" className="size-4" /> Reject request
            </Button>
            <Button disabled={!enabled || busy} onClick={() => decide("approve")} variant="ocean">
              <ShieldCheck aria-hidden="true" className="size-4" /> Approve explicit grants
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function DataPoint({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-700">{value}</p>
    </div>
  );
}
