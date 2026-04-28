import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "white" | "red" | "blue" | "gold" | "black";

const palette: Record<Variant, string> = {
  white:
    "bg-[hsl(45_30%_94%)] text-[hsl(150_30%_10%)] ring-[hsl(45_30%_70%)]",
  red:
    "bg-[hsl(0_70%_45%)] text-[hsl(45_30%_96%)] ring-[hsl(0_70%_30%)]",
  blue:
    "bg-[hsl(215_70%_42%)] text-[hsl(45_30%_96%)] ring-[hsl(215_70%_28%)]",
  gold:
    "bg-gradient-gold text-gold-foreground ring-[hsl(var(--gold-deep))]",
  black:
    "bg-[hsl(150_14%_10%)] text-[hsl(45_30%_94%)] ring-[hsl(150_14%_22%)]",
};

interface ChipPillProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  label: string;
  sublabel?: string;
}

export const ChipPill = forwardRef<HTMLButtonElement, ChipPillProps>(
  ({ variant = "white", label, sublabel, className, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "relative inline-flex flex-col items-center justify-center rounded-full px-4 min-h-12 min-w-14 ring-2 ring-inset chip-shadow",
        "font-mono-tabular font-bold text-sm leading-none",
        "transition-all duration-200 ease-premium active:scale-95 hover:-translate-y-0.5",
        palette[variant],
        className,
      )}
      {...props}
    >
      <span
        className="absolute inset-1 rounded-full border border-dashed pointer-events-none opacity-60"
        style={{ borderColor: "currentColor" }}
        aria-hidden
      />
      <span>{label}</span>
      {sublabel && <span className="text-[10px] opacity-70 mt-0.5 font-sans">{sublabel}</span>}
    </button>
  ),
);
ChipPill.displayName = "ChipPill";
