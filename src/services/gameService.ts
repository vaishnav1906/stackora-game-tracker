import { BackendError, getBackend } from "@/lib/backend";
import type { ActionType, Session, Snapshot } from "@/types/table";

function backend() {
  const b = getBackend();
  if (!b) throw new BackendError("not_configured", "Stackora is not connected to a backend.");
  return b;
}

const auth = (s: Session) => ({ p_room: s.roomId, p_player: s.playerId, p_token: s.token });

type Joined = { room_id: string; code: string; player_id: string; token: string };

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

export async function joinRoom(code: string, name: string): Promise<Session> {
  const joined = await backend().rpc<Joined>("join_room", { p_code: code.trim(), p_name: name });
  return toSession(joined, name.trim() || "Player");
}

export function getTable(roomId: string): Promise<Snapshot | null> {
  return backend().rpc<Snapshot | null>("get_table", { p_room: roomId });
}

export const subscribeToRoom = (roomId: string, onChange: () => void) => backend().subscribe(roomId, onChange);

// ---- everyone
export const submitAction = (s: Session, type: ActionType, amount = 0) =>
  backend().rpc<{ status: "pending" | "applied"; action_id: string }>("submit_action", {
    ...auth(s),
    p_type: type,
    p_amount: amount,
  });
export const cancelAction = (s: Session) => backend().rpc("cancel_action", auth(s));
export const leaveRoom = (s: Session) => backend().rpc("leave_room", auth(s));

// ---- host only (the server checks)
export const startGame = (s: Session) => backend().rpc("start_game", auth(s));
export const updateSettings = (
  s: Session,
  settings: { buyIn?: number; smallBlind?: number; bigBlind?: number; requireApproval?: boolean },
) =>
  backend().rpc("update_settings", {
    ...auth(s),
    p_buy_in: settings.buyIn,
    p_small_blind: settings.smallBlind,
    p_big_blind: settings.bigBlind,
    p_require_approval: settings.requireApproval,
  });
export const resolveAction = (s: Session, actionId: string, approve: boolean) =>
  backend().rpc("resolve_action", { ...auth(s), p_action: actionId, p_approve: approve });
export const hostAct = (s: Session, target: string, type: ActionType, amount = 0) =>
  backend().rpc("host_act", { ...auth(s), p_target: target, p_type: type, p_amount: amount });
export const advanceStage = (s: Session, toShowdown = false) =>
  backend().rpc("advance_stage", { ...auth(s), p_to_showdown: toShowdown });
export const awardPots = (s: Session, awards: { pot: number; winners: string[] }[]) =>
  backend().rpc("award_pots", { ...auth(s), p_awards: awards });
export const nextHand = (s: Session) => backend().rpc("next_hand", auth(s));
export const adjustBalance = (s: Session, target: string, delta: number) =>
  backend().rpc("adjust_balance", { ...auth(s), p_target: target, p_delta: delta });
export const removePlayer = (s: Session, target: string) =>
  backend().rpc("remove_player", { ...auth(s), p_target: target });
export const endGame = (s: Session) => backend().rpc("end_game", auth(s));
