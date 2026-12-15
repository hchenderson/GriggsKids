"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { Building2, Check, Copy, Loader2, Save, ShieldCheck, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";

import { permissionsForRoles, type Branding, type CreateStaffInvitationInput, type FeatureFlags, type OrganizationSettings, type Permission, type Role, type UpdateStaffMembershipInput } from "@griggs-kids/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices } from "@/lib/firebase/client";
import {
  cancelStaffInvitationCommand,
  createStaffInvitationCommand,
  saveOrganizationSettingsCommand,
  uploadBrandingAssetCommand,
  updateStaffMembershipCommand
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

const allFeatures: FeatureFlags = {
  families: true, check_in: true, classrooms: true, volunteers: true, scheduling: true,
  community: true, communications: true, calendar: true, events: true, curriculum: true,
  forms: true, reporting: true, branding: true, migration: true, kiosks: true,
  emergency: true, audit: true, system_health: true
};

const defaultSettings: OrganizationSettings = {
  organizationName: "",
  ministryName: "",
  timeZone: "America/New_York",
  contact: { email: "", phone: "", website: "" },
  address: { line1: "", line2: "", city: "", region: "", postalCode: "", country: "United States" },
  defaultService: { durationMinutes: 90, startTime: "10:00", checkInOpenMinutesBefore: 90, checkInCloseMinutesAfter: 120, pickupOpenMinutesAfter: -5, pickupCloseMinutesAfter: 180 },
  checkIn: { preCheckInEnabled: true, requirePhysicalArrival: true, allowLateArrival: true },
  pickup: { requireCredential: true, administrativeExceptionsAllowed: false },
  classroom: { recommendByAge: true, recommendByGrade: true, requireCapacity: true },
  notifications: { inAppEnabled: true, neutralLockScreenContent: true },
  reporting: { absenceThresholdServices: 2 }
};

const defaultBranding: Branding = { displayName: "Griggs Kids", shortName: "GK", primaryColor: "#167F83", accentColor: "#E36548", surfaceColor: "#F4F7F9", logoPath: null, assets: { primary: null, horizontal: null, vertical: null, icon: null } };

const editableFeatures: Array<[keyof FeatureFlags, string]> = [
  ["families", "Family directory"], ["classrooms", "Classrooms"], ["volunteers", "Volunteers"],
  ["scheduling", "Volunteer scheduling"], ["community", "Community"], ["communications", "Communications"],
  ["calendar", "Calendar and services"], ["events", "Events"], ["curriculum", "Curriculum"],
  ["forms", "Digital forms"], ["reporting", "Reporting"], ["branding", "Branding"], ["migration", "Migration"],
  ["kiosks", "Kiosk operations"], ["system_health", "System health"]
];

const managedRoles: Array<[Role, string]> = [
  ["organization_owner", "Organization owner"], ["ministry_admin", "Ministry administrator"],
  ["teacher", "Classroom teacher"], ["volunteer", "Volunteer"], ["parent", "Parent relationship"]
];

const operationalPermissions: Array<[Permission, string]> = [
  ["attendance.checkin", "Check-in desk"], ["attendance.arrival.confirm", "Confirm physical arrival"],
  ["attendance.pickup.request", "Request pickup"], ["classrooms.manage", "Manage classrooms"],
  ["assistance.manage", "Manage parent assistance"], ["incidents.manage", "Manage incidents"],
  ["emergency.reconcile", "Reconcile emergency rosters"]
];

type StaffRow = {
  id: string;
  displayName: string;
  email: string;
  roles: Role[];
  additionalPermissions: Permission[];
  assignedClassroomIds: string[];
  status: "active" | "suspended" | "revoked";
  permissionVersion: number;
};

type InvitationRow = { id: string; displayName: string; intendedEmail: string; roles: Role[]; status: string; expiresAt: Date | null };

function readSettings(data: Record<string, unknown>): OrganizationSettings {
  const stored = (data.settings ?? {}) as Partial<OrganizationSettings>;
  return {
    ...defaultSettings,
    ...stored,
    organizationName: String(data.name ?? stored.organizationName ?? ""),
    timeZone: String(data.timeZone ?? stored.timeZone ?? defaultSettings.timeZone),
    contact: { ...defaultSettings.contact, ...(stored.contact ?? {}) },
    address: { ...defaultSettings.address, ...(stored.address ?? {}) },
    defaultService: { ...defaultSettings.defaultService, ...(stored.defaultService ?? {}) },
    checkIn: { ...defaultSettings.checkIn, ...(stored.checkIn ?? {}) },
    pickup: { ...defaultSettings.pickup, ...(stored.pickup ?? {}) },
    classroom: { ...defaultSettings.classroom, ...(stored.classroom ?? {}) },
    notifications: { ...defaultSettings.notifications, ...(stored.notifications ?? {}) },
    reporting: { ...defaultSettings.reporting, ...(stored.reporting ?? {}) }
  };
}

function readBranding(data: Record<string, unknown>): Branding {
  const stored = (data.branding ?? {}) as Partial<Branding>;
  return { ...defaultBranding, ...stored, surfaceColor: String(stored.surfaceColor ?? defaultBranding.surfaceColor), logoPath: stored.logoPath ?? null, assets: { ...defaultBranding.assets, ...(stored.assets ?? {}) } };
}

function ReportingPolicyEditor({ value, onChange }: { value: OrganizationSettings["reporting"]; onChange: (value: OrganizationSettings["reporting"]) => void }) {
  return <Card className="p-5 sm:p-6"><h2 className="font-extrabold">Reporting defaults</h2><p className="mt-1 text-sm text-slate-500">Absence planning signals count recorded no-shows only; cancelled services, ineligible children, and missing history are not inferred as absences.</p><label className="mt-4 block max-w-xs"><span className="label">Absence threshold (services)</span><input className="input" min="1" max="12" type="number" value={value.absenceThresholdServices} onChange={(event) => onChange({ absenceThresholdServices: Number(event.target.value) })} /></label></Card>;
}
async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  return btoa(binary);
}

function contrastRatio(first: string, second: string): number {
  const channel = (value: string, offset: number) => { const raw = Number.parseInt(value.slice(offset, offset + 2), 16) / 255; return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4; };
  const luminance = (value: string) => 0.2126 * channel(value, 1) + 0.7152 * channel(value, 3) + 0.0722 * channel(value, 5);
  const lighter = Math.max(luminance(first), luminance(second)); const darker = Math.min(luminance(first), luminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function BrandingEditor({ branding, onChange }: { branding: Branding; onChange: (value: Branding) => void }) {
  return <Card className="overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-extrabold">Branding and appearance</h2><p className="mt-1 text-sm text-slate-500">Use approved ministry colors and names. Safeguarding status colors remain controlled by the application.</p></div><Badge tone="neutral">Organization-wide</Badge></div></div><div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6"><label><span className="label">Display name</span><input className="input" maxLength={120} value={branding.displayName} onChange={(event) => onChange({ ...branding, displayName: event.target.value })} /></label><label><span className="label">Short name</span><input className="input" maxLength={40} value={branding.shortName} onChange={(event) => onChange({ ...branding, shortName: event.target.value })} /></label><label><span className="label">Primary color</span><input className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" type="color" value={branding.primaryColor} onChange={(event) => onChange({ ...branding, primaryColor: event.target.value.toUpperCase() })} /></label><label><span className="label">Accent color</span><input className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" type="color" value={branding.accentColor} onChange={(event) => onChange({ ...branding, accentColor: event.target.value.toUpperCase() })} /></label><label><span className="label">Surface color</span><input className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-1" type="color" value={branding.surfaceColor} onChange={(event) => onChange({ ...branding, surfaceColor: event.target.value.toUpperCase() })} /></label><label><span className="label">Approved logo path</span><input className="input" placeholder="Optional Firebase Storage path" value={branding.logoPath ?? ""} onChange={(event) => onChange({ ...branding, logoPath: event.target.value || null })} /><span className="field-help">Asset upload and favicon generation remain separate acceptance work.</span></label></div><div className="border-t border-slate-100 p-5 sm:p-6" style={{ backgroundColor: branding.surfaceColor }}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Contrast preview</p><div className="mt-3 flex flex-wrap items-center gap-3"><span className="rounded-xl px-4 py-3 text-sm font-bold text-white" style={{ backgroundColor: branding.primaryColor }}>Primary navigation</span><span className="rounded-xl px-4 py-3 text-sm font-bold text-white" style={{ backgroundColor: branding.accentColor }}>Accent action</span><span className="text-sm font-semibold text-slate-700">Primary contrast: {contrastRatio(branding.primaryColor, "#FFFFFF").toFixed(2)}:1 · Accent contrast: {contrastRatio(branding.accentColor, "#FFFFFF").toFixed(2)}:1</span></div><p className="mt-2 text-xs text-slate-500">The server rejects primary contrast below 4.5:1 or accent contrast below 3:1.</p></div></Card>;
}

export function OrganizationAdministration() {
  const organizationId = getConfiguredOrganizationId();
  const { auth, db } = getFirebaseServices();
  const [canManage, setCanManage] = useState(false);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [settings, setSettings] = useState<OrganizationSettings>(defaultSettings);
  const [branding, setBranding] = useState<Branding>(defaultBranding);
  const [features, setFeatures] = useState<FeatureFlags>(allFeatures);
  const [members, setMembers] = useState<StaffRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [classroomIds, setClassroomIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [memberDraft, setMemberDraft] = useState<StaffRow | null>(null);
  const [search, setSearch] = useState("");
  const [invitation, setInvitation] = useState({ displayName: "", intendedEmail: "", roles: ["teacher"] as Role[], assignedClassroomIds: "", expiresInDays: 7 });
  const [invitationToken, setInvitationToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brandingUploadBusy, setBrandingUploadBusy] = useState(false);

  useEffect(() => {
    if (!organizationId) return;
    const organizationRef = doc(db, "organizations", organizationId);
    const stopOrganization = onSnapshot(organizationRef, (snapshot) => {
      setSettings(readSettings(snapshot.data() ?? {}));
      setBranding(readBranding(snapshot.data() ?? {}));
      const storedFeatures = snapshot.get("features") as Partial<FeatureFlags> | undefined;
      setFeatures(snapshot.get("featureFlagsConfigured") === true ? { ...allFeatures, ...storedFeatures } : allFeatures);
    }, () => setError("Organization settings could not be loaded."));
    const stopClassrooms = onSnapshot(collection(db, "organizations", organizationId, "classrooms"), (snapshot) => setClassroomIds(snapshot.docs.filter((item) => item.get("status") === "active").map((item) => item.id)));
    let stopMember: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMember?.();
      stopMember = undefined;
      if (!user) { setCanManage(false); setCanManageMembers(false); return; }
      stopMember = onSnapshot(doc(db, "organizations", organizationId, "members", user.uid), (member) => {
        const roles = (member.get("roles") as string[] | undefined) ?? [];
        const active = member.get("status") === "active";
        setCanManage(active && (roles.includes("organization_owner") || roles.includes("ministry_admin")));
        setCanManageMembers(active && roles.includes("organization_owner"));
      }, () => { setCanManage(false); setCanManageMembers(false); });
    });
    const stopMembers = onSnapshot(collection(db, "organizations", organizationId, "members"), (snapshot) => {
      setMembers(snapshot.docs.map((item) => ({
        id: item.id,
        displayName: String(item.get("displayName") ?? item.id),
        email: String(item.get("email") ?? ""),
        roles: ((item.get("roles") as string[] | undefined) ?? []).filter((role): role is Role => managedRoles.some(([value]) => value === role)),
        additionalPermissions: ((item.get("additionalPermissions") as string[] | undefined) ?? []) as Permission[],
        assignedClassroomIds: (item.get("assignedClassroomIds") as string[] | undefined) ?? [],
        status: item.get("status") === "suspended" || item.get("status") === "revoked" ? item.get("status") : "active",
        permissionVersion: Number(item.get("permissionVersion") ?? 0)
      })));
    }, () => setError("Staff directory could not be loaded."));
    const stopInvitations = onSnapshot(collection(db, "organizations", organizationId, "staffInvitations"), (snapshot) => setInvitations(snapshot.docs.map((item) => ({ id: item.id, displayName: String(item.get("displayName") ?? "Invitee"), intendedEmail: String(item.get("intendedEmail") ?? ""), roles: (item.get("roles") as Role[] | undefined) ?? [], status: String(item.get("status") ?? "unknown"), expiresAt: item.get("expiresAt") instanceof Date ? item.get("expiresAt") as Date : null }))));
    return () => { stopOrganization(); stopClassrooms(); stopAuth(); stopMember?.(); stopMembers(); stopInvitations(); };
  }, [auth, db, organizationId]);

  const visibleMembers = useMemo(() => members.filter((member) => `${member.displayName} ${member.email} ${member.roles.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [members, search]);
  const selectedMember = memberDraft ?? (selectedId ? members.find((member) => member.id === selectedId) ?? null : null);
  const effectivePermissions = selectedMember ? permissionsForRoles(selectedMember.roles).size + selectedMember.additionalPermissions.length : 0;

  async function saveSettings() {
    if (!organizationId || !canManage) return;
    setBusy("settings"); setError(null); setMessage(null);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "save_organization_settings",
        execute: (idempotencyKey) => saveOrganizationSettingsCommand({ organizationId, idempotencyKey, settings, features, branding })
      });
      if (outcome.status === "unknown") { setMessage("The settings save outcome is unknown. Refresh or ask an administrator to verify the authoritative settings before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setMessage("Organization settings and branding saved and audited.");
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Organization settings could not be saved."); }
    finally { setBusy(null); }
  }

  async function uploadBrandingAsset(event: ChangeEvent<HTMLInputElement>, variant: "primary" | "horizontal" | "vertical" | "icon") {
    const file = event.target.files?.[0];
    if (!organizationId || !file) return;
    setBrandingUploadBusy(true); setError(null); setMessage(null);
    try {
      if (!(["image/jpeg", "image/png", "image/webp"] as string[]).includes(file.type)) throw new Error("Choose a PNG, JPEG, or WebP image.");
      const result = await uploadBrandingAssetCommand({ organizationId, idempotencyKey: crypto.randomUUID(), variant, contentType: file.type as "image/jpeg" | "image/png" | "image/webp", fileName: file.name, dataBase64: await fileToBase64(file) });
      setBranding((current) => ({ ...current, logoPath: result.storagePath, assets: { ...current.assets, [variant]: result.storagePath } }));
      setMessage(`${variant} branding asset processed securely. Save organization settings to retain the selected colors and names.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Branding asset could not be processed."); }
    finally { setBrandingUploadBusy(false); event.target.value = ""; }
  }

  async function saveMember() {
    if (!organizationId || !canManageMembers || !selectedMember) return;
    setBusy("member"); setError(null); setMessage(null);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "update_staff_membership",
        execute: (idempotencyKey) => updateStaffMembershipCommand({ organizationId, targetUserId: selectedMember.id, expectedPermissionVersion: selectedMember.permissionVersion, idempotencyKey, roles: selectedMember.roles as UpdateStaffMembershipInput["roles"], additionalPermissions: selectedMember.additionalPermissions, assignedClassroomIds: selectedMember.assignedClassroomIds, status: selectedMember.status })
      });
      if (outcome.status === "unknown") { setMessage("The membership change outcome is unknown. Verify the member's authoritative status before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setMessage("Staff membership updated. Existing sessions will be rechecked against the new version."); setMemberDraft(null);
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Staff membership could not be updated."); }
    finally { setBusy(null); }
  }

  async function createInvitation() {
    if (!organizationId || !canManageMembers) return;
    setBusy("invitation"); setError(null); setMessage(null); setInvitationToken(null);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "create_staff_invitation",
        execute: (idempotencyKey) => createStaffInvitationCommand({ organizationId, idempotencyKey, intendedEmail: invitation.intendedEmail, displayName: invitation.displayName, roles: invitation.roles as CreateStaffInvitationInput["roles"], additionalPermissions: [], assignedClassroomIds: invitation.assignedClassroomIds.split(",").map((value) => value.trim()).filter(Boolean), expiresAt: new Date(Date.now() + invitation.expiresInDays * 86400000).toISOString() })
      });
      if (outcome.status === "unknown") { setMessage("The invitation outcome is unknown. Verify the invitation list before retrying; no new token was displayed."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      if (!outcome.value.invitationToken) {
        setMessage("The invitation already exists, but its one-time token is no longer available. Cancel it and create a new invitation through the approved private channel.");
        return;
      }
      setInvitationToken(outcome.value.invitationToken); setMessage("Invitation created. Share the token only through an approved private channel.");
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Invitation could not be created."); }
    finally { setBusy(null); }
  }

  async function cancelInvitation(invitationId: string) {
    if (!organizationId || !canManageMembers) return;
    setBusy(`cancel-${invitationId}`); setError(null);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "cancel_staff_invitation",
        execute: (idempotencyKey) => cancelStaffInvitationCommand({ organizationId, invitationId, idempotencyKey })
      });
      if (outcome.status === "unknown") { setMessage("The invitation cancellation outcome is unknown. Refresh the invitation list before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setMessage("Invitation cancelled.");
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Invitation could not be cancelled."); }
    finally { setBusy(null); }
  }

  if (!canManage) return <Card className="p-6 text-sm text-slate-600">Organization administration requires an active owner or ministry administrator membership.</Card>;
  return <div className="space-y-6">
    <BrandingEditor branding={branding} onChange={setBranding} />
    <ReportingPolicyEditor value={settings.reporting} onChange={(reporting) => setSettings({ ...settings, reporting })} />
    <Card className="p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-extrabold">Approved logo assets</h2><p className="mt-1 text-sm text-slate-500">Uploads are validated, metadata-stripped, compressed to WebP, and stored in an organization-scoped private path. The app never accepts arbitrary HTML or script assets.</p></div><Badge tone="neutral">Admin only</Badge></div><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{(["primary", "horizontal", "vertical", "icon"] as const).map((variant) => <label key={variant}><span className="label capitalize">{variant} logo</span><input accept="image/jpeg,image/png,image/webp" className="input text-sm" disabled={brandingUploadBusy} onChange={(event) => void uploadBrandingAsset(event, variant)} type="file" /></label>)}</div><p className="mt-3 text-xs text-slate-500">PWA installed-app icon replacement remains platform-dependent; the saved asset is available to approved application surfaces.</p></Card>
    {message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
    {error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}
    <Card className="overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-center gap-2"><Building2 className="size-5 text-ocean-700" /><h2 className="text-xl font-extrabold">Organization profile</h2></div><p className="mt-1 text-sm text-slate-500">These organization-wide defaults are separate from individual account preferences.</p></div><div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
      <label><span className="label">Organization name</span><input className="input" value={settings.organizationName} onChange={(event) => setSettings({ ...settings, organizationName: event.target.value })} /></label>
      <label><span className="label">Ministry name</span><input className="input" value={settings.ministryName} onChange={(event) => setSettings({ ...settings, ministryName: event.target.value })} /></label>
      <label><span className="label">Contact email</span><input className="input" type="email" value={settings.contact.email} onChange={(event) => setSettings({ ...settings, contact: { ...settings.contact, email: event.target.value } })} /></label>
      <label><span className="label">Contact phone</span><input className="input" value={settings.contact.phone} onChange={(event) => setSettings({ ...settings, contact: { ...settings.contact, phone: event.target.value } })} /></label>
      <label><span className="label">Time zone</span><input className="input" value={settings.timeZone} onChange={(event) => setSettings({ ...settings, timeZone: event.target.value })} /><span className="field-help">Use an IANA time zone, such as America/New_York.</span></label>
      <label><span className="label">Website</span><input className="input" type="url" value={settings.contact.website} onChange={(event) => setSettings({ ...settings, contact: { ...settings.contact, website: event.target.value } })} /></label>
      <label><span className="label">Address</span><input className="input" value={settings.address.line1} onChange={(event) => setSettings({ ...settings, address: { ...settings.address, line1: event.target.value } })} /></label>
      <label><span className="label">Address line 2</span><input className="input" value={settings.address.line2} onChange={(event) => setSettings({ ...settings, address: { ...settings.address, line2: event.target.value } })} /></label>
      <label><span className="label">City</span><input className="input" value={settings.address.city} onChange={(event) => setSettings({ ...settings, address: { ...settings.address, city: event.target.value } })} /></label>
      <label><span className="label">Region / state</span><input className="input" value={settings.address.region} onChange={(event) => setSettings({ ...settings, address: { ...settings.address, region: event.target.value } })} /></label>
      <label><span className="label">Postal code</span><input className="input" value={settings.address.postalCode} onChange={(event) => setSettings({ ...settings, address: { ...settings.address, postalCode: event.target.value } })} /></label>
    </div><div className="border-t border-slate-100 p-5 sm:p-6"><h3 className="font-extrabold">Default service configuration</h3><div className="mt-4 grid gap-4 sm:grid-cols-3"><label><span className="label">Default start time</span><input className="input" type="time" value={settings.defaultService.startTime} onChange={(event) => setSettings({ ...settings, defaultService: { ...settings.defaultService, startTime: event.target.value } })} /></label><label><span className="label">Duration (minutes)</span><input className="input" type="number" value={settings.defaultService.durationMinutes} onChange={(event) => setSettings({ ...settings, defaultService: { ...settings.defaultService, durationMinutes: Number(event.target.value) } })} /></label><label><span className="label">Check-in opens (minutes before)</span><input className="input" type="number" value={settings.defaultService.checkInOpenMinutesBefore} onChange={(event) => setSettings({ ...settings, defaultService: { ...settings.defaultService, checkInOpenMinutesBefore: Number(event.target.value) } })} /></label></div></div><div className="border-t border-slate-100 p-5 sm:p-6"><h3 className="font-extrabold">Operational safeguards</h3><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.checkIn.preCheckInEnabled} type="checkbox" onChange={(event) => setSettings({ ...settings, checkIn: { ...settings.checkIn, preCheckInEnabled: event.target.checked } })} /> Allow parent pre-check-in</label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.checkIn.requirePhysicalArrival} type="checkbox" onChange={(event) => setSettings({ ...settings, checkIn: { ...settings.checkIn, requirePhysicalArrival: event.target.checked } })} /> Require physical classroom arrival</label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.checkIn.allowLateArrival} type="checkbox" onChange={(event) => setSettings({ ...settings, checkIn: { ...settings.checkIn, allowLateArrival: event.target.checked } })} /> Allow staff review of late arrival</label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.pickup.requireCredential} disabled type="checkbox" /> Require a verified pickup credential</label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.classroom.recommendByAge} type="checkbox" onChange={(event) => setSettings({ ...settings, classroom: { ...settings.classroom, recommendByAge: event.target.checked } })} /> Recommend classrooms by age</label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={settings.classroom.recommendByGrade} type="checkbox" onChange={(event) => setSettings({ ...settings, classroom: { ...settings.classroom, recommendByGrade: event.target.checked } })} /> Recommend classrooms by grade</label></div></div><div className="border-t border-slate-100 p-5 sm:p-6"><h3 className="font-extrabold">Enabled features</h3><p className="mt-1 text-sm text-slate-500">Check-in, emergency operations, and audit history are mandatory safeguarding features.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{editableFeatures.map(([key, label]) => <label className="flex items-center gap-2 text-sm font-semibold" key={key}><input checked={features[key]} type="checkbox" onChange={(event) => setFeatures({ ...features, [key]: event.target.checked })} />{label}</label>)}<label className="flex items-center gap-2 text-sm font-semibold text-slate-500"><input checked disabled type="checkbox" /> Check-in and pickup</label><label className="flex items-center gap-2 text-sm font-semibold text-slate-500"><input checked disabled type="checkbox" /> Emergency operations</label><label className="flex items-center gap-2 text-sm font-semibold text-slate-500"><input checked disabled type="checkbox" /> Audit history</label></div></div><div className="border-t border-slate-100 p-5 sm:p-6"><Button disabled={busy === "settings"} onClick={() => void saveSettings()} variant="ocean">{busy === "settings" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Save organization settings</Button></div></Card>

    <Card className="overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-center gap-2"><ShieldCheck className="size-5 text-ocean-700" /><h2 className="text-xl font-extrabold">Staff directory</h2></div><p className="mt-1 text-sm text-slate-500">Memberships, roles, and classroom scope are separate from household access grants.</p></div><div className="border-b border-slate-100 p-5 sm:p-6"><input className="input max-w-md" placeholder="Search staff by name, email, or role" value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_22rem]"><div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{visibleMembers.map((member) => <button className={`flex w-full items-center justify-between gap-3 p-4 text-left ${selectedId === member.id ? "bg-ocean-50" : "hover:bg-slate-50"}`} key={member.id} onClick={() => { setSelectedId(member.id); setMemberDraft({ ...member }); }} type="button"><span className="min-w-0"><span className="block truncate font-bold">{member.displayName}</span><span className="block truncate text-xs text-slate-500">{member.email || member.id}</span></span><span className="flex shrink-0 items-center gap-2"><Badge tone={member.status === "active" ? "success" : "warning"}>{member.status}</Badge><span className="text-xs text-slate-500">{member.roles.filter((role) => role !== "parent").join(", ") || "Parent only"}</span></span></button>)}{visibleMembers.length === 0 ? <p className="p-5 text-sm text-slate-600">No staff memberships match this search.</p> : null}</div>{selectedMember ? <div className="rounded-xl border border-slate-200 p-4"><h3 className="font-extrabold">Edit membership</h3><p className="mt-1 text-xs text-slate-500">Effective permissions: {effectivePermissions}. Changes are versioned immediately.</p><div className="mt-4 space-y-3"><fieldset><legend className="label">Roles</legend>{managedRoles.map(([role, label]) => <label className="mt-2 flex items-center gap-2 text-sm" key={role}><input checked={selectedMember.roles.includes(role)} disabled={!canManageMembers || role === "organization_owner" && selectedMember.id === auth.currentUser?.uid} type="checkbox" onChange={(event) => setMemberDraft({ ...selectedMember, roles: event.target.checked ? [...selectedMember.roles, role] : selectedMember.roles.filter((value) => value !== role) })} />{label}</label>)}</fieldset><fieldset><legend className="label">Operational permissions</legend>{operationalPermissions.map(([permission, label]) => <label className="mt-2 flex items-center gap-2 text-sm" key={permission}><input checked={selectedMember.additionalPermissions.includes(permission)} disabled={!canManageMembers} type="checkbox" onChange={(event) => setMemberDraft({ ...selectedMember, additionalPermissions: event.target.checked ? [...selectedMember.additionalPermissions, permission] : selectedMember.additionalPermissions.filter((value) => value !== permission) })} />{label}</label>)}</fieldset><label><span className="label">Assigned classrooms</span><input className="input" disabled={!canManageMembers} value={selectedMember.assignedClassroomIds.join(", ")} onChange={(event) => setMemberDraft({ ...selectedMember, assignedClassroomIds: event.target.value.split(",").map((value) => value.trim()).filter((value) => classroomIds.includes(value)) })} /><span className="field-help">Active classroom IDs: {classroomIds.join(", ") || "none"}</span></label><label><span className="label">Membership status</span><select className="input" disabled={!canManageMembers} value={selectedMember.status} onChange={(event) => setMemberDraft({ ...selectedMember, status: event.target.value as StaffRow["status"] })}><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></label><Button disabled={!canManageMembers || busy === "member"} onClick={() => void saveMember()} variant="ocean">{busy === "member" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save membership</Button></div></div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Select a membership to review its effective permissions.</p>}</div></Card>

    {canManageMembers ? <Card className="overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-center gap-2"><UserPlus className="size-5 text-ocean-700" /><h2 className="text-xl font-extrabold">Secure staff invitations</h2></div><p className="mt-1 text-sm text-slate-500">No email lookup or delivery is performed. Share the one-time token only through an approved private channel.</p></div><div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6"><label><span className="label">Recipient name</span><input className="input" value={invitation.displayName} onChange={(event) => setInvitation({ ...invitation, displayName: event.target.value })} /></label><label><span className="label">Recipient email</span><input className="input" type="email" value={invitation.intendedEmail} onChange={(event) => setInvitation({ ...invitation, intendedEmail: event.target.value })} /></label><label><span className="label">Classroom IDs</span><input className="input" placeholder="synthetic-nursery" value={invitation.assignedClassroomIds} onChange={(event) => setInvitation({ ...invitation, assignedClassroomIds: event.target.value })} /></label><label><span className="label">Expires in days</span><input className="input" max="14" min="1" type="number" value={invitation.expiresInDays} onChange={(event) => setInvitation({ ...invitation, expiresInDays: Number(event.target.value) })} /></label><fieldset className="sm:col-span-2"><legend className="label">Proposed roles</legend><div className="grid gap-2 sm:grid-cols-2">{managedRoles.map(([role, label]) => <label className="flex items-center gap-2 text-sm" key={role}><input checked={invitation.roles.includes(role)} type="checkbox" onChange={(event) => setInvitation({ ...invitation, roles: event.target.checked ? [...invitation.roles, role] : invitation.roles.filter((value) => value !== role) })} />{label}</label>)}</div></fieldset></div><div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-5 sm:p-6"><Button disabled={busy === "invitation"} onClick={() => void createInvitation()} variant="ocean">{busy === "invitation" ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}Create invitation</Button>{invitationToken ? <div className="w-full rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><p className="font-bold">Copy this token once and share it privately.</p><code className="mt-2 block break-all rounded bg-white p-2 text-xs">{invitationToken}</code><Button className="mt-3" onClick={() => void navigator.clipboard?.writeText(invitationToken)} size="sm" variant="secondary"><Copy className="size-4" />Copy token</Button></div> : null}</div><div className="divide-y divide-slate-100 border-t border-slate-100">{invitations.map((item) => <div className="flex flex-wrap items-center justify-between gap-3 p-4" key={item.id}><div><p className="font-bold">{item.displayName} · {item.intendedEmail}</p><p className="text-xs text-slate-500">{item.roles.join(", ")} · {item.status}</p></div>{item.status === "pending" ? <Button disabled={busy === `cancel-${item.id}`} onClick={() => void cancelInvitation(item.id)} size="sm" variant="ghost"><X className="size-4" />Cancel</Button> : null}</div>)}</div></Card> : null}
  </div>;
}
