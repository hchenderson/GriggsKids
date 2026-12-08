const boundaryEvent = "griggs-kids:session-boundary";
let generation = 0;

export function currentSessionGeneration(): number {
  return generation;
}

export function advanceSessionBoundary(reason: string): number {
  generation += 1;
  if (typeof window === "undefined") return generation;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith("griggs-kids:")) storage.removeItem(key);
    }
  }
  // The current worker intentionally caches only the shell, but explicitly
  // clear any future private cache namespace at every authorization boundary.
  void navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_PRIVATE_CACHES" });
  window.dispatchEvent(new CustomEvent(boundaryEvent, { detail: { generation, reason } }));
  return generation;
}

export function installBrowserLifecycleBoundary(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) advanceSessionBoundary("restored-from-browser-cache");
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible" && (document as Document & { wasDiscarded?: boolean }).wasDiscarded) {
      advanceSessionBoundary("browser-restored-discarded-page");
    }
  };
  window.addEventListener("pageshow", onPageShow);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener("pageshow", onPageShow);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

export function subscribeToSessionBoundary(listener: (nextGeneration: number) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = (event: Event) => {
    const next = (event as CustomEvent<{ generation?: unknown }>).detail?.generation;
    if (typeof next === "number") listener(next);
  };
  window.addEventListener(boundaryEvent, handler);
  return () => window.removeEventListener(boundaryEvent, handler);
}
