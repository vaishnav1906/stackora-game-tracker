import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getRoom, Room } from "@/services/roomService";

export function useRoomDetails(roomId?: string | null, initialRoom?: Room | null) {
  const [room, setRoom] = useState<Room | null>(initialRoom ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!roomId) {
      setRoom(null);
      setLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;

    const loadRoom = async () => {
      try {
        setLoading(true);
        const nextRoom = await getRoom(roomId);
        if (isMounted) {
          setRoom(nextRoom);
          setError(null);
        }
      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err : new Error("Unable to load room."));
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadRoom();

    const channel = supabase
      .channel(`rooms:${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        () => {
          void loadRoom();
        },
      )
      .subscribe();

    return () => {
      isMounted = false;
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  return { room, loading, error };
}
