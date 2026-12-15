"use client";

import { Check, Loader2 } from "lucide-react";
import { useState } from "react";

import { acceptStaffInvitationCommand } from "@/lib/firebase/commands";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function StaffInvitationAcceptance() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isFirebaseConfigured()) return null;
  async function accept() {
    setBusy(true); setMessage(null); setError(null);
    try {
      const organizationId = getConfiguredOrganizationId();
      if (!organizationId) throw new Error("The organization context is unavailable. Request a fresh invitation link.");
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "accept_staff_invitation",
        execute: (idempotencyKey) => acceptStaffInvitationCommand({ invitationToken: token.trim(), organizationId, idempotencyKey })
      });
      if (outcome.status === "unknown") { setMessage("The invitation acceptance outcome is unknown. Do not submit again; sign in again or ask an administrator to verify membership."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setMessage("Staff membership activated. Sign out and back in to refresh the organization workspace.");
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : "This invitation could not be accepted."); }
    finally { setBusy(false); }
  }
  return <Card className="mb-6 border-ocean-200 bg-ocean-50/50 p-5 sm:p-6"><h2 className="font-extrabold">Have a staff invitation?</h2><p className="mt-1 text-sm text-slate-600">Sign in with the invited email address, then paste the one-time token shared by an organization owner.</p><div className="mt-4 flex flex-col gap-3 sm:flex-row"><input className="input min-w-0 flex-1 bg-white" aria-label="Staff invitation token" placeholder="Paste invitation token" value={token} onChange={(event) => setToken(event.target.value)} /><Button disabled={busy || token.trim().length < 40} onClick={() => void accept()} variant="ocean">{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Accept invitation</Button></div>{message ? <p className="mt-3 text-sm font-semibold text-emerald-700" role="status">{message}</p> : null}{error ? <p className="mt-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}</Card>;
}
