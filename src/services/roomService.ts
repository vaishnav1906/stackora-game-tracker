import { supabase } from "@/lib/supabase";

export type Room = {
  id: string;
  code: string;
  status: string;
  base_balance: number;
  created_at?: string;
};

export type Player = {
  id: string;
  room_id: string;
  name: string;
  balance: number;
  is_host: boolean;
  is_active: boolean;
  joined_at?: string;
};

const STARTING_BALANCE = 1000;
const ROOM_SELECT = "id, code, status, base_balance, created_at";
const PLAYER_SELECT = "id, room_id, name, balance, is_host, is_active, joined_at";

function generateRoomCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function normalizeName(name: string, fallback: string) {
  return name.trim() || fallback;
}

export async function createRoom(hostName: string) {
  const roomCode = generateRoomCode();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .insert({ code: roomCode, status: "waiting", base_balance: STARTING_BALANCE })
    .select(ROOM_SELECT)
    .single<Room>();

  if (roomError) {
    console.error("[createRoom] Failed to insert room", roomError);
    throw roomError;
  }

  const { data: player, error: playerError } = await supabase
    .from("players")
    .insert({
      room_id: room.id,
      name: normalizeName(hostName, "Host"),
      balance: room.base_balance,
      is_host: true,
      is_active: true,
    })
    .select(PLAYER_SELECT)
    .single<Player>();

  if (playerError) {
    console.error("[createRoom] Failed to insert host player", playerError);
    await supabase.from("rooms").delete().eq("id", room.id);
    throw playerError;
  }

  console.info("[createRoom] Room created", room);

  return { room, player };
}

export async function joinRoom(code: string, name: string) {
  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select(ROOM_SELECT)
    .eq("code", code.trim())
    .maybeSingle<Room>();

  if (roomError) {
    console.error("[joinRoom] Failed to find room", roomError);
    throw roomError;
  }
  if (!room) throw new Error("Room not found.");

  const { data: player, error: playerError } = await supabase
    .from("players")
    .insert({
      room_id: room.id,
      name: normalizeName(name, "Player"),
      balance: room.base_balance,
      is_host: false,
      is_active: true,
    })
    .select(PLAYER_SELECT)
    .single<Player>();

  if (playerError) {
    console.error("[joinRoom] Failed to insert player", playerError);
    throw playerError;
  }

  return { room, player };
}

export async function getRoom(roomId: string) {
  const { data, error } = await supabase
    .from("rooms")
    .select(ROOM_SELECT)
    .eq("id", roomId)
    .maybeSingle<Room>();

  if (error) {
    console.error("[getRoom] Failed to fetch room", error);
    throw error;
  }

  return data;
}

export async function startRoom(roomId: string) {
  const { data, error } = await supabase
    .from("rooms")
    .update({ status: "playing" })
    .eq("id", roomId)
    .select(ROOM_SELECT)
    .single<Room>();

  if (error) {
    console.error("[startRoom] Failed to start room", error);
    throw error;
  }

  return data;
}

export async function setRoomBaseBalance(roomId: string, baseBalance: number) {
  const balance = Math.max(0, Math.round(baseBalance));

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .update({ base_balance: balance })
    .eq("id", roomId)
    .select(ROOM_SELECT)
    .single<Room>();

  if (roomError) {
    console.error("[setRoomBaseBalance] Failed to update room", roomError);
    throw roomError;
  }

  const { error: playersError } = await supabase
    .from("players")
    .update({ balance })
    .eq("room_id", roomId);

  if (playersError) {
    console.error("[setRoomBaseBalance] Failed to update player balances", playersError);
    throw playersError;
  }

  return room;
}

export async function updatePlayerBalance(playerId: string, balance: number) {
  const nextBalance = Math.max(0, Math.round(balance));

  const { data, error } = await supabase
    .from("players")
    .update({ balance: nextBalance })
    .eq("id", playerId)
    .select(PLAYER_SELECT)
    .single<Player>();

  if (error) {
    console.error("[updatePlayerBalance] Failed to update player", error);
    throw error;
  }

  return data;
}

export async function updatePlayerActive(playerId: string, isActive: boolean) {
  const { data, error } = await supabase
    .from("players")
    .update({ is_active: isActive })
    .eq("id", playerId)
    .select(PLAYER_SELECT)
    .single<Player>();

  if (error) {
    console.error("[updatePlayerActive] Failed to update player", error);
    throw error;
  }

  return data;
}

export async function getPlayers(roomId: string) {
  const { data, error } = await supabase
    .from("players")
    .select(PLAYER_SELECT)
    .eq("room_id", roomId)
    .order("is_host", { ascending: false })
    .order("joined_at", { ascending: true })
    .returns<Player[]>();

  if (error) {
    console.error("[getPlayers] Failed to fetch players", error);
    throw error;
  }

  return data ?? [];
}

export async function testSupabaseConnection() {
  const testCode = generateRoomCode();

  const { data: insertedRoom, error: insertError } = await supabase
    .from("rooms")
    .insert({ code: testCode, status: "test" })
    .select(ROOM_SELECT)
    .single<Room>();

  if (insertError) {
    console.error("[testSupabaseConnection] Dummy room insert failed", insertError);
    throw insertError;
  }

  const { data: rooms, error: fetchError } = await supabase
    .from("rooms")
    .select(ROOM_SELECT)
    .order("created_at", { ascending: false })
    .returns<Room[]>();

  if (fetchError) {
    console.error("[testSupabaseConnection] Room fetch failed", fetchError);
    throw fetchError;
  }

  console.info("[testSupabaseConnection] Inserted dummy room", insertedRoom);
  console.info("[testSupabaseConnection] All rooms", rooms);

  return { insertedRoom, rooms: rooms ?? [] };
}
