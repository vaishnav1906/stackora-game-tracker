// Small pure helpers: wording and bet maths for the UI. The rules themselves live in the SQL engine.
import type { ActionType, PendingAction, PlayerStatus, Pot, Snapshot, Stage, TablePlayer, TurnInfo } from "@/types/table";

const ERROR_TEXT: Record<string, string> = {
  not_configured: "Stackora is not connected to a server yet. See the README to set one up.",
  network_error: "Can't reach the table. Check your connection and try again.",
  request_failed: "Something went wrong. Please try again.",
  unauthorized: "You are no longer seated at this table.",
  host_only: "Only the host can do that.",
  room_not_found: "No table with that code.",
  game_ended: "That game has ended.",
  name_taken: "That name is already at the table. Pick another.",
  table_full: "This table is full (10 players).",
  not_enough_players: "At least two players with chips are needed.",
  already_started: "The game has already started.",
  buy_in_locked: "The buy-in can't change once the game has started.",
  bad_buy_in: "Enter a buy-in of at least 1 chip.",
  bad_blinds: "The big blind must be at least the small blind, and both at least 1.",
  not_your_turn: "It isn't your turn.",
  betting_closed: "Betting is closed for this street.",
  cannot_check: "You can't check: there's a bet to call.",
  nothing_to_call: "There's nothing to call. You can check.",
  raise_must_exceed_bet: "A raise has to be more than the current bet.",
  raise_too_small: "That raise is below the minimum.",
  not_enough_chips: "You don't have that many chips.",
  bad_action: "That action isn't allowed.",
  action_gone: "That action was already handled.",
  game_not_running: "The game isn't running.",
  no_hand_in_progress: "No hand is in progress.",
  betting_not_finished: "Betting isn't finished yet.",
  betting_not_closed: "Players can still bet, so you can't skip to the showdown.",
  not_at_showdown: "It isn't showdown yet.",
  missing_award: "Pick a winner for every pot.",
  winner_not_eligible: "That player isn't in this pot.",
  hand_not_finished: "Finish the current hand first.",
  finish_the_hand_first: "Finish the current hand first.",
  bad_delta: "Enter how many chips to add or remove.",
  no_eligible_players: "Nobody is left to win this pot. Ask the host to end the hand.",
  adjust_between_hands: "Chips can only be changed between hands for players in the hand.",
  player_not_found: "That player isn't at the table.",
  host_cannot_leave: "The host can't leave. Hand the host role to someone first, or end the game.",
  no_room_code_available: "No room code is available right now. Try again.",
  raise_not_reopened: "You can only call or fold: the last all-in was too small to reopen the betting.",
  nothing_to_undo: "There's nothing to undo in this hand.",
  pin_required: "This table has a PIN. Ask the host for it.",
  wrong_pin: "That PIN is wrong.",
  bad_pin: "A PIN is 4 to 8 digits.",
  registration_closed: "Late registration for this tournament has closed.",
  rebuys_off: "Rebuys are switched off at this table.",
  rebuys_closed: "The rebuy period is over.",
  rebuy_when_out: "In a tournament you can rebuy once you're out of chips.",
  bad_amount: "Enter a valid number of chips.",
  on_break: "It's a break. Skip the break to deal now, or wait for the clock.",
  last_level: "This is already the last level.",
  not_a_tournament: "That's only for tournaments.",
  no_blind_levels: "Add the blind levels before starting the tournament.",
  bad_levels: "Check the blind levels: each needs minutes, and blinds where the big blind is at least the small blind.",
  bad_payouts: "Payouts must be positive percentages that add up to 100.",
  bad_ante: "The ante can't be negative.",
  bad_setting: "That setting is out of range.",
  bad_shot_clock: "The shot clock is off (0) or between 5 and 600 seconds.",
  bad_price: "Enter a buy-in price of 0 or more.",
  mode_locked: "The game type can't change once the game has started.",
  club_not_found: "No club with that code.",
  bad_name: "Enter a name.",
};

export function friendlyError(err: unknown): string {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  const message = err instanceof Error ? err.message : "";
  if (ERROR_TEXT[message]) return ERROR_TEXT[message];
  return message && message.length < 120 ? message : ERROR_TEXT.request_failed;
}

const STAGE_LABEL: Record<Stage, string> = {
  lobby: "Lobby",
  preflop: "Pre-flop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  showdown: "Showdown",
  between: "Hand over",
};

export const stageLabel = (stage: Stage) => STAGE_LABEL[stage];

/** What the host's button should say once betting on this street is finished. */
export function nextStepLabel(stage: Stage, bettingClosed: boolean): string {
  if (bettingClosed) return "Go to showdown";
  switch (stage) {
    case "preflop":
      return "Deal the flop";
    case "flop":
      return "Deal the turn";
    case "turn":
      return "Deal the river";
    default:
      return "Go to showdown";
  }
}

const STATUS_LABEL: Record<PlayerStatus, string> = {
  pending: "Waiting to be let in",
  waiting: "Next hand",
  active: "Active",
  folded: "Folded",
  all_in: "All in",
  out: "Out",
  left: "Left",
};

export const statusLabel = (status: PlayerStatus) => STATUS_LABEL[status];

export function describeAction(action: Pick<PendingAction, "type" | "amount">, turn: TurnInfo | null): string {
  switch (action.type) {
    case "fold":
      return "fold";
    case "check":
      return "check";
    case "call":
      return turn ? `call ${turn.to_call.toLocaleString()}` : "call";
    default:
      return `raise to ${action.amount.toLocaleString()}`;
  }
}

export type BetShortcut = { label: string; value: number };

/** Quick-pick raise-to amounts, kept inside [min, max]. */
export function betShortcuts(opts: { min: number; max: number; pot: number; currentBet: number }): BetShortcut[] {
  const { min, max, pot, currentBet } = opts;
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  // "pot-sized raise": call, then raise by the pot as it stands after calling
  const potRaiseTo = (fraction: number) => clamp(currentBet + fraction * (pot + currentBet));
  return [
    { label: "Min", value: min },
    { label: "½ Pot", value: potRaiseTo(0.5) },
    { label: "Pot", value: potRaiseTo(1) },
    { label: "All In", value: max },
  ];
}

/** The primary bet button wording: "Bet 40" when nobody has bet yet, "Raise to 120" otherwise. */
export function raiseWording(currentBet: number, amount: number, max: number) {
  const verb = currentBet === 0 ? "Bet" : "Raise";
  return amount >= max ? { verb: "All In", suffix: "" } : { verb, suffix: currentBet === 0 ? "" : "to" };
}

/** How the seat is dressed on the table. */
export function seatBadges(snapshot: Snapshot, player: TablePlayer): string[] {
  const out: string[] = [];
  if (snapshot.game.dealer_id === player.id) out.push("D");
  if (snapshot.game.sb_id === player.id && snapshot.game.stage !== "lobby") out.push("SB");
  if (snapshot.game.bb_id === player.id && snapshot.game.stage !== "lobby") out.push("BB");
  if (snapshot.game.straddle_id === player.id && snapshot.game.stage !== "lobby") out.push("STR");
  return out;
}

/** Players who are seated at the table (not those waiting for the host to let them in). */
export const seated = (snapshot: Snapshot) => snapshot.players.filter((p) => p.status !== "pending");

/** How the host approves actions, in words. */
export function approvalSummary(room: Snapshot["room"]): string {
  if (!room.require_approval) return "Auto-approve: every action applies straight away.";
  const what =
    room.approval_threshold > 0 ? `bets and raises of ${room.approval_threshold.toLocaleString()}+ chips` : "every bet and raise";
  const when = room.approval_timeout > 0 ? `, approved automatically after ${room.approval_timeout}s` : "";
  return `You approve ${what}${when}.`;
}

export const isBettingStage = (stage: Stage) => ["preflop", "flop", "turn", "river"].includes(stage);

export const potTitle = (pot: Pot, total: number) =>
  total === 1 ? "Pot" : pot.idx === 0 ? "Main pot" : `Side pot ${pot.idx}`;

/** A pot with one eligible player is just a returned bet: nobody has to pick a winner. */
export const needsWinner = (pot: Pot) => pot.eligible.length > 1;

/** True once every pot that needs a winner has at least one. */
export function awardsReady(pots: Pot[], awards: Record<number, string[]>) {
  return pots.every((pot) => !needsWinner(pot) || (awards[pot.idx]?.length ?? 0) > 0);
}

export function netResult(player: TablePlayer, buyIn: number) {
  return player.balance - buyIn;
}

export function actionLabel(type: ActionType) {
  return { fold: "Fold", check: "Check", call: "Call", raise: "Raise" }[type];
}
