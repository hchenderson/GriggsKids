import type { Metadata } from "next";

import { IncidentCenter } from "@/components/classrooms/incident-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Incident reporting" };

export default function IncidentReportingPage() {
  return (
    <>
      <PageHeader
        description="Submit restricted safeguarding reports and preserve administrative review, amendments, guardian contact, resolution, and audit history."
        eyebrow="Safeguarding operations"
        title="Incident reporting"
      />
      <IncidentCenter />
    </>
  );
}
