import { InstallApp } from "@/components/stackora/InstallApp";
import { OfflineMode } from "@/components/stackora/OfflineMode";
import { isOfflineMode } from "@/lib/offline";
import { Logo } from "@/components/stackora/Logo";
import { toast } from "@/hooks/use-toast";
import { getBackend } from "@/lib/backend";
import { loadName, saveName } from "@/lib/session";
import { friendlyError } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import { BackendError } from "@/lib/backend";
import {
  ArrowRight,
  KeyRound,
  Monitor,
  Play,
  Plus,
  Trophy,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const Index = () => {
  const nav = useNavigate();
  const { session, table, status, sit, stand } = useTableContext();
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [needPin, setNeedPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const configured = getBackend() !== null;
  const offline = isOfflineMode();

  const run = async (title: string, action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast({ title, description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run("Could not create the game", async () => {
      saveName(name.trim());
      const seat = await api.createRoom(name.trim() || "Host");
      sit(seat);
      // offline, one device runs the table: there's nobody else to approve
      if (offline) await api.updateSettings(seat, { requireApproval: false });
      toast(
        offline
          ? {
              title: "Offline table ready",
              description: "Add everyone playing.",
            }
          : { title: "Room created", description: `Code ${seat.code}` },
      );
      nav("/lobby");
    });

  const join = () => {
    const roomCode = code.trim();
    if (roomCode.length !== 6) {
      toast({ title: "Enter a room code", description: "Codes are 6 digits." });
      return;
    }
    return run("Could not join", async () => {
      saveName(name.trim());
      try {
        const seat = await api.joinRoom(
          roomCode,
          name.trim() || "Player",
          pin.trim(),
        );
        sit(seat);
        toast({ title: "Joined room", description: `Code ${seat.code}` });
        nav("/lobby");
      } catch (err) {
        // a private table: ask for the PIN right here instead of failing
        if (
          err instanceof BackendError &&
          (err.code === "pin_required" || err.code === "wrong_pin")
        )
          setNeedPin(true);
        throw err;
      }
    });
  };

  const resume = () =>
    nav(table?.room.status === "waiting" ? "/lobby" : "/game");

  return (
    <main className="min-h-screen flex flex-col items-center justify-between px-6 py-10 sm:py-16">
      <header className="w-full flex justify-center pt-6">
        <Logo size={48} />
      </header>

      <section className="w-full max-w-md flex flex-col items-center gap-8 my-10">
        <div className="text-center space-y-3 animate-fade-in">
          <h1 className="font-display text-4xl sm:text-5xl leading-tight">
            Track the table.
            <br />
            <span className="gold-text">Play the game.</span>
          </h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Premium chip and pot tracking for real-life Texas Hold&apos;em.
            <br className="hidden sm:block" />
            No cards. Just chips, bets, and the pot.
          </p>
        </div>

        {!configured && (
          <div
            className="w-full rounded-2xl border border-gold/40 bg-surface p-4 text-sm"
            data-testid="not-configured"
          >
            <p className="font-semibold text-gold">
              Stackora isn&apos;t connected to a server yet
            </p>
            <p className="mt-1 text-muted-foreground">
              Add <code className="font-mono-tabular">VITE_SUPABASE_URL</code>{" "}
              and{" "}
              <code className="font-mono-tabular">VITE_SUPABASE_ANON_KEY</code>{" "}
              to a <code>.env</code> file, or run{" "}
              <code className="font-mono-tabular">npm run dev:local</code> to
              play without Supabase. The README has the steps.
            </p>
          </div>
        )}

        {session && status === "ready" && table && (
          <button
            onClick={resume}
            className="w-full rounded-2xl border border-gold/40 bg-surface p-4 text-left transition-colors hover:bg-surface-2"
            data-testid="resume"
          >
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[10px] uppercase tracking-[0.28em] text-gold font-semibold">
                  Your table
                </span>
                <span className="mt-1 block font-semibold">
                  Room {table.room.code} · you&apos;re {session.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {table.room.status === "waiting"
                    ? "In the lobby"
                    : table.room.status === "ended"
                      ? "Game over"
                      : `Hand ${table.game.hand_no}`}
                </span>
              </span>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-gradient-gold text-gold-foreground shadow-gold-glow">
                <Play className="h-4 w-4" />
              </span>
            </span>
          </button>
        )}
        {session && status === "ready" && (
          <button
            onClick={stand}
            className="-mt-5 text-xs text-muted-foreground underline underline-offset-4"
          >
            Forget this table on this device
          </button>
        )}

        <div className="w-full flex flex-col gap-3 animate-fade-in">
          <label className="block">
            <span className="mb-1 block text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
              Your name
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 20))}
              placeholder="e.g. Alex"
              autoComplete="nickname"
              aria-label="Your name"
              className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-base outline-none transition-colors focus:border-gold/60"
            />
          </label>

          <button
            onClick={create}
            disabled={busy || !configured}
            className="group h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2 disabled:opacity-40 disabled:shadow-none"
          >
            <Plus className="h-4 w-4" />
            Create Game
            <ArrowRight className="h-4 w-4 opacity-70 transition-transform group-hover:translate-x-0.5" />
          </button>

          {!offline && (
            <>
              <div className="relative flex items-center gap-2">
                <span className="h-px flex-1 bg-border" />
                <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                  or join
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <div className="rounded-2xl border border-border bg-surface p-2 flex items-center gap-2 focus-within:border-gold/60 transition-colors">
                <Users className="h-5 w-5 text-muted-foreground ml-2" />
                <input
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  onKeyDown={(e) => e.key === "Enter" && void join()}
                  placeholder="ROOM CODE"
                  inputMode="numeric"
                  className="flex-1 min-w-0 bg-transparent outline-none font-mono-tabular tabular text-lg tracking-[0.25em] placeholder:text-muted-foreground/60 placeholder:tracking-[0.25em]"
                  aria-label="Room code"
                />
                <button
                  onClick={join}
                  disabled={busy || !configured}
                  className="h-11 px-4 rounded-xl bg-surface-3 hover:bg-gold/15 hover:text-gold border border-border-strong text-sm font-semibold tracking-wide uppercase transition-colors disabled:opacity-40"
                >
                  Join
                </button>
              </div>
              {needPin && (
                <div className="rounded-2xl border border-gold/40 bg-surface p-2 flex items-center gap-2 focus-within:border-gold/60 transition-colors">
                  <KeyRound className="h-5 w-5 text-gold ml-2" />
                  <input
                    value={pin}
                    autoFocus
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 8))
                    }
                    onKeyDown={(e) => e.key === "Enter" && void join()}
                    placeholder="TABLE PIN"
                    inputMode="numeric"
                    aria-label="Table PIN"
                    className="flex-1 min-w-0 bg-transparent outline-none font-mono-tabular tabular text-lg tracking-[0.25em] placeholder:text-muted-foreground/60 placeholder:tracking-[0.2em]"
                  />
                </div>
              )}
            </>
          )}
        </div>

        <OfflineMode />

        <nav className="flex w-full flex-wrap justify-center gap-2 text-xs">
          <Link
            to="/display"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-muted-foreground hover:text-foreground"
          >
            <Monitor className="h-3.5 w-3.5" /> Table display
          </Link>
          <Link
            to="/club"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-muted-foreground hover:text-foreground"
          >
            <Trophy className="h-3.5 w-3.5" /> Club leaderboard
          </Link>
        </nav>
        <InstallApp />
      </section>

      <footer className="text-center text-xs text-muted-foreground/60">
        Stackora · Premium poker chip tracker
      </footer>
    </main>
  );
};

export default Index;
