// The shape of what the server sends (see get_table in supabase/002_game_engine.sql).

export type PlayerStatus = "waiting" | "active" | "folded" | "all_in" | "out" | "left";
export type Stage = "lobby" | "preflop" | "flop" | "turn" | "river" | "showdown" | "between";
export type RoomStatus = "waiting" | "playing" | "ended" | "test";
export type ActionType = "fold" | "check" | "call" | "raise";

export type TableRoom = {
  id: string;
  code: string;
  status: RoomStatus;
  base_balance: number;
  small_blind: number;
  big_blind: number;
  require_approval: boolean;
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
  turn_id: string | null;
  street_done: boolean;
  betting_closed: boolean;
  uncontested: boolean;
};

export type TablePlayer = {
  id: string;
  name: string;
  balance: number;
  is_host: boolean;
  status: PlayerStatus;
  bet: number;
  committed: number;
  acted: boolean;
  seat: number;
};

export type PendingAction = { id: string; player_id: string; type: ActionType; amount: number; created_at?: string };

export type TurnInfo = {
  player_id: string;
  to_call: number;
  can_check: boolean;
  can_raise: boolean;
  min_raise_to: number;
  max_raise_to: number;
};

export type Pot = { idx: number; amount: number; eligible: string[] };

export type LogEntry = { id: number; hand_no: number; message: string };

export type Snapshot = {
  room: TableRoom;
  game: TableGame;
  players: TablePlayer[];
  pending: PendingAction[];
  turn: TurnInfo | null;
  pots: Pot[];
  log: LogEntry[];
};

/** What a phone keeps so it can come back to its seat. The token is private to this device. */
export type Session = {
  roomId: string;
  playerId: string;
  token: string;
  code: string;
  name: string;
};
