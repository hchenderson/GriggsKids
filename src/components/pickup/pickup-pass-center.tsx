"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import {
  getPickupContextCommand,
  issuePickupCredentialCommand,
  replacePickupCredentialCommand,
  transitionAttendanceCommand,
  type PickupContext,
  type PickupCredentialResult
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ServiceOption = { id: string; name: string; status: string; };

const syntheticContext: PickupContext = {
  service: { id: "synthetic-service", name: "Synthetic Sunday Service", status: "open" },
  children: [
    {
      id: "synthetic-child-a",
      preferredName: "Synthetic Child A",
      classroomId: "synthetic-room-a",
      attendanceState: "present"
    },
    {
      id: "synthetic-child-b",
      preferredName: "Synthetic Child B",
      classroomId: "synthetic-room-b",
      attendanceState: "pickup_requested"
    }
  ],
  activeCredentials: []
};

const syntheticPass: PickupCredentialResult = {
  credential: "synthetic-preview.opaque-token-not-valid-for-release",
  shortCode: "428 105",
  expiresAt: "2099-01-01T18:00:00.000Z",
  authorizedChildIds: ["synthetic-child-a"]
};

const eligibleAttendanceStates = new Set(["checked_in", "present", "pickup_requested"]);
const emptyContext: PickupContext = {
  service: { id: "", name: "Select a service", status: "unknown" },
  children: [], activeCredentials: []
};

function formatExpiry(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown"
    : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function PickupPassCenter() {
  const configuredOrganizationId = getConfiguredOrganizationId();
  const liveConfigured = isFirebaseConfigured() && Boolean(configuredOrganizationId);
  const organizationId = configuredOrganizationId ?? "demo-griggs";
  const source = liveConfigured ? "live" : "preview";
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const requestEpoch = useRef(0);
  const pendingCommand = useRef<{ signature: string; key: string; } | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [context, setContext] = useState<PickupContext>(liveConfigured ? emptyContext : syntheticContext);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>(liveConfigured ? [] : ["synthetic-child-a"]);
  const [pass, setPass] = useState<PickupCredentialResult | null>(liveConfigured ? null : syntheticPass);
  const [replacementReason, setReplacementReason] = useState("Pickup pass was lost or exposed.");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const clearSensitiveState = useCallback(() => {
    requestEpoch.current += 1;
    pendingCommand.current = null;
    setPass(null);
    setContext(emptyContext);
    setSelectedChildIds([]);
    setMessage(null);
    setBusy(null);
  }, []);

  useEffect(() => {
    const updateConnectivity = () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine && liveConfigured) clearSensitiveState();
    };
    updateConnectivity();
    window.addEventListener("online", updateConnectivity);
    window.addEventListener("offline", updateConnectivity);
    return () => {
      window.removeEventListener("online", updateConnectivity);
      window.removeEventListener("offline", updateConnectivity);
    };
  }, [clearSensitiveState, liveConfigured]);

  useEffect(() => {
    if (!liveConfigured || !pass) return;
    const remaining = new Date(pass.expiresAt).getTime() - Date.now();
    const timeout = window.setTimeout(() => setPass(null), Math.max(0, remaining));
    return () => window.clearTimeout(timeout);
  }, [liveConfigured, pass]);

  useEffect(() => {
    if (!liveConfigured || !configuredOrganizationId) {
      setServices([
        { id: syntheticContext.service.id, name: syntheticContext.service.name, status: "open" }
      ]);
      setServiceId(syntheticContext.service.id);
      setLoading(false);
      return;
    }

    const { auth, db } = getFirebaseServices();
    let stopServices: (() => void) | undefined;
    let stopMembership: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopServices?.();
      stopServices = undefined;
      stopMembership?.();
      clearSensitiveState();
      setServices([]);
      setServiceId("");
      setActiveUserId(null);
      if (!user) {
        setError("Sign in to view or issue a pickup pass.");
        setLoading(false);
        return;
      }
      let membershipSignature = "";
      stopMembership = onSnapshot(doc(db, "organizations", configuredOrganizationId, "members", user.uid), (member) => {
        const nextSignature = JSON.stringify([member.get("status"), member.get("permissionVersion"), member.get("roles")]);
        if (nextSignature !== membershipSignature) clearSensitiveState();
        membershipSignature = nextSignature;
        if (member.get("status") !== "active") {
          stopServices?.();
          stopServices = undefined;
          setActiveUserId(null);
          setServices([]);
          setServiceId("");
          setError("Active organization membership is required for pickup access.");
          setLoading(false);
          return;
        }
        setActiveUserId(user.uid);
        setError(null);
        if (stopServices) return;
        stopServices = onSnapshot(
          collection(db, "organizations", configuredOrganizationId, "serviceInstances"),
          (snapshot) => {
            const next = snapshot.docs
              .map((item) => ({
                id: item.id,
                name: String(item.get("name") ?? item.id),
                status: String(item.get("status") ?? "unknown")
              }))
              .filter((item) => item.status !== "cancelled");
            setServices(next);
            setServiceId((current) =>
              next.some((item) => item.id === current)
                ? current
                : next.find((item) => item.status === "open")?.id ?? next[0]?.id ?? ""
            );
            setLoading(false);
          },
          () => {
            clearSensitiveState();
            setActiveUserId(null);
            setError("Service information is unavailable. Confirm your organization access.");
            setLoading(false);
          }
        );
      }, () => {
        stopServices?.();
        stopServices = undefined;
        clearSensitiveState();
        setActiveUserId(null);
        setServices([]);
        setServiceId("");
        setError("Pickup access could not be verified. Sign in again or contact ministry staff.");
        setLoading(false);
      });
    });
    return () => {
      requestEpoch.current += 1;
      stopServices?.();
      stopMembership?.();
      stopAuth();
    };
  }, [clearSensitiveState, configuredOrganizationId, liveConfigured]);

  const loadContext = useCallback(async (nextServiceId: string) => {
    if (!liveConfigured || !activeUserId || !online || !nextServiceId) return;
    const epoch = requestEpoch.current;
    setBusy("context");
    setError(null);
    try {
      const next = await getPickupContextCommand({
        organizationId,
        serviceInstanceId: nextServiceId
      });
      if (epoch !== requestEpoch.current) return;
      setContext(next);
      setPass((current) => current && next.activeCredentials.some((credential) => !credential.requiresReplacement && credential.credentialId === current.credential.split(".")[0]) ? current : null);
      setSelectedChildIds((current) => {
        const eligibleIds = next.children
          .filter((child) => eligibleAttendanceStates.has(child.attendanceState ?? ""))
          .map((child) => child.id);
        const retained = current.filter((childId) => eligibleIds.includes(childId));
        return retained.length > 0 ? retained : eligibleIds;
      });
    } catch {
      if (epoch !== requestEpoch.current) return;
      setPass(null);
      setContext({
        service: { id: nextServiceId, name: "Selected service", status: "unknown" },
        children: [],
        activeCredentials: []
      });
      setError("Pickup information could not be loaded. Confirm active guardian access.");
    } finally {
      if (epoch === requestEpoch.current) setBusy(null);
    }
  }, [activeUserId, liveConfigured, online, organizationId]);

  useEffect(() => {
    if (liveConfigured) clearSensitiveState();
    void loadContext(serviceId);
  }, [serviceId, loadContext, liveConfigured, clearSensitiveState]);

  const childById = useMemo(
    () => new Map(context.children.map((child) => [child.id, child])),
    [context.children]
  );
  const enabled = source === "live" && Boolean(activeUserId) && online;

  function commandKey(signature: string): string {
    if (pendingCommand.current?.signature !== signature) {
      pendingCommand.current = { signature, key: crypto.randomUUID() };
    }
    return pendingCommand.current.key;
  }

  function toggleChild(childId: string) {
    setSelectedChildIds((current) =>
      current.includes(childId)
        ? current.filter((selectedId) => selectedId !== childId)
        : [...current, childId]
    );
  }

  async function issuePass() {
    if (!enabled || busy || selectedChildIds.length === 0) return;
    const epoch = requestEpoch.current;
    setBusy("issue");
    setError(null);
    setMessage(null);
    try {
      const idempotencyKey = commandKey(JSON.stringify(["issue", organizationId, serviceId, [...selectedChildIds].sort()]));
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "issue_pickup_credential",
        idempotencyKey,
        execute: (key) => issuePickupCredentialCommand({ organizationId, serviceInstanceId: serviceId, childIds: [...selectedChildIds].sort(), idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError("Pickup pass issuance is still unknown. Review active passes before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      const result = outcome.value;
      if (epoch !== requestEpoch.current) return;
      pendingCommand.current = null;
      setPass(result);
      setMessage("Pickup pass issued. Staff still verify authorization and restrictions at release.");
      await loadContext(serviceId);
    } catch {
      if (epoch !== requestEpoch.current) return;
      setError(
        "A pass could not be issued. An active pass may already cover a selected child, or safeguarding review may be required."
      );
    } finally {
      if (epoch === requestEpoch.current) setBusy(null);
    }
  }

  async function preCheckIn(childId: string, classroomId: string | null) {
    if (!enabled || busy) return;
    const epoch = requestEpoch.current;
    setBusy(`precheck:${childId}`);
    setError(null);
    setMessage(null);
    try {
      const signature = JSON.stringify(["precheck", organizationId, serviceId, childId]);
      const idempotencyKey = commandKey(signature);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "transition_attendance",
        idempotencyKey,
        execute: (key) => transitionAttendanceCommand({ organizationId, serviceInstanceId: serviceId, childId, action: "precheck", classroomId: classroomId ?? undefined, idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError("Pre-check-in is still being reconciled. Review the child record before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommand.current = null;
      if (epoch !== requestEpoch.current) return;
      setMessage("Pre-check-in recorded. It does not count as physical attendance until staff confirm arrival.");
      await loadContext(serviceId);
    } catch {
      if (epoch !== requestEpoch.current) return;
      setError("Pre-check-in was not recorded. Refresh the service and confirm current guardian access.");
    } finally {
      if (epoch === requestEpoch.current) setBusy(null);
    }
  }

  async function replacePass(credentialId: string) {
    if (!enabled || busy || replacementReason.trim().length < 3) return;
    const epoch = requestEpoch.current;
    setBusy(credentialId);
    setError(null);
    setMessage(null);
    try {
      const idempotencyKey = commandKey(JSON.stringify(["replace", organizationId, serviceId, credentialId, replacementReason.trim()]));
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "replace_pickup_credential",
        idempotencyKey,
        execute: (key) => replacePickupCredentialCommand({ organizationId, serviceInstanceId: serviceId, credentialId, reason: replacementReason.trim(), idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError("Credential replacement is still being reconciled. Do not issue another pass until the current pass list is reviewed."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      const result = outcome.value;
      if (epoch !== requestEpoch.current) return;
      pendingCommand.current = null;
      setPass(result);
      setMessage("The old pass was revoked. Only this replacement pass should be presented.");
      await loadContext(serviceId);
    } catch {
      if (epoch !== requestEpoch.current) return;
      setError("The pass was not replaced. Refresh current passes before trying again.");
    } finally {
      if (epoch === requestEpoch.current) setBusy(null);
    }
  }

  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading pickup access…</Card>;

  return (
    <div className="space-y-5">
      <Card className="border-ocean-200 bg-ocean-50 p-5 shadow-none">
        <div className="flex items-start gap-3">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-ocean-700" />
          <div>
            <h2 className="font-extrabold text-ocean-950">A pass is evidence, not authorization by itself</h2>
            <p className="mt-1 text-sm leading-6 text-ocean-900">
              Staff verify the secure opaque QR, the selected child, current guardian permission, and any active custody or pickup restriction. A matching short code alone never authorizes release.
            </p>
          </div>
        </div>
      </Card>

      {source === "preview" ? (
        <Card className="border-amber-200 bg-amber-50 p-4 shadow-none">
          <p className="font-bold text-amber-900">Synthetic preview · actions disabled</p>
          <p className="mt-1 text-sm text-amber-800">The QR below is not a valid release credential.</p>
        </Card>
      ) : null}
      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{message}</div> : null}
      {error ? <div className="rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm font-semibold text-coral-800" role="alert">{error}</div> : null}
      {!online && liveConfigured ? <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-900">Offline · pickup passes are hidden. Reconnect and refresh access; no release is verified offline.</p> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
        <section className="space-y-5" aria-labelledby="pickup-pass-children">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="grid min-w-64 gap-2 text-sm font-bold">
                Service
                <select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" value={serviceId} onChange={(event) => { clearSensitiveState(); setServiceId(event.target.value); }} disabled={Boolean(busy)}>
                  {services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.status}</option>)}
                </select>
              </label>
              <Button disabled={!enabled || Boolean(busy) || !serviceId} onClick={() => loadContext(serviceId)} size="sm" variant="secondary">
                <RefreshCw aria-hidden="true" className="size-4" /> Refresh access
              </Button>
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-extrabold" id="pickup-pass-children">Choose children for this pass</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">Choose only the children the receiving adult will pick up. Separate passes support partial sibling pickup.</p>
            <div className="mt-4 space-y-3">
              {context.children.map((child) => {
                const eligible = eligibleAttendanceStates.has(child.attendanceState ?? "");
                const canPreCheck = child.attendanceState === null;
                const selected = selectedChildIds.includes(child.id);
                return (
                  <label className={`flex min-h-16 items-center gap-3 rounded-xl border p-3 ${selected ? "border-ocean-400 bg-ocean-50" : "border-slate-200"} ${eligible ? "cursor-pointer" : "opacity-60"}`} key={child.id}>
                    <input checked={selected} disabled={!eligible || Boolean(busy)} onChange={() => toggleChild(child.id)} type="checkbox" />
                    <span className="min-w-0 flex-1">
                      <strong className="block">{child.preferredName}</strong>
                      <span className="text-sm text-slate-600">{child.classroomId ?? "Classroom pending"} · {child.attendanceState?.replaceAll("_", " ") ?? "not checked in"}</span>
                    </span>
                    <Badge tone={eligible ? "success" : canPreCheck ? "info" : "neutral"}>{eligible ? "Eligible" : canPreCheck ? "Ready to pre-check" : "Unavailable"}</Badge>
                    {canPreCheck ? <Button disabled={!enabled || Boolean(busy)} onClick={() => preCheckIn(child.id, child.classroomId)} size="sm" variant="secondary">Pre-check in</Button> : null}
                  </label>
                );
              })}
              {context.children.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No child with active pickup access is available for this service.</p> : null}
            </div>
            <Button className="mt-5" disabled={!enabled || selectedChildIds.length === 0 || Boolean(busy)} onClick={issuePass} variant="ocean">
              <KeyRound aria-hidden="true" className="size-4" /> Issue selected pickup pass
            </Button>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-extrabold">Lost or exposed pass</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">Replacement revokes the selected pass in the same transaction. Repeated scans of the old QR are denied.</p>
            <label className="mt-4 grid gap-2 text-sm font-bold">
              Replacement reason
              <input className="min-h-11 rounded-xl border border-slate-200 px-3" onChange={(event) => setReplacementReason(event.target.value)} value={replacementReason} />
            </label>
            <div className="mt-4 space-y-3">
              {context.activeCredentials.map((credential) => (
                <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center" key={credential.credentialId}>
                  <div className="min-w-0 flex-1">
                    <strong className="block">Pass {credential.shortCode.replace(/(\d{3})(\d{3})/, "$1 $2")}</strong>
                    {credential.requiresReplacement ? <span className="block text-sm font-bold text-amber-800">Permissions changed · replacement required</span> : null}
                    <span className="text-sm text-slate-600">{credential.authorizedChildIds.length} {credential.authorizedChildIds.length === 1 ? "child" : "children"} · expires {formatExpiry(credential.expiresAt)}</span>
                  </div>
                  <Button disabled={!enabled || Boolean(busy) || replacementReason.trim().length < 3} onClick={() => replacePass(credential.credentialId)} size="sm" variant="primary">Revoke and replace</Button>
                </div>
              ))}
              {context.activeCredentials.length === 0 ? <p className="text-sm text-slate-600">No active pass is available to replace.</p> : null}
            </div>
          </Card>
        </section>

        <aside aria-label="Pickup credential" className={pass ? "order-first space-y-4 xl:order-none" : "space-y-4"}>
          <Card className="overflow-hidden border-ink bg-white">
            <div className="bg-ink px-5 py-4 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-sun">Secure pickup pass</p>
              <h2 className="mt-1 text-lg font-extrabold">{context.service.name}</h2>
            </div>
            {pass ? (
              <div className="p-5 text-center">
                <div className="mx-auto w-fit rounded-2xl border-4 border-white bg-white p-3 shadow-sm">
                  <QRCodeSVG aria-label="Secure scannable pickup credential" level="M" marginSize={1} size={220} title="Secure scannable pickup credential" value={pass.credential} />
                </div>
                <p className="mt-5 text-xs font-bold uppercase tracking-widest text-slate-500">Security code</p>
                <p className="mt-1 font-mono text-3xl font-black tracking-[0.18em] text-ink">{pass.shortCode.replace(/(\d{3})\s?(\d{3})/, "$1 $2")}</p>
                <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-left">
                  {pass.authorizedChildIds.map((childId) => <p className="flex items-center gap-2 text-sm font-bold" key={childId}><CheckCircle2 aria-hidden="true" className="size-4 text-emerald-600" /> {childById.get(childId)?.preferredName ?? "Authorized child"}</p>)}
                </div>
                <p className="mt-4 text-xs text-slate-500">Expires {formatExpiry(pass.expiresAt)}. The token is not stored in Firestore or browser storage.</p>
              </div>
            ) : (
              <div className="p-8 text-center">
                <KeyRound aria-hidden="true" className="mx-auto size-10 text-slate-300" />
                <p className="mt-3 font-bold">No displayable pass</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">Issue a pass, or replace a lost pass, to display its one-time secret.</p>
              </div>
            )}
          </Card>
          <Card className="border-amber-200 bg-amber-50 p-4 shadow-none">
            <div className="flex gap-3">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-700" />
              <p className="text-sm leading-6 text-amber-900"><strong className="block">Keep the full QR private</strong>Staff must scan the QR and confirm the receiving adult. Do not send the short code by itself.</p>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
