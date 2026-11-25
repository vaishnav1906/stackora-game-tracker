import { LevelClock, ShotClockBar } from "@/components/stackora/Clocks";
import { Logo } from "@/components/stackora/Logo";
import { PotDisplay } from "@/components/stackora/PotDisplay";
import { BackendError } from "@/lib/backend";
import {
  isBettingStage,
  seatBadges,
  seated,
  stageLabel,
  friendlyError,
} from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { getTableByCode, subscribeToRoom, tick } from "@/services/gameService";
import { hasTimers } from "@/hooks/useTable";
import type { Snapshot } from "@/types/table";
import { Bomb, Maximize, Monitor, Volume2, VolumeX } from "lucide-react";
import { usePrefs } from "@/hooks/useAlerts";
import { useAnnouncements } from "@/hooks/useAnnouncements";
import { say } from "@/lib/announce";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

/**
 * A read-only view for a tablet or TV in the middle of the table: pot, blinds, whose turn, every stack.
 * Anyone with the room code (and PIN, for a private table) can open it; it can't change anything.
 */
export default function Display() {
  const { code = "" } = useParams();
  const nav = useNavigate();
  const [entry, setEntry] = useState({ code, pin: "" });
  const [pin, setPin] = useState(
    () => sessionStorage.getItem(`stackora.pin.${code}`) ?? "",
  );
  const [table, setTable] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needPin, setNeedPin] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const latest = useRef<Snapshot | null>(null);
  const [prefs, setPrefs] = usePrefs();
  const voice = prefs.voice ?? true; // the table display is the natural place for the voice
  useAnnouncements(table?.log, voice);

  const load = useCallback(async () => {
    if (!code) return;
    const sentAt = Date.now();
    try {
      const next = await getTableByCode(code, pin);
      latest.current = next;
      setTable(next);
      setError(null);
      setNeedPin(false);
      if (next.server_time)
        setClockOffset(
          new Date(next.server_time).getTime() - (sentAt + Date.now()) / 2,
        );
    } catch (err) {
      if (
        err instanceof BackendError &&
        (err.code === "pin_required" || err.code === "wrong_pin")
      )
        setNeedPin(true);
      setError(friendlyError(err));
    }
  }, [code, pin]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      void load();
      const t = latest.current;
      if (t && hasTimers(t)) void tick(t.room.id).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(id);
  }, [load]);

  const roomId = table?.room.id;
  useEffect(() => {
    if (!roomId) return;
    try {
      return subscribeToRoom(roomId, () => void load());
    } catch {
      return undefined;
    }
  }, [roomId, load]);

  const open = (e: FormEvent) => {
    e.preventDefault();
    if (entry.pin)
      sessionStorage.setItem(`stackora.pin.${entry.code}`, entry.pin);
    setPin(entry.pin);
    nav(`/display/${entry.code}`);
  };

  if (!code || needPin) {
    return (
      <main className="min-h-screen grid place-items-center felt-bg px-6">
        <form
          onSubmit={open}
          className="flex w-full max-w-sm flex-col gap-3 text-center"
        >
          <Logo size={40} />
          <h1 className="mt-2 flex items-center justify-center gap-2 font-display text-3xl">
            <Monitor className="h-6 w-6 text-gold" /> Table display
          </h1>
          <p className="text-sm text-muted-foreground">
            Put a tablet or TV in the middle of the table. It shows the pot,
            blinds, whose turn it is and every stack.
          </p>
          <input
            value={entry.code}
            onChange={(e) =>
              setEntry({
                ...entry,
                code: e.target.value.replace(/\D/g, "").slice(0, 6),
              })
            }
            placeholder="ROOM CODE"
            inputMode="numeric"
            aria-label="Room code"
            className="h-12 rounded-2xl border border-border bg-surface px-4 text-center font-mono-tabular text-lg tracking-[0.25em] outline-none focus:border-gold/60"
          />
          {(needPin || entry.pin) && (
            <input
              value={entry.pin}
              onChange={(e) =>
                setEntry({
                  ...entry,
                  pin: e.target.value.replace(/\D/g, "").slice(0, 8),
                })
              }
              placeholder="TABLE PIN"
              inputMode="numeric"
              aria-label="Table PIN"
              className="h-12 rounded-2xl border border-gold/40 bg-surface px-4 text-center font-mono-tabular text-lg tracking-[0.25em] outline-none focus:border-gold/60"
            />
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button
            type="submit"
            disabled={entry.code.length !== 6}
            className="h-12 rounded-2xl bg-gradient-raise text-sm font-bold uppercase tracking-wide text-gold-foreground shadow-gold-glow disabled:opacity-40"
          >
            Show the table
          </button>
        </form>
      </main>
    );
  }

  if (!table) {
    return (
      <main className="min-h-screen grid place-items-center felt-bg text-muted-foreground">
        {error ?? "Loading the table…"}
      </main>
    );
  }

  const { game, room } = table;
  const players = seated(table);
  const betting = isBettingStage(game.stage);
  const turnName = players.find((p) => p.id === game.turn_id)?.name;
  const recent = table.log.slice(-4).reverse();

  return (
    <main className="min-h-screen felt-bg px-6 py-6" data-testid="display">
      <div className="mx-auto flex h-full max-w-7xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <Logo size={34} />
          <div className="text-center">
            <p className="text-xs uppercase tracking-[0.35em] text-muted-foreground">
              Room {room.code} · Hand {game.hand_no} ·{" "}
              {room.status === "ended" ? "Game over" : stageLabel(game.stage)}
            </p>
            <p className="mt-1 text-xl font-semibold">
              {game.is_bomb ? (
                <span className="inline-flex items-center gap-2 text-gold">
                  <Bomb className="h-5 w-5" /> Bomb pot
                </span>
              ) : (
                <>
                  Blinds {room.small_blind}/{room.big_blind}
                  {room.ante > 0 && ` · Ante ${room.ante}`}
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setPrefs({ voice: !voice });
                if (!voice) say("Announcements on");
              }}
              aria-label={
                voice ? "Turn announcements off" : "Turn announcements on"
              }
              aria-pressed={voice}
              className="grid h-10 w-10 place-items-center rounded-full border border-border bg-surface hover:bg-surface-2"
            >
              {voice ? (
                <Volume2 className="h-4 w-4 text-gold" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={() =>
                void document.documentElement
                  .requestFullscreen?.()
                  .catch(() => undefined)
              }
              aria-label="Full screen"
              className="grid h-10 w-10 place-items-center rounded-full border border-border bg-surface hover:bg-surface-2"
            >
              <Maximize className="h-4 w-4" />
            </button>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="flex flex-col items-center justify-center gap-6 rounded-3xl border border-border bg-surface/60 p-6">
            <PotDisplay pot={game.pot} size="xl" />
            {betting && !game.street_done && turnName && (
              <p className="text-2xl">
                <span className="text-muted-foreground">To act:</span>{" "}
                <b className="gold-text">{turnName}</b>
                {table.turn && table.turn.to_call > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {table.turn.to_call.toLocaleString()} to call
                  </span>
                )}
              </p>
            )}
            {room.shot_clock > 0 && betting && !game.street_done && (
              <div className="w-full max-w-sm">
                <ShotClockBar
                  turn={table.turn}
                  clockOffset={clockOffset}
                  shotClock={room.shot_clock}
                  you={false}
                />
              </div>
            )}
            {game.level && <LevelClock level={game.level} size="xl" />}
          </div>

          <ul className="grid content-start gap-3 sm:grid-cols-2">
            {players.map((p) => {
              const turn =
                betting && !game.street_done && p.id === game.turn_id;
              return (
                <li
                  key={p.id}
                  className={cn(
                    "flex items-center gap-4 rounded-2xl border bg-surface px-5 py-4 transition-all",
                    turn
                      ? "border-gold/70 bg-surface-2 animate-turn-glow"
                      : "border-border/70",
                    p.status === "folded" && "opacity-40",
                    (p.status === "out" || p.status === "waiting") &&
                      "opacity-60",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-xl font-semibold">
                      {p.name}
                      {seatBadges(table, p).map((b) => (
                        <span
                          key={b}
                          className="rounded-full bg-surface-3 px-2 py-0.5 text-xs font-bold text-gold"
                        >
                          {b}
                        </span>
                      ))}
                    </p>
                    <p className="text-sm uppercase tracking-wider text-muted-foreground">
                      {p.status === "all_in"
                        ? "All in"
                        : p.status === "folded"
                          ? "Folded"
                          : p.bet > 0
                            ? `Bet ${p.bet.toLocaleString()}`
                            : " "}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-3xl font-bold text-gold">
                    {p.balance.toLocaleString()}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <ul className="flex flex-col gap-1 text-lg text-foreground/80">
          {recent.map((l) => (
            <li key={l.id}>{l.message}</li>
          ))}
        </ul>
      </div>
    </main>
  );
}
