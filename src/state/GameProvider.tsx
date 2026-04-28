import { ReactNode, useCallback, useMemo, useState } from "react";
import { GameCtx, GameState, Player, PlayerStatus } from "./game";

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>({
    roomCode: "",
    pot: 0,
    round: 1,
    blinds: { small: 0, big: 0 },
    callAmount: 0,
    players: [],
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
    () => ({ setPot, bumpPot, setPlayer, setStatus, setChips, awardPot, endRound, nextTurn }),
    [setPot, bumpPot, setPlayer, setStatus, setChips, awardPot, endRound, nextTurn],
  );

  return <GameCtx.Provider value={{ state, actions }}>{children}</GameCtx.Provider>;
}
