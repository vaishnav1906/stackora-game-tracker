import { useCallback, useState } from "react";
import {
  createRoom as createRoomRequest,
  joinRoom as joinRoomRequest,
  Player,
  Room,
} from "@/services/roomService";

const CURRENT_ROOM_KEY = "stackora.currentRoom";
const CURRENT_PLAYER_KEY = "stackora.currentPlayer";

function readStoredRoom() {
  try {
    const stored = window.localStorage.getItem(CURRENT_ROOM_KEY);
    return stored ? (JSON.parse(stored) as Room) : null;
  } catch {
    return null;
  }
}

function persistRoom(room: Room) {
  window.localStorage.setItem(CURRENT_ROOM_KEY, JSON.stringify(room));
}

function readStoredPlayer() {
  try {
    const stored = window.localStorage.getItem(CURRENT_PLAYER_KEY);
    return stored ? (JSON.parse(stored) as Player) : null;
  } catch {
    return null;
  }
}

function persistPlayer(player: Player) {
  window.localStorage.setItem(CURRENT_PLAYER_KEY, JSON.stringify(player));
}

export function useRoom() {
  const [currentRoom, setCurrentRoom] = useState<Room | null>(() => readStoredRoom());
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(() => readStoredPlayer());
  const [loading, setLoading] = useState(false);

  const saveSession = useCallback((room: Room, player: Player) => {
    setCurrentRoom(room);
    setCurrentPlayer(player);
    persistRoom(room);
    persistPlayer(player);
  }, []);

  const createRoom = useCallback(
    async (hostName: string) => {
      setLoading(true);
      try {
        const { room, player } = await createRoomRequest(hostName);
        saveSession(room, player);
        return { room, player };
      } finally {
        setLoading(false);
      }
    },
    [saveSession],
  );

  const joinRoom = useCallback(
    async (code: string, name: string) => {
      setLoading(true);
      try {
        const { room, player } = await joinRoomRequest(code, name);
        saveSession(room, player);
        return { room, player };
      } finally {
        setLoading(false);
      }
    },
    [saveSession],
  );

  return { currentRoom, currentPlayer, loading, createRoom, joinRoom };
}
