import { Player as GamePlayer } from "@/state/game";
import { Player as SupabasePlayer } from "@/services/roomService";

export function toGamePlayer(player: SupabasePlayer): GamePlayer {
  return {
    id: player.id,
    name: player.name,
    chips: player.balance,
    currentBet: 0,
    status: player.is_active ? "active" : "folded",
    isHost: player.is_host,
    isYou: false,
  };
}
