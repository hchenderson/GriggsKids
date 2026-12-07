import type { Metadata } from "next";

import { FamilyChangeReviewCenter } from "@/components/families/family-change-review-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Family change review" };

export default function FamilyChangesPage() {
  return <><PageHeader description="Review parent-submitted family updates without bypassing specialized guardian, custody, caregiver, medical, or pickup safeguards." eyebrow="Safeguarding review" title="Family change requests" /><FamilyChangeReviewCenter /></>;
}
