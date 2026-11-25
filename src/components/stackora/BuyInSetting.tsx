import { toast } from "@/hooks/use-toast";
import { trackBuyInSave } from "@/lib/pendingBuyIn";
import { friendlyError } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Snapshot } from "@/types/table";
import { Coins } from "lucide-react";
import { useEffect, useState } from "react";

const QUICK = [500, 1000, 2000, 5000];


/** The one setting every table needs: how many chips everyone starts with. Saved as soon as it changes. */
export function BuyInSetting({ table }: { table: Snapshot }) {
  const { session, refresh } = useTableContext();
  const saved = table.room.base_balance;
  const [value, setValue] = useState(String(saved));
  const [saving, setSaving] = useState(false);

  useEffect(() => setValue(String(saved)), [saved]);

  const save = (next: number) => trackBuyInSave(saveNow(next));

  const saveNow = async (next: number) => {
    if (!session || !Number.isFinite(next) || next === saved) return;
    if (next < 1) {
      setValue(String(saved));
      toast({ title: "Enter a buy-in of at least 1 chip." });
      return;
    }
    setSaving(true);
    try {
      await api.updateSettings(session, { buyIn: next });
      await refresh();
    } catch (err) {
      setValue(String(saved));
      toast({
        title: "Could not change the buy-in",
        description: friendlyError(err),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="rounded-2xl border border-gold/30 bg-surface p-4"
      data-testid="buy-in-setting"
    >
      <label className="block">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
          <Coins className="h-3.5 w-3.5 text-gold" /> Buy-in
        </span>
        <span className="mt-2 flex items-baseline gap-2">
          <input
            value={value}
            onChange={(e) =>
              setValue(e.target.value.replace(/\D/g, "").slice(0, 7))
            }
            onBlur={() => void save(Number(value || 0))}
            onKeyDown={(e) =>
              e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()
            }
            inputMode="numeric"
            aria-label="Buy-in chips"
            disabled={saving}
            className="w-full min-w-0 bg-transparent font-mono-tabular text-4xl font-bold text-gold outline-none"
          />
          <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">chips each</span>
        </span>
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setValue(String(n));
              void save(n);
            }}
            aria-pressed={saved === n}
            className={`rounded-full border px-3 py-1.5 font-mono-tabular text-xs font-semibold transition-colors ${
              saved === n
                ? "border-gold bg-gold/20 text-gold"
                : "border-border-strong bg-surface-3 text-foreground hover:border-gold/40"
            }`}
          >
            {n.toLocaleString()}
          </button>
        ))}
      </div>
    </div>
  );
}
