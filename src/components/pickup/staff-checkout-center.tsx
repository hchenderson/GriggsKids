"use client";

import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where
} from "firebase/firestore";
import { Camera, CheckCircle2, KeyRound, LockKeyhole, ShieldAlert } from "lucide-react";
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
  getAuthorizedClassroomsCommand,
  getClassroomRosterCommand,
  transitionAttendanceCommand,
  verifyPickupCredentialCommand
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type Service = { id: string; name: string; status: string };
type Room = { id: string; name: string };
type CheckoutRow = {
  childId: string;
  preferredName: string;
  classroomId: string;
  state: string;
  revision: number;
};
type ReleaseStatus = "idle" | "verifying" | "verified" | "releasing" | "complete" | "error";

const staffRoles = new Set(["organization_owner", "ministry_admin", "teacher"]);
const statusLabels: Record<ReleaseStatus, string> = {
  idle: "Awaiting pickup",
  verifying: "Verifying credential",
  verified: "Verification successful",
  releasing: "Release confirmation required",
  complete: "Checkout completed",
  error: "Administrative intervention required"
};

function friendlyFailure(message: string): string {
  const value = message.toLowerCase();
  if (value.includes("expired") || value.includes("revoked") || value.includes("credential")) {
    return "Credential expired or revoked. Ask the guardian to issue a replacement pass.";
  }
  if (value.includes("restriction") || value.includes("release")) {
    return "Custody restriction or release safeguard requires administrative intervention.";
  }
  if (value.includes("network") || value.includes("unavailable")) {
    return "Network failure. No release was recorded; reconnect and verify again.";
  }
  return "Verification could not be completed. Review the child and current attendance before trying again.";
}

export function StaffCheckoutCenter() {
  const organizationId = getConfiguredOrganizationId();
  const live = isFirebaseConfigured() && Boolean(organizationId);
  const [active, setActive] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [assignedRoomIds, setAssignedRoomIds] = useState<string[]>([]);
  const [isAdministrator, setIsAdministrator] = useState(false);
  const [attendanceByRoom, setAttendanceByRoom] = useState<Record<string, CheckoutRow[]>>({});
  const [childNames, setChildNames] = useState<Record<string, string>>({});
  const [selectedChildId, setSelectedChildId] = useState("");
  const [credential, setCredential] = useState("");
  const [adultName, setAdultName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [status, setStatus] = useState<ReleaseStatus>("idle");
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanFrameRef = useRef<number | null>(null);
  const pendingOperationRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (!live || !organizationId) return;
    const { auth, db } = getFirebaseServices();
    let stopMembership: (() => void) | undefined;
    let stopServices: (() => void) | undefined;
    let stopRooms: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMembership?.();
      stopServices?.();
      stopRooms?.();
      setActive(false);
      setServices([]);
      setRooms([]);
      setAssignedRoomIds([]);
      setIsAdministrator(false);
      setChildNames({});
      setAttendanceByRoom({});
      if (!user) return;
      stopMembership = onSnapshot(
        doc(db, "organizations", organizationId, "members", user.uid),
        (snapshot) => {
          const roles = (snapshot.get("roles") as string[] | undefined) ?? [];
          const isStaff = snapshot.exists() && snapshot.get("status") === "active" && roles.some((role) => staffRoles.has(role));
          const administrator = roles.some((role) => role === "organization_owner" || role === "ministry_admin");
          setActive(isStaff);
          setIsAdministrator(administrator);
          setAssignedRoomIds((snapshot.get("assignedClassroomIds") as string[] | undefined) ?? []);
          if (!isStaff) return;
          stopServices?.();
          stopRooms?.();
          stopServices = onSnapshot(collection(db, "organizations", organizationId, "serviceInstances"), (items) => {
            const next = items.docs
              .map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") }))
              .filter((item) => item.status !== "cancelled");
            setServices(next);
            setServiceId((current) => next.some((item) => item.id === current) ? current : next.find((item) => item.status === "open")?.id ?? next[0]?.id ?? "");
          });
          stopRooms = () => undefined;
          void getAuthorizedClassroomsCommand({ organizationId }).then(({ classrooms }) => setRooms(classrooms)).catch(() => setError("Classroom configuration is unavailable."));
        },
        () => setActive(false)
      );
    });
    return () => {
      stopAuth();
      stopMembership?.();
      stopServices?.();
      stopRooms?.();
    };
  }, [live, organizationId]);

  const visibleRooms = useMemo(
    () => isAdministrator ? rooms : rooms.filter((room) => assignedRoomIds.includes(room.id)),
    [assignedRoomIds, isAdministrator, rooms]
  );

  useEffect(() => {
    if (!live || !active || !organizationId || !serviceId || visibleRooms.length === 0) return;
    const { db } = getFirebaseServices();
    const stops: Array<() => void> = [];
    const nextAttendance: Record<string, CheckoutRow[]> = {};
    for (const room of visibleRooms) {
      const attendance = collection(db, "organizations", organizationId, "serviceInstances", serviceId, "attendance");
      stops.push(onSnapshot(query(attendance, where("classroomId", "==", room.id), where("state", "in", ["present", "pickup_requested"])), (snapshot) => {
        nextAttendance[room.id] = snapshot.docs.map((item) => ({
          childId: item.id,
          preferredName: childNames[item.id] ?? "Child",
          classroomId: room.id,
          state: String(item.get("state") ?? "present"),
          revision: Number(item.get("revision") ?? 0)
        }));
        setAttendanceByRoom({ ...nextAttendance });
      }, () => setError("The live roster is unavailable. No checkout was authorized.")));
    }
    return () => stops.forEach((stop) => stop());
  }, [active, childNames, live, organizationId, serviceId, visibleRooms]);

  useEffect(() => {
    if (!live || !active || !organizationId || !serviceId || visibleRooms.length === 0) return;
    let cancelled = false;
    void Promise.all(visibleRooms.map((room) => getClassroomRosterCommand({ organizationId, serviceInstanceId: serviceId, classroomId: room.id })))
      .then((projections) => {
        if (cancelled) return;
        setChildNames(Object.fromEntries(projections.flatMap((projection) => projection.rows.map((row) => [row.childId, row.preferredName]))));
      })
      .catch(() => { if (!cancelled) setError("The authorized roster projection is unavailable. No checkout was authorized."); });
    return () => { cancelled = true; };
  }, [active, live, organizationId, serviceId, visibleRooms]);

  const rows = useMemo(() => Object.values(attendanceByRoom).flat().map((row) => ({ ...row, preferredName: childNames[row.childId] ?? row.preferredName })), [attendanceByRoom, childNames]);
  const selected = rows.find((row) => row.childId === selectedChildId) ?? null;

  function resetVerification() {
    pendingOperationRef.current = null;
    setStatus("idle");
    setVerificationId(null);
    setMessage(null);
    setError(null);
  }

  const stopScanner = useCallback(() => {
    if (scanFrameRef.current !== null) cancelAnimationFrame(scanFrameRef.current);
    scanFrameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => () => stopScanner(), [stopScanner]);

  async function startScanner() {
    setError(null);
    if (!("mediaDevices" in navigator) || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera scanning is unavailable in this browser. Use the accessible manual credential field.");
      return;
    }
    const BarcodeDetectorCtor = (window as Window & { BarcodeDetector?: new () => { detect(video: HTMLVideoElement): Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
    if (!BarcodeDetectorCtor) {
      setError("QR detection is unavailable in this browser. Use the accessible manual credential field.");
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (!videoRef.current) return;
      videoRef.current.srcObject = streamRef.current;
      await videoRef.current.play();
      const detector = new BarcodeDetectorCtor();
      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        const results = await detector.detect(videoRef.current).catch(() => []);
        if (results[0]?.rawValue) {
          setCredential(results[0].rawValue);
          setMessage("QR captured. Review the child and choose Verify credential.");
          stopScanner();
          return;
        }
        scanFrameRef.current = requestAnimationFrame(() => void scan());
      };
      void scan();
    } catch {
      stopScanner();
      setError("Camera permission or access was unavailable. Use the accessible manual credential field.");
    }
  }

  async function verify() {
    if (!organizationId || !serviceId || !selected || !credential.trim() || status === "verifying") return;
    setStatus("verifying");
    setError(null);
    setMessage(null);
    const signature = `verify:${organizationId}:${serviceId}:${selected.childId}:${credential.trim()}`;
    const operation = pendingOperationRef.current?.signature === signature
      ? pendingOperationRef.current
      : { signature, key: crypto.randomUUID() };
    pendingOperationRef.current = operation;
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "verify_pickup_credential",
        idempotencyKey: operation.key,
        execute: (key) => verifyPickupCredentialCommand({ organizationId, serviceInstanceId: serviceId, childId: selected.childId, credential: credential.trim(), idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setStatus("error"); setError("Credential verification outcome is unknown. Do not release the child; review the attendance record or request administrative intervention."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      const result = outcome.value;
      setVerificationId(result.verificationId);
      setStatus("verified");
      setMessage("Verification successful. Confirm the receiving adult before final release.");
    } catch (caught) {
      setVerificationId(null);
      setStatus("error");
      setError(friendlyFailure(caught instanceof Error ? caught.message : "verification failed"));
    }
  }

  async function release() {
    if (!organizationId || !serviceId || !selected || adultName.trim().length < 2 || status === "releasing") return;
    if (!verificationId) return;
    setStatus("releasing");
    setError(null);
    const signature = `release:${organizationId}:${serviceId}:${selected.childId}:${verificationId}:${adultName.trim()}:${relationship.trim()}`;
    const operation = pendingOperationRef.current?.signature === signature
      ? pendingOperationRef.current
      : { signature, key: crypto.randomUUID() };
    pendingOperationRef.current = operation;
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "transition_attendance",
        idempotencyKey: operation.key,
        execute: (key) => transitionAttendanceCommand({
          organizationId,
          serviceInstanceId: serviceId,
          childId: selected.childId,
          action: "complete_checkout",
          pickupVerificationId: verificationId,
          pickupRelease: { verificationMethod: "digital_credential", receivingAdultName: adultName.trim(), receivingAdultRelationship: relationship.trim() || undefined },
          idempotencyKey: key
        })
      });
      if (outcome.status === "unknown") { setStatus("error"); setError("Final release outcome is unknown. Do not repeat the release; confirm the child’s current attendance or escalate to administration."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setStatus("complete");
      setMessage("Checkout completed and immutable release evidence was recorded.");
      setCredential("");
      setVerificationId(null);
      pendingOperationRef.current = null;
    } catch (caught) {
      setStatus("error");
      setError(friendlyFailure(caught instanceof Error ? caught.message : "release failed"));
    }
  }

  if (!live || !active) return null;

  return (
    <Card className="mt-5 border-ink bg-white p-5 sm:p-6" aria-labelledby="staff-checkout-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-ocean-700">Ministry desk</p>
          <h2 className="mt-1 text-xl font-extrabold" id="staff-checkout-title">Secure staff checkout</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Select the live child, scan the full QR credential, then confirm the receiving adult. A short matching code never authorizes release.</p>
        </div>
        <Badge tone={status === "complete" ? "success" : status === "error" ? "danger" : "info"}>{statusLabels[status]}</Badge>
      </div>

      {message ? <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
      {error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold">Service<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => { setServiceId(event.target.value); setAttendanceByRoom({}); resetVerification(); }} value={serviceId}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.status}</option>)}</select></label>
        <label className="grid gap-2 text-sm font-bold">Child awaiting pickup<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => { setSelectedChildId(event.target.value); resetVerification(); }} value={selectedChildId}><option value="">Select a live child</option>{rows.map((row) => <option key={row.childId} value={row.childId}>{row.preferredName} · {row.state.replaceAll("_", " ")}</option>)}</select></label>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <label className="grid gap-2 text-sm font-bold">Full QR credential or opaque credential
            <textarea className="min-h-24 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs" onChange={(event) => { setCredential(event.target.value); if (status !== "idle") resetVerification(); }} placeholder="Paste or type the full credential; the short code is not accepted." value={credential} />
          </label>
          <div className="flex flex-wrap gap-2"><Button disabled={!selected || !credential.trim() || status === "verifying"} onClick={() => void verify()} variant="ocean"><KeyRound aria-hidden="true" className="size-4" /> Verify credential</Button><Button onClick={() => void startScanner()} variant="secondary"><Camera aria-hidden="true" className="size-4" /> Scan with camera</Button><Button onClick={stopScanner} variant="ghost">Stop camera</Button></div>
          <video aria-label="QR scanner camera preview" className="aspect-video w-full rounded-2xl bg-ink object-cover" muted playsInline ref={videoRef} />
          {selected ? <p className="flex items-center gap-2 text-sm text-slate-600"><LockKeyhole aria-hidden="true" className="size-4" /> Current attendance revision {selected.revision}; final release rechecks it transactionally.</p> : <p className="text-sm text-slate-600">A child selection is required before credential verification.</p>}
        </div>

        <div className="space-y-4 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center gap-2 font-bold"><ShieldAlert aria-hidden="true" className="size-4 text-amber-700" /> Release confirmation</div>
          <label className="grid gap-2 text-sm font-bold">Receiving adult name<input className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setAdultName(event.target.value)} value={adultName} /></label>
          <label className="grid gap-2 text-sm font-bold">Relationship (optional)<input className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setRelationship(event.target.value)} value={relationship} /></label>
          <Button className="w-full" disabled={status !== "verified" || adultName.trim().length < 2} onClick={() => void release()} variant="primary"><CheckCircle2 aria-hidden="true" className="size-4" /> Confirm authorized release</Button>
          <p className="border-t border-slate-200 pt-4 text-xs text-slate-600">Credential-free exceptions are unavailable. Use a current authorized pass or stop and follow the approved safeguarding procedure.</p>
        </div>
      </div>
    </Card>
  );
}
