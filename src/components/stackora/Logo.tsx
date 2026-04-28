import { cn } from "@/lib/utils";

export function Logo({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <div
        className="relative grid place-items-center rounded-full bg-gradient-pot ring-1 ring-gold/40 shadow-gold-glow"
        style={{ width: size, height: size }}
        aria-hidden
      >
        <span className="font-display text-gold text-[1.2em] leading-none" style={{ fontSize: size * 0.5 }}>
          S
        </span>
        <span
          className="absolute inset-1 rounded-full border border-dashed border-gold/30"
          aria-hidden
        />
      </div>
      <span className="font-display text-2xl tracking-tight text-foreground">
        Stack<span className="gold-text">ora</span>
      </span>
    </div>
  );
}
