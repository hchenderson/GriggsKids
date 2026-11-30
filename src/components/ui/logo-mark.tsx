import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid size-11 place-items-center overflow-hidden rounded-2xl bg-ink text-sm font-black tracking-tight text-white",
        className
      )}
    >
      <span className="absolute -right-2 -top-2 size-6 rounded-full bg-sun" />
      <span className="relative">GK</span>
    </span>
  );
}
