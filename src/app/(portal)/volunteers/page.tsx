import type { Metadata } from "next";

import { VolunteerManagementCenter } from "@/components/volunteers/volunteer-management-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Volunteers" };

export default function VolunteersPage() {
  return (
    <>
      <PageHeader description="Manage cleared volunteer profiles, recurring availability, service assignments, responses, substitutions, and participation history." eyebrow="Serving" title="Volunteers" />
      <VolunteerManagementCenter />
    </>
  );
}
