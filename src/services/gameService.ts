import { BackendError, getBackend } from "@/lib/backend";
import type { ActionType, BlindLevel, ClubBoard, GameMode, History, Session, Snapshot } from "@/types/table";

function backend() {
  const b = getBackend();
  if (!b) throw new BackendError("not_configured", "Stackora is not connected to a backend.");
  return b;
}

const auth = (s: Session) => ({ p_room: s.roomId, p_player: s.playerId, p_token: s.token });

/** A fresh id for one tap. Sent with the request, so a retry of the same tap is never applied twice. */
export function requestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16),
  );
}

/**
 * Calls that change the table: on a dropped connection, try once more with the same arguments. The request id
 * inside them makes the second attempt harmless if the first one did reach the server.
 */
async function send<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await backend().rpc<T>(name, args);
  } catch (err) {
    if (err instanceof BackendError && err.code === "network_error") {
      await new Promise((r) => setTimeout(r, 700));
      return backend().rpc<T>(name, args);
    }
    throw err;
  }
}

type Joined = { room_id: string; code: string; player_id: string; token: string; pending?: boolean };

const toSession = (joined: Joined, name: string): Session => ({
  roomId: joined.room_id,
  playerId: joined.player_id,
  token: joined.token,
  code: joined.code,
  name,
});

export async function createRoom(
  name: string,
  options: { buyIn?: number; smallBlind?: number; bigBlind?: number } = {},
): Promise<Session> {
  const joined = await backend().rpc<Joined>("create_room", {
    p_name: name,
    p_buy_in: options.buyIn ?? 1000,
    p_small_blind: options.smallBlind ?? 10,
    p_big_blind: options.bigBlind ?? 20,
  });
  return toSession(joined, name.trim() || "Host");
}

export async function joinRoom(code: string, name: string, pin?: string): Promise<Session> {
  const joined = await backend().rpc<Joined>("join_room", { p_code: code.trim(), p_name: name, p_pin: pin || undefined });
  return toSession(joined, name.trim() || "Player");
}

export function getTable(roomId: string): Promise<Snapshot | null> {
  return backend().rpc<Snapshot | null>("get_table", { p_room: roomId });
}

export function getTableByCode(code: string, pin?: string): Promise<Snapshot> {
  return backend().rpc<Snapshot>("get_table_by_code", { p_code: code.trim(), p_pin: pin || undefined });
}

/** Lets the server apply what a timer decided (auto-approvals, a player out of time). Cheap; safe to call often. */
export const tick = (roomId: string) => backend().rpc<boolean>("tick", { p_room: roomId });

export const subscribeToRoom = (roomId: string, onChange: () => void) => backend().subscribe(roomId, onChange);

export const getHistory = (s: Session) => backend().rpc<History>("get_history", auth(s));

// ---- everyone
export const submitAction = (s: Session, type: ActionType, amount = 0) =>
  send<{ status: "pending" | "applied"; action_id: string; repeat?: boolean }>("submit_action", {
    ...auth(s),
    p_type: type,
    p_amount: amount,
    p_request: requestId(),
  });
export const cancelAction = (s: Session) => send("cancel_action", auth(s));
export const leaveRoom = (s: Session) => backend().rpc("leave_room", auth(s));
export const requestRebuy = (s: Session, amount?: number) =>
  backend().rpc<{ request_id: string; amount: number }>("request_rebuy", { ...auth(s), p_amount: amount });
export const cancelRebuy = (s: Session) => send("cancel_rebuy", auth(s));

// ---- host only (the server checks)
export const startGame = (s: Session) => backend().rpc("start_game", auth(s));

export type SettingsPatch = {
  buyIn?: number;
  smallBlind?: number;
  bigBlind?: number;
  requireApproval?: boolean;
  ante?: number;
  straddle?: boolean;
  approvalThreshold?: number;
  approvalTimeout?: number;
  shotClock?: number;
  timeBank?: number;
  buyInPrice?: number;
  currency?: string;
  /** "" removes the PIN. */
  pin?: string;
  joinApproval?: boolean;
  mode?: GameMode;
  blindLevels?: BlindLevel[];
  payouts?: number[];
  rebuyLevels?: number;
  allowRebuys?: boolean;
  /** "" unlinks the club. */
  clubCode?: string;
};

export const updateSettings = (s: Session, settings: SettingsPatch) =>
  backend().rpc("update_settings", {
    ...auth(s),
    p_buy_in: settings.buyIn,
    p_small_blind: settings.smallBlind,
    p_big_blind: settings.bigBlind,
    p_require_approval: settings.requireApproval,
    p_ante: settings.ante,
    p_straddle: settings.straddle,
    p_approval_threshold: settings.approvalThreshold,
    p_approval_timeout: settings.approvalTimeout,
    p_shot_clock: settings.shotClock,
    p_time_bank: settings.timeBank,
    p_buy_in_price: settings.buyInPrice,
    p_currency: settings.currency,
    p_pin: settings.pin,
    p_join_approval: settings.joinApproval,
    p_mode: settings.mode,
    p_blind_levels: settings.blindLevels,
    p_payouts: settings.payouts,
    p_rebuy_levels: settings.rebuyLevels,
    p_allow_rebuys: settings.allowRebuys,
    p_club_code: settings.clubCode,
  });
export const resolveAction = (s: Session, actionId: string, approve: boolean) =>
  send("resolve_action", { ...auth(s), p_action: actionId, p_approve: approve });
export const hostAct = (s: Session, target: string, type: ActionType, amount = 0) =>
  backend().rpc("host_act", { ...auth(s), p_target: target, p_type: type, p_amount: amount });
export const advanceStage = (s: Session, toShowdown = false) =>
  send("advance_stage", { ...auth(s), p_to_showdown: toShowdown, p_request: requestId() });
export const awardPots = (s: Session, awards: { pot: number; winners: string[]; run?: number }[], runTwice = false) =>
  send("award_pots", { ...auth(s), p_awards: awards, p_run_twice: runTwice, p_request: requestId() });
export const nextHand = (s: Session) => send("next_hand", { ...auth(s), p_request: requestId() });
export const undoLast = (s: Session) => send("undo_last", { ...auth(s), p_request: requestId() });
export const adjustBalance = (s: Session, target: string, delta: number) =>
  backend().rpc("adjust_balance", { ...auth(s), p_target: target, p_delta: delta });
export const removePlayer = (s: Session, target: string) =>
  backend().rpc("remove_player", { ...auth(s), p_target: target });
export const endGame = (s: Session) => send("end_game", auth(s));
export const respondJoin = (s: Session, target: string, accept: boolean) =>
  send("respond_join", { ...auth(s), p_target: target, p_accept: accept });
export const transferHost = (s: Session, target: string) => backend().rpc("transfer_host", { ...auth(s), p_target: target });
export const setCohost = (s: Session, target: string, on: boolean) =>
  backend().rpc("set_cohost", { ...auth(s), p_target: target, p_on: on });
export const resolveRebuy = (s: Session, requestId_: string, approve: boolean) =>
  send("resolve_rebuy", { ...auth(s), p_request: requestId_, p_approve: approve });
export const addRebuy = (s: Session, target: string, amount?: number) =>
  backend().rpc("add_rebuy", { ...auth(s), p_target: target, p_amount: amount });
export const setBombPot = (s: Session, amount: number) => backend().rpc("set_bomb_pot", { ...auth(s), p_amount: amount });
export const pauseClock = (s: Session, paused: boolean) => backend().rpc("pause_clock", { ...auth(s), p_paused: paused });
export const nextLevel = (s: Session) => send("next_level", { ...auth(s), p_request: requestId() });

// ---- clubs
export const createClub = (name: string) => backend().rpc<{ code: string; name: string }>("create_club", { p_name: name });
export const getClub = (code: string) => backend().rpc<ClubBoard>("get_club", { p_code: code.trim() });

// ---- errors
export function reportError(report: { message: string; stack?: string; url?: string; roomId?: string; agent?: string }) {
  const b = getBackend();
  if (!b) return Promise.resolve();
  return b
    .rpc("log_client_error", {
      p_message: report.message,
      p_stack: report.stack,
      p_url: report.url,
      p_room: report.roomId,
      p_agent: report.agent,
    })
    .catch(() => undefined);
}
