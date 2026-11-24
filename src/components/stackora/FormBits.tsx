// Small form pieces shared by the settings screens.
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ReactNode } from "react";

export function NumberField({
  label,
  value,
  onChange,
  disabled,
  suffix,
  decimals = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  suffix?: string;
  decimals?: boolean;
  hint?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block truncate text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</span>
      <span className="relative block">
        <input
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(decimals ? e.target.value.replace(/[^\d.]/g, "") : e.target.value.replace(/\D/g, ""))}
          inputMode={decimals ? "decimal" : "numeric"}
          aria-label={label}
          className={cn(
            "h-11 w-full rounded-xl border border-border-strong bg-surface-2 px-3 font-mono-tabular text-sm outline-none focus:border-gold/60 disabled:opacity-50",
            suffix && "pr-9",
          )}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>
        )}
      </span>
      {hint && <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  inputMode?: "text" | "numeric";
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-11 w-full rounded-xl border border-border-strong bg-surface-2 px-3 text-sm outline-none focus:border-gold/60"
      />
    </label>
  );
}

export function ToggleRow({
  title,
  detail,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  detail?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} disabled={disabled} />
    </label>
  );
}

export function Group({ title, children, icon }: { title: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-2/60 p-3">
      <h3 className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SmallButton({
  children,
  onClick,
  disabled,
  tone = "plain",
  label,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "plain" | "gold" | "danger";
  label?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold uppercase tracking-wide transition-colors disabled:opacity-40",
        tone === "gold" && "bg-gradient-gold text-gold-foreground shadow-gold-glow hover:brightness-110",
        tone === "plain" && "border border-border-strong bg-surface-3 text-foreground hover:border-gold/40",
        tone === "danger" && "border-2 border-destructive/60 text-destructive hover:bg-destructive hover:text-destructive-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-surface-3 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-9 rounded-lg text-xs font-semibold uppercase tracking-wide transition-colors disabled:opacity-50",
            value === o.value ? "bg-gold/20 text-gold" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
