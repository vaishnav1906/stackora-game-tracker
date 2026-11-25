import { LevelClock } from "@/components/stackora/Clocks";
import { ConnectionBanner } from "@/components/stackora/ConnectionBanner";
import { GameOver } from "@/components/stackora/GameOver";
import { HostPanelTrigger } from "@/components/stackora/HostPanel";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { PotDisplay } from "@/components/stackora/PotDisplay";
import { TableActions } from "@/components/stackora/TableActions";
import { TableMenu } from "@/components/stackora/TableMenu";
import { toast } from "@/hooks/use-toast";
import {
  useKeepAwake,
  usePrefs,
  useShotClock,
  useTurnAlerts,
} from "@/hooks/useAlerts";
import { useAnnouncements } from "@/hooks/useAnnouncements";
import { useOrientation } from "@/hooks/use-orientation";
import {
  isBettingStage,
  seatBadges,
  seated,
  stageLabel,
} from "@/lib/tableRules";
import { useTableContext } from "@/state/table";
import { ArrowLeft, Bomb } from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function Game() {
  const {
    session,
    table,
    status,
    error,
    me,
    isHost,
    isOwner,
    isMyTurn,
    clockOffset,
    offline,
  } = useTableContext();
  const [prefs] = usePrefs();
  // only the host's phone (or an offline table's device) speaks, so the table hears each move once
  useAnnouncements(table?.log, (isOwner || offline) && (prefs.voice ?? true));
  const clock = useShotClock(
    isMyTurn ? (table?.turn ?? null) : null,
    clockOffset,
  );
  useTurnAlerts(isMyTurn, clock?.seconds ?? null);
  useKeepAwake(Boolean(table && table.room.status === "playing"));
  const orientation = useOrientation();
  const nav = useNavigate();
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);

  useEffect(() => {
    if (!session) nav("/", { replace: true });
  }, [session, nav]);

  useEffect(() => {
    if (table?.room.status === "waiting") nav("/lobby", { replace: true });
  }, [table?.room.status, nav]);

  // The controls dock floats over the page; keep the content (and the Host button) clear of it.
  const hasTable = table !== null;
  useEffect(() => {
    const el = dockRef.current;
    if (!el) {
      setDockHeight(0);
      return;
    }
    setDockHeight(el.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setDockHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [orientation, hasTable]);

  useEffect(() => {
    if (status === "error" && error)
      toast({ title: "Could not load the table", description: error.message });
  }, [status, error]);

  if (!table) {
    return (
      <main className="min-h-screen grid place-items-center felt-bg text-sm text-muted-foreground">
        {status === "error"
          ? "Can't reach the table. Retrying…"
          : "Loading the table…"}
      </main>
    );
  }

  if (table.room.status === "ended") return <GameOver />;

  const { game, room } = table;
  const players = seated(table);
  const badgesFor = (id: string) =>
    seatBadges(table, players.find((p) => p.id === id)!);
  const betting = isBettingStage(game.stage);

  const PlayersList = ({ compact = false }: { compact?: boolean }) => (
    <ul className="flex flex-col gap-2">
      {players.map((p) => (
        <li key={p.id}>
          <PlayerCard
            player={p}
            compact={compact}
            isYou={p.id === me?.id}
            isTurn={betting && !game.street_done && p.id === game.turn_id}
            badges={badgesFor(p.id)}
          />
        </li>
      ))}
    </ul>
  );

  const Header = (
    <header className="flex items-center justify-between">
      <button
        onClick={() => nav("/")}
        className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
        aria-label="Home"
      >
        <ArrowLeft className="h-4 w-4" />
      </button>
      <div className="text-center">
        <div
          className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold"
          data-testid="stage"
        >
          Hand {game.hand_no} · {stageLabel(game.stage)}
        </div>
        <div className="text-xs font-mono-tabular text-foreground/80 mt-0.5">
          {game.is_bomb ? (
            <span className="inline-flex items-center gap-1 text-gold">
              <Bomb className="h-3 w-3" /> Bomb pot
            </span>
          ) : (
            <>
              Blinds {room.small_blind}/{room.big_blind}
              {room.ante > 0 && <> · Ante {room.ante}</>}
            </>
          )}
          {betting && game.current_bet > 0 && (
            <> · Bet {game.current_bet.toLocaleString()}</>
          )}
          {game.level && (
            <>
              {" · "}
              <LevelClock level={game.level} />
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <TableMenu />
      </div>
    </header>
  );

  if (orientation === "landscape") {
    return (
      <main className="min-h-screen felt-bg">
        <ConnectionBanner />
        <div className="mx-auto max-w-7xl h-screen flex flex-col px-5 py-4 gap-4">
          {Header}
          <div className="grid grid-cols-[minmax(250px,1fr)_minmax(0,1.3fr)_minmax(280px,1fr)] gap-5 flex-1 min-h-0">
            <section className="min-h-0 flex flex-col">
              <h2 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground font-semibold mb-2">
                Players · {players.length}
              </h2>
              <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
                <PlayersList compact />
              </div>
            </section>
            <section className="grid place-items-center min-h-0">
              <PotDisplay pot={game.pot} size="xl" />
            </section>
            <section className="min-h-0 flex flex-col overflow-y-auto">
              <TableActions layout="vertical" />
            </section>
          </div>
        </div>
        {isHost && <HostPanelTrigger />}
      </main>
    );
  }

  return (
    <main
      className="min-h-screen felt-bg"
      style={{ "--dock-h": `${dockHeight}px` } as CSSProperties}
    >
      <ConnectionBanner />
      <div
        className="mx-auto max-w-xl flex flex-col gap-6 px-5 py-5"
        style={{
          paddingBottom:
            dockHeight +
            32 +
            (isHost ? 64 : 0) /* room for the floating Host button */,
        }}
      >
        {Header}
        <section className="mt-2 grid place-items-center">
          <PotDisplay pot={game.pot} />
        </section>
        <section>
          <h2 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground font-semibold mb-2">
            Players · {players.length}
          </h2>
          <PlayersList />
        </section>
      </div>

      <div ref={dockRef} className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-xl px-4 pb-4">
          <div className="max-h-[70vh] overflow-y-auto rounded-3xl glass-surface shadow-elevated p-4 sm:p-5 flex flex-col gap-4">
            <TableActions layout="horizontal" />
          </div>
        </div>
      </div>

      {isHost && <HostPanelTrigger />}
    </main>
  );
}
