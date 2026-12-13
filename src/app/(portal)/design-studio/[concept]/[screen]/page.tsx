import type { Metadata } from "next";

import { DesignStudio, type ConceptId, type ScreenId } from "@/components/design-studio/design-studio";

const designConceptIds = ["baseline", "companion", "desk", "gathering", "unified"] as const;
const designScreenIds = ["admin-dashboard", "parent-dashboard", "check-in", "pickup", "roster", "family", "volunteers", "community", "reports"] as const;

export const dynamicParams = false;

export function generateStaticParams() {
  return designConceptIds.flatMap((concept) => designScreenIds.map((screen) => ({ concept, screen })));
}

export async function generateMetadata({ params }: { params: Promise<{ concept: string; screen: string }> }): Promise<Metadata> {
  const { concept, screen } = await params;
  return { title: `${concept} · ${screen}` };
}

export default async function DesignStudioConceptPage({ params }: { params: Promise<{ concept: string; screen: string }> }) {
  const { concept, screen } = await params;
  return <DesignStudio initialConcept={concept as ConceptId} initialScreen={screen as ScreenId} />;
}
