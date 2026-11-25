import {
  Group,
  NumberField,
  Segmented,
  SmallButton,
  TextField,
  ToggleRow,
} from "@/components/stackora/FormBits";
import { LevelsEditor } from "@/components/stackora/LevelsEditor";
import { toast } from "@/hooks/use-toast";
import { parsePayouts } from "@/lib/levels";
import { formatMoney } from "@/lib/settle";
import { friendlyError } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Snapshot } from "@/types/table";
import { Clock, Coins, Gavel, Lock, Trophy, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

type Draft = {
  buyIn: string;
  price: string;
  currency: string;
  small: string;
  big: string;
  ante: string;
  threshold: string;
  timeout: string;
  shotClock: string;
  timeBank: string;
  pin: string;
  payouts: string;
  rebuyLevels: string;
  club: string;
};

const fromRoom = (room: Snapshot["room"]): Draft => ({
  buyIn: String(room.base_balance),
  price: String(Number(room.buy_in_price) || 0),
  currency: room.currency,
  small: String(room.small_blind),
  big: String(room.big_blind),
  ante: String(room.ante),
  threshold: String(room.approval_threshold),
  timeout: String(room.approval_timeout),
  shotClock: String(room.shot_clock),
  timeBank: String(room.time_bank),
  pin: room.pin ?? "",
  payouts: room.payouts.join(", "),
  rebuyLevels: String(room.rebuy_levels),
  club: room.club?.code ?? "",
});

/**
 * Every table setting. In the lobby everything can change; once the game runs, the buy-in, its price and the
 * game type are fixed (the ledger depends on them).
 */
export function TableSettings({
  table,
  hideBuyIn = false,
}: {
  table: Snapshot;
  hideBuyIn?: boolean;
}) {
  const { session, refresh, offline } = useTableContext();
  const { room } = table;
  const inLobby = room.status === "waiting";
  const tournament = room.mode === "tournament";
  // the table refreshes every few seconds: only react when a saved value really changed
  const savedKey = JSON.stringify(fromRoom(room));
  const saved = useMemo(() => JSON.parse(savedKey) as Draft, [savedKey]);
  const [draft, setDraft] = useState<Draft>(saved);
  const [busy, setBusy] = useState(false);
  const [newClub, setNewClub] = useState("");
  const previous = useRef(saved);

  // take new saved values, but keep anything the host is in the middle of typing
  useEffect(() => {
    const before = previous.current;
    previous.current = saved;
    setDraft((d) => {
      const next = { ...d };
      (Object.keys(saved) as (keyof Draft)[]).forEach((k) => {
        if (d[k] === before[k]) next[k] = saved[k];
      });
      return next;
    });
  }, [saved]);

  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (v: string) => setDraft((d) => ({ ...d, [key]: v })),
  });
  const changed = (key: keyof Draft) => draft[key] !== saved[key];
  const dirty = (Object.keys(draft) as (keyof Draft)[]).some(changed);

  const apply = async (label: string, patch: api.SettingsPatch) => {
    if (!session) return false;
    setBusy(true);
    try {
      await api.updateSettings(session, patch);
      await refresh();
      return true;
    } catch (err) {
      toast({ title: label, description: friendlyError(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const n = (key: keyof Draft) =>
      changed(key) ? Number(draft[key] || 0) : undefined;
    let payouts: number[] | undefined;
    if (changed("payouts")) {
      const parsed = parsePayouts(draft.payouts);
      if (!parsed) {
        toast({
          title: "Check the payouts",
          description:
            "Percentages separated by commas, adding up to 100 (e.g. 50, 30, 20).",
        });
        return;
      }
      payouts = parsed;
    }
    const ok = await apply("Could not save the settings", {
      buyIn: n("buyIn"),
      buyInPrice: n("price"),
      currency: changed("currency") ? draft.currency : undefined,
      smallBlind: n("small"),
      bigBlind: n("big"),
      ante: n("ante"),
      approvalThreshold: n("threshold"),
      approvalTimeout: n("timeout"),
      shotClock: n("shotClock"),
      timeBank: n("timeBank"),
      pin: changed("pin") ? draft.pin.trim() : undefined,
      payouts,
      rebuyLevels: n("rebuyLevels"),
      clubCode: changed("club") ? draft.club.trim() : undefined,
    });
    if (ok) toast({ title: "Table settings saved" });
  };

  const makeClub = async () => {
    try {
      const club = await api.createClub(newClub);
      setNewClub("");
      if (await apply("Could not link the club", { clubCode: club.code })) {
        toast({
          title: `Club "${club.name}" created`,
          description: `Its code is ${club.code}. Use it for every game night.`,
        });
      }
    } catch (err) {
      toast({
        title: "Could not create the club",
        description: friendlyError(err),
      });
    }
  };

  const price = Number(draft.price) || 0;

  return (
    <div className="flex flex-col gap-3" data-testid="table-settings">
      {inLobby && (
        <Segmented
          label="Game type"
          value={room.mode}
          options={[
            { value: "cash", label: "Cash game" },
            { value: "tournament", label: "Tournament" },
          ]}
          onChange={(mode) =>
            void apply("Could not change the game type", { mode })
          }
          disabled={busy}
        />
      )}

      <Group title="Chips and money" icon={<Coins className="h-3.5 w-3.5" />}>
        <div
          className={
            hideBuyIn
              ? "grid grid-cols-[1fr_4.5rem] gap-2"
              : "grid grid-cols-[1fr_1fr_4.5rem] gap-2"
          }
        >
          {!hideBuyIn && (
            <NumberField
              label="Buy-in chips"
              {...field("buyIn")}
              disabled={!inLobby}
            />
          )}
          <NumberField
            label={hideBuyIn ? "Price of a buy-in" : "Price"}
            {...field("price")}
            decimals
            disabled={!inLobby}
          />
          <TextField label="Currency" {...field("currency")} maxLength={4} />
        </div>
        <p className="text-[11px] text-muted-foreground">
          {price > 0
            ? `Each buy-in costs ${formatMoney(price, draft.currency)} for ${Number(draft.buyIn || 0).toLocaleString()} chips. The settle-up shows money.`
            : "Price 0: play for chips only. The settle-up shows chips."}
        </p>
        {tournament ? (
          <NumberField
            label="Rebuy levels"
            {...field("rebuyLevels")}
            hint="Rebuys and late joins are open for this many levels (0: freezeout)."
          />
        ) : (
          <ToggleRow
            title="Rebuys"
            detail="Players can ask for more chips between hands."
            checked={room.allow_rebuys}
            onChange={(on) =>
              void apply("Could not change rebuys", { allowRebuys: on })
            }
            disabled={busy}
          />
        )}
      </Group>

      {tournament ? (
        <Group
          title="Blind levels and payouts"
          icon={<Trophy className="h-3.5 w-3.5" />}
        >
          <LevelsEditor
            levels={room.blind_levels}
            busy={busy}
            onSave={(blindLevels) =>
              apply("Could not save the levels", { blindLevels })
            }
          />
          <TextField
            label="Payouts (%)"
            {...field("payouts")}
            placeholder="50, 30, 20"
          />
        </Group>
      ) : (
        <Group title="Blinds" icon={<Coins className="h-3.5 w-3.5" />}>
          <div className="grid grid-cols-3 gap-2">
            <NumberField label="Small blind" {...field("small")} />
            <NumberField label="Big blind" {...field("big")} />
            <NumberField label="Ante" {...field("ante")} />
          </div>
          <ToggleRow
            title="Straddle"
            detail="The player after the big blind posts double the big blind and acts last before the flop."
            checked={room.straddle}
            onChange={(on) =>
              void apply("Could not change the straddle", { straddle: on })
            }
            disabled={busy}
          />
          {!inLobby && (
            <p className="text-[11px] text-muted-foreground">
              Blind changes apply from the next hand.
            </p>
          )}
        </Group>
      )}

      {!offline && (
        <Group title="Approvals" icon={<Gavel className="h-3.5 w-3.5" />}>
          <ToggleRow
            title="Approve bets and raises"
            detail="Checks, calls and folds always apply straight away."
            checked={room.require_approval}
            onChange={(on) =>
              void apply("Could not change the setting", {
                requireApproval: on,
              })
            }
            disabled={busy}
          />
          {room.require_approval && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="Only bets from"
                {...field("threshold")}
                suffix="chips"
                hint="0: every bet and raise waits for you."
              />
              <NumberField
                label="Auto-approve after"
                {...field("timeout")}
                suffix="s"
                hint="0: wait for you."
              />
            </div>
          )}
        </Group>
      )}

      <Group title="Shot clock" icon={<Clock className="h-3.5 w-3.5" />}>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Per decision"
            {...field("shotClock")}
            suffix="s"
            hint="0: no clock."
          />
          <NumberField
            label="Time bank"
            {...field("timeBank")}
            suffix="s"
            hint="Extra time per player, for the whole game."
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          When time runs out the player checks if they can, otherwise folds.
        </p>
      </Group>

      {!offline && (
        <Group title="Privacy" icon={<Lock className="h-3.5 w-3.5" />}>
          <TextField
            label="Table PIN"
            {...field("pin")}
            placeholder="None"
            maxLength={8}
            inputMode="numeric"
          />
          <ToggleRow
            title="Let players in yourself"
            detail="New players wait until you accept them."
            checked={room.join_approval}
            onChange={(on) =>
              void apply("Could not change the setting", { joinApproval: on })
            }
            disabled={busy}
          />
        </Group>
      )}

      <Group title="Club" icon={<Users className="h-3.5 w-3.5" />}>
        <p className="text-[11px] text-muted-foreground">
          {room.club
            ? `Results are saved to ${room.club.name}'s leaderboard.`
            : "Link a club to keep a leaderboard for your regular group."}
        </p>
        <TextField
          label="Club code"
          {...field("club")}
          placeholder="e.g. K7Q2MD"
          maxLength={8}
        />
        {!room.club && (
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Or start a new club"
                value={newClub}
                onChange={setNewClub}
                placeholder="Club name"
                maxLength={40}
              />
            </div>
            <SmallButton
              onClick={() => void makeClub()}
              disabled={!newClub.trim() || busy}
            >
              Create
            </SmallButton>
          </div>
        )}
      </Group>

      <SmallButton
        tone="gold"
        onClick={() => void save()}
        disabled={!dirty || busy}
      >
        {busy ? "Saving…" : "Save settings"}
      </SmallButton>
    </div>
  );
}
