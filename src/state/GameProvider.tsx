import { ReactNode, useCallback, useMemo, useState } from "react";
import { GameCtx, GameState, PendingAction, Player, PlayerStatus } from "./game";

const initialPlayers: Player[] = [
  { id: "p1", name: "Rahul", chips: 2400, currentBet: 40, status: "active", isHost: true, isYou: false },
  { id: "p2", name: "You", chips: 1800, currentBet: 40, status: "active-turn", isHost: false, isYou: true },
  { id: "p3", name: "Maya", chips: 0, currentBet: 0, status: "folded", isHost: false, isYou: false },
  { id: "p4", name: "Arjun", chips: 3120, currentBet: 80, status: "active", isHost: false, isYou: false },
  { id: "p5", name: "Priya", chips: 950, currentBet: 950, status: "all-in", isHost: false, isYou: false },
];

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>({
    roomCode: "STK-7Q42",
    pot: 1240,
    round: 3,
    blinds: { small: 10, big: 20 },
    callAmount: 80,
    players: initialPlayers,
    pending: [],
    potBumpKey: 0,
  });

  const setPot = useCallback((n: number) => {
    setState((s) => ({ ...s, pot: n, potBumpKey: s.potBumpKey + 1 }));
  }, []);

  const bumpPot = useCallback((delta: number) => {
    setState((s) => ({ ...s, pot: Math.max(0, s.pot + delta), potBumpKey: s.potBumpKey + 1 }));
  }, []);

  const setPlayer = useCallback((id: string, patch: Partial<Player>) => {
    setState((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }, []);

  const setStatus = useCallback((id: string, status: PlayerStatus) => {
    setState((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, status } : p)) }));
  }, []);

  const setChips = useCallback((id: string, chips: number) => {
    setState((s) => ({
      ...s,
      players: s.players.map((p) => (p.id === id ? { ...p, chips: Math.max(0, chips) } : p)),
    }));
  }, []);

  const addPending = useCallback((a: Omit<PendingAction, "id">) => {
    setState((s) => ({
      ...s,
      pending: [...s.pending, { ...a, id: `a${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }],
    }));
  }, []);

  const nextTurn = useCallback(() => {
    setState((s) => {
      const order = s.players.filter((p) => p.status !== "folded" && p.status !== "all-in");
      const turnIdx = order.findIndex((p) => p.status === "active-turn");
      const next = order[(turnIdx + 1) % order.length];
      return {
        ...s,
        players: s.players.map((p) =>
          p.status === "active-turn"
            ? { ...p, status: "active" }
            : p.id === next?.id
            ? { ...p, status: "active-turn" }
            : p,
        ),
      };
    });
  }, []);

  const resolvePending = useCallback(
    (id: string, approve: boolean) => {
      setState((s) => {
        const action = s.pending.find((a) => a.id === id);
        if (!action) return s;
        let players = s.players;
        let pot = s.pot;
        let potBumpKey = s.potBumpKey;
        if (approve) {
          players = players.map((p) => {
            if (p.id !== action.playerId) return p;
            if (action.kind === "fold") return { ...p, status: "folded", currentBet: 0 };
            const cost = Math.min(action.amount, p.chips);
            return { ...p, chips: p.chips - cost, currentBet: p.currentBet + cost };
          });
          if (action.kind !== "fold") {
            pot = pot + action.amount;
            potBumpKey = potBumpKey + 1;
          }
        }
        return { ...s, players, pot, potBumpKey, pending: s.pending.filter((a) => a.id !== id) };
      });
    },
    [],
  );

  const awardPot = useCallback((winnerId: string) => {
    setState((s) => ({
      ...s,
      players: s.players.map((p) => (p.id === winnerId ? { ...p, chips: p.chips + s.pot } : p)),
      pot: 0,
      potBumpKey: s.potBumpKey + 1,
    }));
  }, []);

  const endRound = useCallback(() => {
    setState((s) => ({
      ...s,
      round: s.round + 1,
      pot: 0,
      potBumpKey: s.potBumpKey + 1,
      players: s.players.map((p) => ({
        ...p,
        currentBet: 0,
        status: p.status === "folded" ? "active" : p.status,
      })),
    }));
  }, []);

  const actions = useMemo(
    () => ({ setPot, bumpPot, setPlayer, setStatus, setChips, addPending, resolvePending, awardPot, endRound, nextTurn }),
    [setPot, bumpPot, setPlayer, setStatus, setChips, addPending, resolvePending, awardPot, endRound, nextTurn],
  );

  return <GameCtx.Provider value={{ state, actions }}>{children}</GameCtx.Provider>;
}
