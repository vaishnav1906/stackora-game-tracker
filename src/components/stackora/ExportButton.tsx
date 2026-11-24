import { toast } from "@/hooks/use-toast";
import { downloadText, historyCsv } from "@/lib/exportHistory";
import { friendlyError } from "@/lib/tableRules";
import { getHistory } from "@/services/gameService";
import { useTableContext } from "@/state/table";
import { Download, Printer } from "lucide-react";
import { useState } from "react";

/** Download the night's ledger, results and full log as a spreadsheet, or print the page. */
export function ExportButtons() {
  const { session, table } = useTableContext();
  const [busy, setBusy] = useState(false);
  if (!session || !table) return null;

  const download = async () => {
    setBusy(true);
    try {
      const history = await getHistory(session);
      const date = new Date().toISOString().slice(0, 10);
      downloadText(`stackora-${table.room.code}-${date}.csv`, historyCsv(table, history));
    } catch (err) {
      toast({ title: "Could not export", description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button
        onClick={() => void download()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40 disabled:opacity-50"
      >
        <Download className="h-3.5 w-3.5" /> {busy ? "Preparing…" : "Hand history (CSV)"}
      </button>
      <button
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
      >
        <Printer className="h-3.5 w-3.5" /> Print / PDF
      </button>
    </div>
  );
}
