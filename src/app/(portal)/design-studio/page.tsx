import type { Metadata } from "next";

import { DesignStudio } from "@/components/design-studio/design-studio";

export const metadata: Metadata = { title: "Design comparison" };

export default function DesignStudioPage() {
  return <DesignStudio />;
}
