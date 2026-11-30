import type { Metadata } from "next";

import { RegistrationReviewQueue } from "@/components/families/registration-review-queue";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Registration review" };

export default function RegistrationReviewPage() {
  return (
    <>
      <PageHeader
        description="Resolve household matches privately and grant each child permission explicitly."
        eyebrow="Families"
        title="Registration review"
      />
      <RegistrationReviewQueue />
    </>
  );
}
