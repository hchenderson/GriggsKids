import { cn } from "@/lib/utils";

export function LogoMark({ className, primaryColor = "#15263B", accentColor = "#EAB308" }: { className?: string; primaryColor?: string; accentColor?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid size-11 place-items-center overflow-hidden rounded-2xl bg-ink text-sm font-black tracking-tight text-white",
        className
      )}
      style={{ backgroundColor: primaryColor }}
    >
      <span className="absolute -right-2 -top-2 size-6 rounded-full" style={{ backgroundColor: accentColor }} />
      <span className="relative">GK</span>
    </span>
  );
}
