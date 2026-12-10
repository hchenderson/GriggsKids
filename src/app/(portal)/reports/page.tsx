import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ReportCenter } from "@/components/reports/report-center";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        description="Attendance trends and operational signals with organization-scoped, audited exports."
        eyebrow="Insights"
        title="Reports"
      />
      <ReportCenter />
    </>
  );
}
