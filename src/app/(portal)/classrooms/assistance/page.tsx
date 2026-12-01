import type { Metadata } from "next";

import { ParentAssistanceCenter } from "@/components/classrooms/parent-assistance-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Parent assistance" };

export default function ParentAssistancePage() {
  return (
    <>
      <PageHeader
        description="Discreet guardian requests with acknowledgment, escalation, resolution, and an authoritative audit trail."
        eyebrow="Live classroom operations"
        title="Parent assistance"
      />
      <ParentAssistanceCenter />
    </>
  );
}
