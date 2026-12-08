"use client";

import { useEffect, useState, type ReactNode } from "react";

import { currentSessionGeneration, installBrowserLifecycleBoundary, subscribeToSessionBoundary } from "@/lib/firebase/session-boundary";

export function SessionBoundary({ children }: { children: ReactNode }) {
  const [generation, setGeneration] = useState(currentSessionGeneration);
  useEffect(() => {
    const stopLifecycle = installBrowserLifecycleBoundary();
    const stopBoundary = subscribeToSessionBoundary(setGeneration);
    return () => { stopLifecycle(); stopBoundary(); };
  }, []);
  return <div className="contents" key={generation}>{children}</div>;
}
