import { Logo } from "@/components/stackora/Logo";
import { RoomCode } from "@/components/stackora/RoomCode";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Play, Settings } from "lucide-react";
import { usePlayers } from "@/hooks/usePlayers";
import { useRoom } from "@/hooks/useRoom";
import { toast } from "@/hooks/use-toast";
import { useEffect, useState } from "react";
import { toGamePlayer } from "@/lib/playerAdapter";
import { setRoomBaseBalance, startRoom } from "@/services/roomService";
import { useRoomDetails } from "@/hooks/useRoomDetails";

export default function Lobby() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentRoom, currentPlayer } = useRoom();
  const activeRoomId = searchParams.get("roomId") ?? currentRoom?.id ?? null;
  const { players: livePlayers, loading, error } = usePlayers(activeRoomId);
  const { room, error: roomError } = useRoomDetails(activeRoomId, currentRoom);
  const [baseBalance, setBaseBalance] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const roomCode = room?.code ?? "";
  const players = livePlayers.map(toGamePlayer);
  const isHost = Boolean(currentPlayer?.is_host);

  useEffect(() => {
    if (error) toast({ title: "Could not load players", description: error.message });
  }, [error]);

  useEffect(() => {
    if (roomError) toast({ title: "Could not load room", description: roomError.message });
  }, [roomError]);

  useEffect(() => {
    if (room?.base_balance !== undefined) setBaseBalance(room.base_balance.toString());
  }, [room?.base_balance]);

  useEffect(() => {
    if (room?.status === "playing" && activeRoomId) nav(`/game?roomId=${activeRoomId}`);
  }, [activeRoomId, nav, room?.status]);

  const saveBaseBalance = async () => {
    if (!activeRoomId) return;
    const nextBalance = Number(baseBalance);

    if (!Number.isFinite(nextBalance) || nextBalance < 0) {
      toast({ title: "Invalid base money", description: "Enter a positive number." });
      return;
    }

    try {
      setSavingSettings(true);
      await setRoomBaseBalance(activeRoomId, nextBalance);
      toast({ title: "Base money updated", description: `${Math.round(nextBalance).toLocaleString()} chips each.` });
    } catch (err) {
      toast({ title: "Could not update base money", description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSavingSettings(false);
    }
  };

  const startGame = async () => {
    if (!activeRoomId) return;

    try {
      await startRoom(activeRoomId);
      nav(`/game?roomId=${activeRoomId}`);
    } catch (err) {
      toast({ title: "Could not start game", description: err instanceof Error ? err.message : "Please try again." });
    }
  };

  return (
    <main className="min-h-screen flex flex-col px-5 sm:px-6 py-6 max-w-xl mx-auto">
      <header className="flex items-center justify-between">
        <button
          onClick={() => nav("/")}
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Logo size={32} />
        <span className="w-10" />
      </header>

      <section className="mt-10 flex flex-col items-center">
        <RoomCode code={roomCode || "------"} />
        <p className="mt-4 text-sm text-muted-foreground">
          {loading ? "Loading players" : "Waiting for players"}
          <span className="inline-block animate-pulse">…</span>
        </p>
      </section>

      <section className="mt-10 flex-1">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
            Players · {players.length}
          </h2>
          <span className="text-[11px] text-muted-foreground font-mono-tabular">
            Buy-in {(room?.base_balance ?? 0).toLocaleString()}
          </span>
        </div>
        <ul className="flex flex-col gap-2">
          {players.length === 0 ? (
            <li className="rounded-2xl border border-dashed border-border bg-surface p-4 text-center text-sm text-muted-foreground">
              Waiting for players...
            </li>
          ) : (
            players.map((p) => (
              <li key={p.id}>
                <PlayerCard player={p} compact />
              </li>
            ))
          )}
        </ul>
      </section>

      {isHost && (
        <section className="mt-6 rounded-2xl border border-border bg-surface p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            <Settings className="h-3.5 w-3.5" />
            Game Settings
          </div>
          <div className="flex items-center gap-2">
            <input
              value={baseBalance}
              onChange={(event) => setBaseBalance(event.target.value.replace(/\D/g, ""))}
              className="h-11 min-w-0 flex-1 rounded-xl border border-border-strong bg-surface-2 px-3 font-mono-tabular text-sm outline-none focus:border-gold/60"
              inputMode="numeric"
              aria-label="Base money"
            />
            <button
              onClick={saveBaseBalance}
              disabled={savingSettings}
              className="h-11 rounded-xl bg-surface-3 px-4 text-sm font-semibold uppercase tracking-wide transition-colors hover:bg-gold/15 hover:text-gold"
            >
              Apply
            </button>
          </div>
        </section>
      )}

      {isHost && (
        <button
          onClick={startGame}
          className="mt-8 h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2"
        >
          <Play className="h-4 w-4" />
          Start Game
        </button>
      )}
    </main>
  );
}
