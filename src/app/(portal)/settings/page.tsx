import type { Metadata } from "next";

import { OrganizationAdministration } from "@/components/dashboard/organization-administration";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { isFirebaseConfigured } from "@/lib/firebase/client";

export const metadata: Metadata = { title: "Organization settings" };

export default function OrganizationSettingsPage() {
  return <>
    <PageHeader description="Organization profile, operational defaults, and staff permissions are saved through audited owner and administrator commands." eyebrow="Administration" title="Organization settings" />
    {isFirebaseConfigured() ? <OrganizationAdministration /> : <Card className="p-6 text-sm text-slate-600">Connect the isolated local Firebase emulator environment to review live organization settings and staff memberships.</Card>}
  </>;
}
