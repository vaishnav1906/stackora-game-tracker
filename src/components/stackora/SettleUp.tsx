import { formatMoney, settleUp } from "@/lib/settle";
import { ArrowRight, Copy } from "lucide-react";
import { toast } from "@/hooks/use-toast";

/** "Ann pays Bob ₹420" lines that settle everyone with the fewest payments. */
export function SettleUp({
  nets,
  currency,
  money,
  note,
}: {
  nets: { name: string; net: number }[];
  currency: string;
  /** true: amounts are money; false: chips */
  money: boolean;
  note?: string;
}) {
  const { transfers, unsettled } = settleUp(nets, money ? 0.01 : 1);
  const show = (n: number) => (money ? formatMoney(n, currency) : `${Math.round(n).toLocaleString()} chips`);

  const copy = async () => {
    const text = transfers.map((t) => `${t.from} pays ${t.to} ${show(t.amount)}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied", description: "Paste it into your group chat." });
    } catch {
      toast({ title: "Could not copy", description: text });
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="settle-up">
      {transfers.length === 0 ? (
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted-foreground">Nobody owes anybody.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {transfers.map((t, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-semibold">{t.from}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-semibold">{t.to}</span>
              <span className="font-mono-tabular font-bold text-gold">{show(t.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {unsettled !== 0 && (
        <p className="text-[11px] text-muted-foreground">
          {show(Math.abs(unsettled))} doesn't balance (chips that left with a player, or rounding).
        </p>
      )}
      {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
      {transfers.length > 0 && (
        <button
          onClick={() => void copy()}
          className="inline-flex items-center gap-1.5 self-start rounded-full border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
        >
          <Copy className="h-3 w-3" /> Copy
        </button>
      )}
    </div>
  );
}
