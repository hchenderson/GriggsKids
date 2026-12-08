"use client";

import { useEffect, useState, type ReactNode } from "react";

import { currentSessionGeneration, subscribeToSessionBoundary } from "@/lib/firebase/session-boundary";

export function SessionBoundary({ children }: { children: ReactNode }) {
  const [generation, setGeneration] = useState(currentSessionGeneration);
  useEffect(() => subscribeToSessionBoundary(setGeneration), []);
  return <div className="contents" key={generation}>{children}</div>;
}
