/** Mock multiplayer game state — single source of truth driving all screens. */
import { createContext, useContext } from "react";

export type PlayerStatus = "active" | "active-turn" | "folded" | "all-in";

export type Player = {
  id: string;
  name: string;
  chips: number;
  currentBet: number;
  status: PlayerStatus;
  isHost: boolean;
  isYou: boolean;
};

export type PendingAction = {
  id: string;
  playerId: string;
  kind: "raise" | "call" | "fold";
  amount: number;
};

export type GameState = {
  roomCode: string;
  pot: number;
  round: number;
  blinds: { small: number; big: number };
  callAmount: number;
  players: Player[];
  pending: PendingAction[];
  potBumpKey: number;
};

export type GameActions = {
  setPot: (n: number) => void;
  bumpPot: (delta: number) => void;
  setPlayer: (id: string, patch: Partial<Player>) => void;
  setStatus: (id: string, status: PlayerStatus) => void;
  setChips: (id: string, chips: number) => void;
  addPending: (a: Omit<PendingAction, "id">) => void;
  resolvePending: (id: string, approve: boolean) => void;
  awardPot: (winnerId: string) => void;
  endRound: () => void;
  nextTurn: () => void;
};

export const GameCtx = createContext<{ state: GameState; actions: GameActions } | null>(null);

export function useGame() {
  const ctx = useContext(GameCtx);
  if (!ctx) throw new Error("useGame must be used inside <GameProvider>");
  return ctx;
}
