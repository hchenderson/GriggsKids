import type { Metadata } from "next";

import { AttendanceCorrectionCenter } from "@/components/attendance/attendance-correction-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Attendance corrections" };

export default function AttendanceCorrectionsPage() {
  return (
    <>
      <PageHeader
        description="Correct authoritative attendance through independent review, immutable history, and optimistic concurrency."
        eyebrow="Safeguarding review"
        title="Attendance corrections"
      />
      <AttendanceCorrectionCenter />
    </>
  );
}
