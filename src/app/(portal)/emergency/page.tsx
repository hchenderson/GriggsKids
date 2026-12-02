import type { Metadata } from "next";

import { EmergencyCenter } from "@/components/emergency/emergency-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Emergency operations" };

export default function EmergencyOperationsPage() {
  return <><PageHeader eyebrow="Live safeguarding" title="Emergency operations" description="Snapshot physical attendance, reconcile every child and expected staff member, record room headcounts, and review offline records without treating stale data as authoritative." /><EmergencyCenter /></>;
}
