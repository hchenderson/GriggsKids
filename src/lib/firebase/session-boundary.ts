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
  window.dispatchEvent(new CustomEvent(boundaryEvent, { detail: { generation, reason } }));
  return generation;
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
