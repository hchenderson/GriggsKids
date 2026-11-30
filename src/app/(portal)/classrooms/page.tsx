import type { Metadata } from "next";

import { ClassroomRoster } from "@/components/dashboard/classroom-roster";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Classrooms" };

export default function ClassroomsPage() {
  return (
    <>
      <PageHeader
        description="Fast, one-handed roster actions with clear physical-attendance and staffing states."
        eyebrow="Live operations"
        title="Classrooms"
      />
      <ClassroomRoster />
    </>
  );
}
