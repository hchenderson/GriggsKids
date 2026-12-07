import type { Metadata } from "next";
import { ParentFamilyCenter } from "@/components/families/parent-family-center";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "My family" };

export default function FamilyPage() {
  return <><PageHeader description="Review the children and household records explicitly authorized for your account." eyebrow="Family" title="My family" /><ParentFamilyCenter /></>;
}
