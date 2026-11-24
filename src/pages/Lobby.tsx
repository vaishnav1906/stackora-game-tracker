import { Logo } from "@/components/stackora/Logo";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { RoomCode } from "@/components/stackora/RoomCode";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { friendlyError } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import { ArrowLeft, LogOut, Play, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        inputMode="numeric"
        aria-label={label}
        className="h-11 w-full rounded-xl border border-border-strong bg-surface-2 px-3 font-mono-tabular text-sm outline-none focus:border-gold/60"
      />
    </label>
  );
}

export default function Lobby() {
  const nav = useNavigate();
  const { session, table, status, isHost, me, refresh, stand } = useTableContext();
  const [buyIn, setBuyIn] = useState("");
  const [small, setSmall] = useState("");
  const [big, setBig] = useState("");
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);

  const room = table?.room;

  useEffect(() => {
    if (!session) nav("/", { replace: true });
  }, [session, nav]);

  useEffect(() => {
    if (room && room.status !== "waiting") nav("/game", { replace: true });
  }, [room, nav]);

  useEffect(() => {
    if (!room) return;
    setBuyIn(String(room.base_balance));
    setSmall(String(room.small_blind));
    setBig(String(room.big_blind));
  }, [room?.base_balance, room?.small_blind, room?.big_blind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!table || !room || !session) {
    return (
      <main className="min-h-screen grid place-items-center text-sm text-muted-foreground">
        {status === "error" ? "Can't reach the table. Retrying…" : "Loading the table…"}
      </main>
    );
  }

  const players = table.players;
  const dirty =
    Number(buyIn) !== room.base_balance || Number(small) !== room.small_blind || Number(big) !== room.big_blind;

  const saveSettings = async () => {
    setSaving(true);
    try {
      await api.updateSettings(session, { buyIn: Number(buyIn), smallBlind: Number(small), bigBlind: Number(big) });
      await refresh();
      toast({ title: "Table settings saved" });
    } catch (err) {
      toast({ title: "Could not save the settings", description: friendlyError(err) });
    } finally {
      setSaving(false);
    }
  };

  const setApproval = async (requireApproval: boolean) => {
    try {
      await api.updateSettings(session, { requireApproval });
      await refresh();
    } catch (err) {
      toast({ title: "Could not change the setting", description: friendlyError(err) });
    }
  };

  const start = async () => {
    setStarting(true);
    try {
      if (dirty) await api.updateSettings(session, { buyIn: Number(buyIn), smallBlind: Number(small), bigBlind: Number(big) });
      await api.startGame(session);
      await refresh();
      nav("/game");
    } catch (err) {
      toast({ title: "Could not start the game", description: friendlyError(err) });
    } finally {
      setStarting(false);
    }
  };

  const leave = async () => {
    try {
      if (!isHost) await api.leaveRoom(session);
    } catch (err) {
      toast({ title: "Could not leave", description: friendlyError(err) });
      return;
    }
    stand();
    nav("/");
  };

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
          aria-label={isHost ? "Close the table" : "Leave the table"}
          title={isHost ? "Close the table" : "Leave the table"}
        >
          <LogOut className="h-4 w-4" />
        </button>
      </header>

      <section className="mt-10 flex flex-col items-center">
        <RoomCode code={room.code} />
        <p className="mt-4 text-sm text-muted-foreground">
          {players.length < 2 ? "Share the code. Waiting for players" : "Ready when you are"}
          <span className="inline-block animate-pulse">…</span>
        </p>
      </section>

      <section className="mt-10 flex-1">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
            Players · {players.length}
          </h2>
          <span className="text-[11px] text-muted-foreground font-mono-tabular">
            Buy-in {room.base_balance.toLocaleString()} · Blinds {room.small_blind}/{room.big_blind}
          </span>
        </div>
        <ul className="flex flex-col gap-2">
          {players.map((p) => (
            <li key={p.id}>
              <PlayerCard player={p} compact lobby isYou={p.id === me?.id} />
            </li>
          ))}
        </ul>
      </section>

      {isHost && (
        <section className="mt-6 rounded-2xl border border-border bg-surface p-3">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            <Settings className="h-3.5 w-3.5" />
            Game Settings
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Buy-in" value={buyIn} onChange={setBuyIn} />
            <Field label="Small blind" value={small} onChange={setSmall} />
            <Field label="Big blind" value={big} onChange={setBig} />
          </div>
          <label className="mt-3 flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-semibold">Approve player actions</span>
              <span className="block text-xs text-muted-foreground">You tap approve on each fold, call or raise.</span>
            </span>
            <Switch checked={room.require_approval} onCheckedChange={setApproval} aria-label="Approve player actions" />
          </label>
          <button
            onClick={saveSettings}
            disabled={!dirty || saving}
            className="mt-3 h-11 w-full rounded-xl bg-surface-3 px-4 text-sm font-semibold uppercase tracking-wide transition-colors hover:bg-gold/15 hover:text-gold disabled:opacity-40"
          >
            Apply settings
          </button>
        </section>
      )}

      {isHost ? (
        <button
          onClick={start}
          disabled={players.length < 2 || starting}
          className="mt-8 h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2 disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0"
        >
          <Play className="h-4 w-4" />
          {players.length < 2 ? "Waiting for players" : "Start Game"}
        </button>
      ) : (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/70 p-4 text-center text-sm text-muted-foreground">
          Waiting for the host to start the game.
        </p>
      )}
    </main>
  );
}
