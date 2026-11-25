import { ExportButtons } from "@/components/stackora/ExportButton";
import { InstallApp } from "@/components/stackora/InstallApp";
import { SettleUp } from "@/components/stackora/SettleUp";
import { RebuyAsk } from "@/components/stackora/TableActions";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { usePrefs } from "@/hooks/useAlerts";
import { toast } from "@/hooks/use-toast";
import { say } from "@/lib/announce";
import { formatMoney, liveNets, signedMoney } from "@/lib/settle";
import { friendlyError, seated } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { leaveRoom } from "@/services/gameService";
import { useTableContext } from "@/state/table";
import { ListOrdered, Monitor, Users } from "lucide-react";
import { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

const signed = (n: number) =>
  n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString();

function Heading({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-6 mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">
      {children}
    </h3>
  );
}

/** Standings, settle-up, the table log, export, this phone's alerts, and a way to leave. Every player. */
export function TableMenu() {
  const { table, session, me, stand, isOwner, offline } = useTableContext();
  const [prefs, setPrefs] = usePrefs();
  const nav = useNavigate();
  if (!table) return null;

  const { room } = table;
  const money = Number(room.buy_in_price) > 0;
  const nets = liveNets(table);
  const netById = new Map(nets.map((n) => [n.id, n]));
  const standings = [...seated(table)].sort(
    (a, b) => b.balance + b.committed - (a.balance + a.committed),
  );
  const log = [...table.log].reverse();
  const tournament = room.mode === "tournament";

  const leave = async () => {
    if (!session) return;
    if (
      !window.confirm(
        "Leave the table? Any chips you've put in the pot stay there.",
      )
    )
      return;
    try {
      await leaveRoom(session);
      stand();
      nav("/");
    } catch (err) {
      toast({ title: "Could not leave", description: friendlyError(err) });
    }
  };

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          aria-label="Table menu"
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
        >
          <ListOrdered className="h-4 w-4" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-full sm:max-w-sm bg-surface border-r border-border-strong overflow-y-auto"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-2xl">
            The <span className="gold-text">Table</span>
          </SheetTitle>
          <SheetDescription>
            Room {room.code}
            {room.club && <> · {room.club.name}</>}
            {tournament && table.prize_pool.entries > 0 && (
              <>
                {" "}
                · Prize pool{" "}
                {money
                  ? formatMoney(table.prize_pool.money, room.currency)
                  : `${table.prize_pool.entries} entries`}
              </>
            )}
          </SheetDescription>
        </SheetHeader>

        <Heading>Standings</Heading>
        <ol className="flex flex-col gap-1.5" data-testid="standings">
          {standings.map((p, i) => {
            const n = netById.get(p.id);
            const net = n ? (money && !tournament ? n.money : n.chips) : 0;
            return (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm"
              >
                <span className="w-5 text-muted-foreground font-mono-tabular">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {p.name}
                  {p.id === me?.id && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      (you)
                    </span>
                  )}
                  {p.buy_ins > 1 && (
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                      ×{p.buy_ins}
                    </span>
                  )}
                </span>
                <span className="font-mono-tabular">
                  {(p.balance + p.committed).toLocaleString()}
                </span>
                {!tournament && (
                  <span
                    className={cn(
                      "w-20 text-right font-mono-tabular text-xs",
                      net > 0
                        ? "text-success"
                        : net < 0
                          ? "text-destructive"
                          : "text-muted-foreground",
                    )}
                  >
                    {money ? signedMoney(net, room.currency) : signed(net)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {!tournament && room.status === "playing" && (
          <>
            <Heading>If we stopped now</Heading>
            <SettleUp
              nets={nets.map((n) => ({
                name: n.name,
                net: money ? n.money : n.chips,
              }))}
              currency={room.currency}
              money={money}
              note={
                money
                  ? undefined
                  : "Set a buy-in price in the settings to see money."
              }
            />
          </>
        )}

        {me &&
          room.status === "playing" &&
          room.allow_rebuys &&
          !tournament &&
          !me.is_host &&
          !me.is_cohost && (
            <>
              <Heading>Chips</Heading>
              <RebuyAsk table={table} me={me} allowTopUp />
            </>
          )}

        <Heading>This phone</Heading>
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm">
          <label className="flex items-center justify-between">
            Sound on your turn
            <Switch
              checked={prefs.sound}
              onCheckedChange={(on) => setPrefs({ sound: on })}
              aria-label="Sound on your turn"
            />
          </label>
          <label className="flex items-center justify-between">
            Vibrate on your turn
            <Switch
              checked={prefs.vibrate}
              onCheckedChange={(on) => setPrefs({ vibrate: on })}
              aria-label="Vibrate on your turn"
            />
          </label>
          {(isOwner || offline) && (
            <label className="flex items-center justify-between">
              Announce moves out loud
              <Switch
                checked={prefs.voice ?? true}
                onCheckedChange={(on) => {
                  setPrefs({ voice: on });
                  if (on) say("Announcements on"); // also lets iPhones speak from now on
                }}
                aria-label="Announce moves out loud"
              />
            </label>
          )}
          <label className="flex items-center justify-between">
            Keep the screen on
            <Switch
              checked={prefs.keepAwake}
              onCheckedChange={(on) => setPrefs({ keepAwake: on })}
              aria-label="Keep the screen on"
            />
          </label>
          <div>
            <InstallApp compact />
          </div>
        </div>

        <Heading>More</Heading>
        <div className="flex flex-col gap-2">
          <ExportButtons />
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/display/${room.code}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
            >
              <Monitor className="h-3.5 w-3.5" /> Table display
            </Link>
            {room.club && (
              <Link
                to={`/club/${room.club.code}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
              >
                <Users className="h-3.5 w-3.5" /> Club leaderboard
              </Link>
            )}
          </div>
        </div>

        <Heading>Log</Heading>
        <ul className="flex flex-col gap-1 text-sm" data-testid="table-log">
          {log.map((entry) => (
            <li key={entry.id} className="flex gap-2 text-foreground/85">
              <span className="w-7 shrink-0 text-right font-mono-tabular text-[11px] text-muted-foreground">
                {entry.hand_no > 0 ? `#${entry.hand_no}` : ""}
              </span>
              <span>{entry.message}</span>
            </li>
          ))}
        </ul>

        {!me?.is_host && (
          <button
            onClick={leave}
            className="mt-8 h-12 w-full rounded-2xl border-2 border-destructive/60 text-sm font-semibold uppercase tracking-wide text-destructive hover:bg-destructive hover:text-destructive-foreground"
          >
            Leave the table
          </button>
        )}
      </SheetContent>
    </Sheet>
  );
}
