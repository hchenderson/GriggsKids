import type { Metadata } from "next";

import { CommunityCenter } from "@/components/community/community-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Community" };

export default function CommunityPage() {
  return (
    <>
      <PageHeader description="A private, moderated ministry feed with clear account-scoped communication preferences." eyebrow="Engagement" title="Community" />
      <div className="mx-auto max-w-6xl"><CommunityCenter /></div>
    </>
  );
}
