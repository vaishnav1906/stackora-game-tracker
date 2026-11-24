// The shape of what the server sends (see get_table in supabase/003_game_night.sql).

export type PlayerStatus = "pending" | "waiting" | "active" | "folded" | "all_in" | "out" | "left";
export type Stage = "lobby" | "preflop" | "flop" | "turn" | "river" | "showdown" | "between";
export type RoomStatus = "waiting" | "playing" | "ended" | "test";
export type ActionType = "fold" | "check" | "call" | "raise";
export type GameMode = "cash" | "tournament";

/** One tournament level: blinds for a number of minutes, or a break. */
export type BlindLevel = { sb?: number; bb?: number; ante?: number; minutes: number; break?: boolean };

export type TableRoom = {
  id: string;
  code: string;
  status: RoomStatus;
  base_balance: number;
  small_blind: number;
  big_blind: number;
  require_approval: boolean;
  ante: number;
  straddle: boolean;
  /** Only bets and raises of at least this many chips need approval (0: every bet and raise does). */
  approval_threshold: number;
  /** Pending actions are approved automatically after this many seconds (0: never). */
  approval_timeout: number;
  /** Seconds per decision (0: no clock). */
  shot_clock: number;
  /** Extra seconds each player can use over a whole game. */
  time_bank: number;
  /** What one buy-in costs in money (0: chips only). */
  buy_in_price: number;
  currency: string;
  pin: string | null;
  join_approval: boolean;
  mode: GameMode;
  blind_levels: BlindLevel[];
  /** Percent of the prize pool for 1st, 2nd, ... */
  payouts: number[];
  /** Tournament: rebuys and late joins are allowed during this many levels. */
  rebuy_levels: number;
  allow_rebuys: boolean;
  club: { code: string; name: string } | null;
};

export type LevelState = {
  idx: number;
  level: BlindLevel;
  next: BlindLevel | null;
  seconds_left: number | null;
  paused: boolean;
  started: boolean;
  count: number;
  /** Counting only real levels, not breaks. */
  level_no: number;
};

export type TableGame = {
  hand_no: number;
  stage: Stage;
  pot: number;
  current_bet: number;
  last_raise: number;
  dealer_id: string | null;
  sb_id: string | null;
  bb_id: string | null;
  straddle_id: string | null;
  is_bomb: boolean;
  bomb_next: number;
  turn_id: string | null;
  street_done: boolean;
  betting_closed: boolean;
  uncontested: boolean;
  updated_at?: string;
  can_undo: boolean;
  undo_label: string | null;
  level: LevelState | null;
};

export type TablePlayer = {
  id: string;
  name: string;
  balance: number;
  is_host: boolean;
  is_cohost: boolean;
  status: PlayerStatus;
  bet: number;
  committed: number;
  acted: boolean;
  seat: number;
  time_bank: number;
  hands_played: number;
  eliminated: boolean;
  /** Chips bought this game (buy-in, rebuys and host adjustments). */
  total_in: number;
  buy_ins: number;
};

export type PendingAction = { id: string; player_id: string; type: ActionType; amount: number; created_at?: string };

export type RebuyRequest = { id: string; player_id: string; amount: number; created_at?: string };

export type TurnInfo = {
  player_id: string;
  to_call: number;
  can_check: boolean;
  can_raise: boolean;
  /** True when the player has chips to raise but a short all-in did not reopen the betting for them. */
  raise_locked: boolean;
  min_raise_to: number;
  max_raise_to: number;
  started_at: string | null;
  /** When the shot clock runs out (before the time bank). */
  clock_at: string | null;
  /** When the time bank runs out too and the player is checked or folded. */
  deadline: string | null;
  time_bank: number;
};

export type Pot = { idx: number; amount: number; eligible: string[] };

export type LogEntry = { id: number; hand_no: number; message: string };

export type GameResult = {
  player_id: string;
  name: string;
  place: number;
  entries: number;
  total_in: number;
  final_chips: number;
  net_chips: number;
  /** Money paid in (buy-ins and rebuys). */
  paid: number;
  /** Money taken home: cash-out value, or the tournament prize. */
  prize: number;
  net_money: number;
};

export type Snapshot = {
  server_time?: string;
  room: TableRoom;
  game: TableGame;
  players: TablePlayer[];
  pending: PendingAction[];
  requests: RebuyRequest[];
  turn: TurnInfo | null;
  pots: Pot[];
  prize_pool: { entries: number; money: number };
  results: GameResult[];
  log: LogEntry[];
};

export type History = {
  log: { at: string; hand_no: number; message: string }[];
  ledger: { at: string; hand_no: number; player: string; kind: "buy_in" | "rebuy" | "adjust"; chips: number; money: number }[];
  wins: { hand_no: number; player: string; amount: number }[];
};

export type ClubBoard = {
  club: { code: string; name: string; created_at: string; currency: string };
  leaderboard: {
    name: string;
    games: number;
    wins: number;
    net_money: number;
    net_chips: number;
    hands_played: number;
    hands_won: number;
    biggest_pot: number;
  }[];
  games: { room_code: string; mode: GameMode; ended_at: string; players: number; winner: string; prize_pool: number }[];
};

/** What a phone keeps so it can come back to its seat. The token is private to this device. */
export type Session = {
  roomId: string;
  playerId: string;
  token: string;
  code: string;
  name: string;
};
