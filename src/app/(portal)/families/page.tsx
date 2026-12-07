import type { Metadata } from "next";
import Link from "next/link";

import { FamilyDirectory } from "@/components/families/family-directory";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Families" };

export default function FamiliesPage() {
  return <><PageHeader actions={<Button asChild variant="secondary"><Link href="/families/registrations">Review registrations</Link></Button>} description="Manage households and explicitly authorized family relationships. Sensitive safeguarding records stay out of list views." eyebrow="People" title="Families" /><FamilyDirectory /></>;
}
