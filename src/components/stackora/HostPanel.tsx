import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Player } from "@/state/game";
import { Crown, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { updatePlayerBalance } from "@/services/roomService";
import { toast } from "@/hooks/use-toast";

export function HostPanelTrigger({ players = [] }: { players?: Player[] }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-gold pl-3 pr-4 py-2.5 text-gold-foreground shadow-gold-glow transition-transform duration-200 ease-premium hover:scale-105 active:scale-95"
          aria-label="Host controls"
        >
          <Crown className="h-4 w-4" />
          <span className="text-sm font-semibold tracking-wide">Host</span>
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md bg-surface border-l border-border-strong overflow-y-auto"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-2xl">
            <span className="gold-text">Host</span> Controls
          </SheetTitle>
          <p className="text-sm text-muted-foreground">You control the table.</p>
        </SheetHeader>

        <HostPanelBody players={players} />
      </SheetContent>
    </Sheet>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-center gap-3">
      <span className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground font-semibold">
        {children}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function HostPanelBody({ players }: { players: Player[] }) {
  const setPlayerBalance = async (playerId: string, balance: number) => {
    try {
      await updatePlayerBalance(playerId, balance);
    } catch (err) {
      toast({ title: "Could not update chips", description: err instanceof Error ? err.message : "Please try again." });
    }
  };

  return (
    <div className="pb-10">
      <SectionLabel>Chips</SectionLabel>
      <ul className="flex flex-col gap-2">
        {players.length === 0 ? (
          <li className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-4 text-center text-sm text-muted-foreground">
            Waiting for players...
          </li>
        ) : (
          players.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-2xl bg-surface-2 border border-border/70 p-3"
            >
              <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-pot ring-1 ring-border-strong text-gold font-display">
                {p.name.charAt(0)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground truncate">{p.name}</p>
                <p className="text-[11px] text-muted-foreground font-mono-tabular tabular">
                  {p.chips.toLocaleString()} chips
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <ChipStepper onClick={() => setPlayerBalance(p.id, p.chips - 100)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" />
                <ChipStepper onClick={() => setPlayerBalance(p.id, p.chips - 10)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" small />
                <ChipStepper onClick={() => setPlayerBalance(p.id, p.chips + 10)} icon={<Plus className="h-3.5 w-3.5" />} variant="white" small />
                <ChipStepper onClick={() => setPlayerBalance(p.id, p.chips + 100)} icon={<Plus className="h-3.5 w-3.5" />} variant="gold" />
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function ChipStepper({
  onClick,
  icon,
  variant,
  small,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  variant: "white" | "black" | "gold";
  small?: boolean;
}) {
  const palette =
    variant === "gold"
      ? "bg-gradient-gold text-gold-foreground"
      : variant === "white"
      ? "bg-[hsl(45_30%_92%)] text-[hsl(150_30%_10%)]"
      : "bg-surface-3 text-foreground";
  return (
    <button
      onClick={onClick}
      className={cn(
        "grid place-items-center rounded-full chip-shadow ring-2 ring-inset ring-black/10 transition-transform active:scale-90",
        small ? "h-7 w-7" : "h-8 w-8",
        palette,
      )}
    >
      {icon}
    </button>
  );
}
