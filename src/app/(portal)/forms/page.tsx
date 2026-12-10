import type { Metadata } from "next";

import { FormsCenter } from "@/components/forms/forms-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Forms and consent" };

export default function FormsPage() {
  return <><PageHeader description="Versioned family forms and consent records with clear signer and subject boundaries." eyebrow="Records" title="Forms and consent" /><div className="mx-auto max-w-5xl"><FormsCenter /></div></>;
}
