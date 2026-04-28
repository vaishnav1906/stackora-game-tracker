import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getPlayers, Player } from "@/services/roomService";

export function usePlayers(roomId?: string | null) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!roomId) {
      setPlayers([]);
      setLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;

    const loadPlayers = async () => {
      try {
        setLoading(true);
        const nextPlayers = await getPlayers(roomId);
        if (isMounted) {
          setPlayers(nextPlayers);
          setError(null);
        }
      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err : new Error("Unable to load players."));
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadPlayers();

    const channel = supabase
      .channel(`players:${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "players", filter: `room_id=eq.${roomId}` },
        () => {
          void loadPlayers();
        },
      )
      .subscribe();

    return () => {
      isMounted = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  return { players, loading, error };
}
