import type { Metadata } from "next";
import Link from "next/link";

import { FamilyDirectory } from "@/components/families/family-directory";
import { FamilyVerificationCenter } from "@/components/families/family-verification-center";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Families" };

export default function FamiliesPage() {
  return <><PageHeader actions={<div className="flex flex-wrap gap-2"><Button asChild variant="secondary"><Link href="/families/registrations">Review registrations</Link></Button><Button asChild variant="secondary"><Link href="/families/changes">Review family changes</Link></Button></div>} description="Manage households and explicitly authorized family relationships. Sensitive safeguarding records stay out of list views." eyebrow="People" title="Families" /><div className="space-y-6"><FamilyDirectory /><FamilyVerificationCenter /></div></>;
}
