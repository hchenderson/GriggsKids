import type { Metadata } from "next";

import { LiveOperationsCenter } from "@/components/attendance/live-operations-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Live operations" };

export default function OperationsPage() {
  return <><PageHeader description="Review service-specific attendance, physical presence, classroom headcounts, pickup requests, and reconciliation blockers from authoritative records." eyebrow="Ministry desk" title="Live operations" /><LiveOperationsCenter /></>;
}
