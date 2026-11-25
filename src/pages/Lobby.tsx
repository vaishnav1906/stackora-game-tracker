import { JoinRequests } from "@/components/stackora/JoinRequests";
import { AddPlayers } from "@/components/stackora/AddPlayers";
import { Logo } from "@/components/stackora/Logo";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { RoomCode } from "@/components/stackora/RoomCode";
import { BuyInSetting } from "@/components/stackora/BuyInSetting";
import { buyInSaved } from "@/lib/pendingBuyIn";
import { TableSettings } from "@/components/stackora/TableSettings";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "@/hooks/use-toast";
import { levelText } from "@/lib/levels";
import { formatMoney } from "@/lib/settle";
import { approvalSummary, friendlyError, seated } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import {
  ArrowLeft,
  ChevronDown,
  Hourglass,
  LogOut,
  Play,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function Lobby() {
  const nav = useNavigate();
  const { session, table, status, isHost, me, refresh, stand, offline } =
    useTableContext();
  const [starting, setStarting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const room = table?.room;

  useEffect(() => {
    if (!session) nav("/", { replace: true });
  }, [session, nav]);

  useEffect(() => {
    if (room && room.status !== "waiting") nav("/game", { replace: true });
  }, [room, nav]);

  if (!table || !room || !session) {
    return (
      <main className="min-h-screen grid place-items-center text-sm text-muted-foreground">
        {status === "error"
          ? "Can't reach the table. Retrying…"
          : "Loading the table…"}
      </main>
    );
  }

  const players = seated(table);
  const tournament = room.mode === "tournament";

  const start = async () => {
    setStarting(true);
    try {
      await buyInSaved();
      await api.startGame(session);
      await refresh();
      nav("/game");
    } catch (err) {
      toast({
        title: "Could not start the game",
        description: friendlyError(err),
      });
    } finally {
      setStarting(false);
    }
  };

  const leave = async () => {
    try {
      if (!isHost || !me?.is_host) await api.leaveRoom(session);
    } catch (err) {
      toast({ title: "Could not leave", description: friendlyError(err) });
      return;
    }
    stand();
    nav("/");
  };

  const summary = [
    `Buy-in ${room.base_balance.toLocaleString()}${Number(room.buy_in_price) > 0 ? ` (${formatMoney(room.buy_in_price, room.currency)})` : ""}`,
    tournament
      ? `Tournament · starts ${levelText(room.blind_levels[0]) || "—"}`
      : `Blinds ${room.small_blind}/${room.big_blind}`,
    !tournament && room.ante > 0 ? `Ante ${room.ante}` : "",
    !tournament && room.straddle ? "Straddle" : "",
    room.shot_clock > 0 ? `${room.shot_clock}s clock` : "",
  ].filter(Boolean);

  if (me?.status === "pending") {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center">
        <Logo size={40} />
        <Hourglass className="h-8 w-8 text-gold animate-pulse" />
        <h1 className="font-display text-2xl">Waiting for the host</h1>
        <p
          className="max-w-xs text-sm text-muted-foreground"
          data-testid="join-pending"
        >
          You asked to join table {room.code}. The host will let you in.
        </p>
        <button
          onClick={() => void leave()}
          className="h-11 rounded-xl border border-border-strong bg-surface-3 px-5 text-xs font-semibold uppercase tracking-wide"
        >
          Cancel
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col px-5 sm:px-6 py-6 max-w-xl mx-auto">
      <header className="flex items-center justify-between">
        <button
          onClick={() => nav("/")}
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
          aria-label="Home"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Logo size={32} />
        <button
          onClick={leave}
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
          aria-label={me?.is_host ? "Close the table" : "Leave the table"}
          title={me?.is_host ? "Close the table" : "Leave the table"}
        >
          <LogOut className="h-4 w-4" />
        </button>
      </header>

      <section className="mt-10 flex flex-col items-center">
        {!offline && <RoomCode code={room.code} />}
        <p className="mt-4 text-sm text-muted-foreground">
          {offline
            ? players.length < 2
              ? "Offline table: add everyone playing"
              : "Ready when you are"
            : players.length < 2
              ? "Share the code. Waiting for players"
              : "Ready when you are"}
          {!offline && <span className="inline-block animate-pulse">…</span>}
        </p>
        {room.pin && isHost && (
          <p className="mt-1 text-xs text-muted-foreground">PIN {room.pin}</p>
        )}
      </section>

      {isHost && !offline && <JoinRequests table={table} />}
      {offline && isHost && <AddPlayers table={table} />}

      <section className="mt-8 flex-1">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
            Players · {players.length}
          </h2>
          <span className="text-[11px] text-muted-foreground font-mono-tabular">
            {summary.join(" · ")}
          </span>
        </div>
        <ul className="flex flex-col gap-2">
          {players.map((p) => (
            <li key={p.id}>
              <PlayerCard player={p} compact lobby isYou={p.id === me?.id} />
            </li>
          ))}
        </ul>
        {!isHost && (
          <p className="mt-3 text-xs text-muted-foreground">
            {approvalSummary(room).replace("You approve", "The host approves")}
          </p>
        )}
      </section>

      {isHost && (
        <section className="mt-6 flex flex-col gap-3">
          {/* the only thing a host has to decide; everything else has sensible defaults */}
          <BuyInSetting table={table} />
          <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
            <CollapsibleTrigger asChild>
              <button
                className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-gold/40"
                data-testid="additional-settings"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-gold" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    Additional settings
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    Optional: {tournament ? "tournament levels" : "blinds"},
                    money, approvals, clock, privacy, club
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${moreOpen ? "rotate-180" : ""}`}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-3">
              <TableSettings table={table} hideBuyIn />
            </CollapsibleContent>
          </Collapsible>
        </section>
      )}

      {isHost ? (
        <button
          onClick={start}
          disabled={players.length < 2 || starting}
          className="mt-8 h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2 disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0"
        >
          <Play className="h-4 w-4" />
          {players.length < 2
            ? "Waiting for players"
            : tournament
              ? "Start the tournament"
              : "Start Game"}
        </button>
      ) : (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/70 p-4 text-center text-sm text-muted-foreground">
          Waiting for the host to start the game.
        </p>
      )}
    </main>
  );
}
