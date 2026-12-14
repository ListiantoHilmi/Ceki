import { BotDifficulty, BotLevel } from '../engine';
import {
  LocalRoomClientAction,
  LocalRoomSnapshot,
  PublicRoomSummary,
} from '../server/localRoomManager';

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data && typeof data.error === 'string' && data.error) ||
        `Permintaan gagal (${res.status})`
    );
  }
  return data as T;
}

export async function listLocalRooms(): Promise<PublicRoomSummary[]> {
  const res = await apiJson<{ rooms: PublicRoomSummary[] }>('/api/rooms');
  return res.rooms;
}

export async function createLocalRoom(params: {
  hostName: string;
  playerCount: 3 | 4;
  customRoomId?: string;
}): Promise<{ roomId: string; clientId: string; snapshot: LocalRoomSnapshot }> {
  return apiJson('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function joinLocalRoom(params: {
  roomId: string;
  playerName: string;
}): Promise<{
  roomId: string;
  clientId: string;
  seatIndex: number;
  snapshot: LocalRoomSnapshot;
}> {
  return apiJson(`/api/rooms/${encodeURIComponent(params.roomId)}/join`, {
    method: 'POST',
    body: JSON.stringify({ playerName: params.playerName }),
  });
}

export async function updateLocalRoomConfig(params: {
  roomId: string;
  clientId: string;
  playerCount?: 3 | 4;
  seatBotDifficulty?: { seatIndex: number; difficulty: BotDifficulty };
  seatBotLevel?: { seatIndex: number; level: BotLevel };
  botDelayMs?: number;
}): Promise<{ snapshot: LocalRoomSnapshot }> {
  return apiJson(`/api/rooms/${encodeURIComponent(params.roomId)}/config`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function startLocalRoomGame(params: {
  roomId: string;
  clientId: string;
}): Promise<{ snapshot: LocalRoomSnapshot }> {
  return apiJson(`/api/rooms/${encodeURIComponent(params.roomId)}/start`, {
    method: 'POST',
    body: JSON.stringify({ clientId: params.clientId }),
  });
}

export async function leaveLocalRoom(params: {
  roomId: string;
  clientId: string;
}): Promise<void> {
  await apiJson(`/api/rooms/${encodeURIComponent(params.roomId)}/leave`, {
    method: 'POST',
    body: JSON.stringify({ clientId: params.clientId }),
  });
}

export async function sendLocalRoomAction(params: {
  roomId: string;
  clientId: string;
  action: LocalRoomClientAction;
}): Promise<{ snapshot: LocalRoomSnapshot }> {
  return apiJson(`/api/rooms/${encodeURIComponent(params.roomId)}/action`, {
    method: 'POST',
    body: JSON.stringify({
      clientId: params.clientId,
      action: params.action,
    }),
  });
}

export function subscribeLocalRoomEvents(
  roomId: string,
  clientId: string,
  onSnapshot: (snapshot: LocalRoomSnapshot) => void,
  onError?: () => void
): () => void {
  const url = `/api/rooms/${encodeURIComponent(roomId)}/events?clientId=${encodeURIComponent(clientId)}`;
  const es = new EventSource(url);

  es.onmessage = (evt) => {
    try {
      const snapshot = JSON.parse(evt.data) as LocalRoomSnapshot;
      onSnapshot(snapshot);
    } catch {
      // ignore malformed ping
    }
  };

  es.onerror = () => {
    onError?.();
  };

  return () => {
    es.close();
  };
}
