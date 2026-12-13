const environmentCopy = {
  development: { label: "Local Development", detail: "Emulator data only", className: "border-sky-200 bg-sky-50 text-sky-950" },
  test: { label: "Test", detail: "Emulator data only", className: "border-slate-200 bg-slate-50 text-slate-700" },
  staging: { label: "Staging", detail: "Synthetic records only · Not authorized for live ministry operations", className: "border-amber-300 bg-amber-100 text-amber-950" },
  production: { label: "Production", detail: "Live ministry environment", className: "border-slate-200 bg-white text-slate-600" },
  preview: { label: "Preview", detail: "Synthetic UI only · Authentication is disabled", className: "border-slate-200 bg-slate-50 text-slate-600" }
} as const;

export function EnvironmentIndicator() {
  const stage = (process.env.NEXT_PUBLIC_APP_ENV ?? "preview") as keyof typeof environmentCopy;
  const copy = environmentCopy[stage] ?? environmentCopy.preview;
  return (
    <aside
      aria-label="Environment notice"
      className={`gk-environment-indicator relative z-40 border-b px-4 py-2 text-center text-sm font-semibold ${copy.className}`}
      data-environment={stage in environmentCopy ? stage : "preview"}
    >
      {copy.label} · {copy.detail}
    </aside>
  );
}
