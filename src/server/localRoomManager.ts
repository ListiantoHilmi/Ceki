import {
  advanceToNextRound,
  applyDiscardAction,
  applyDrawAction,
  applyLayMeldFromHand,
  BotDifficulty,
  BotLevel,
  Card,
  createCard,
  createMatch,
  DiscardAction,
  DrawAction,
  formatCardShort,
  GameState,
  PlayerConfig,
} from '../engine';
import { CekiBotAI, createBotByDifficulty } from '../ai';

export type LocalRoomStatus = 'WAITING' | 'PLAYING';

export interface LocalRoomSeat {
  seatIndex: number;
  id: string; // clientId for human, or bot_1..bot_3 for bot
  name: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  botLevel: BotLevel;
  isHost: boolean;
  connected: boolean;
}

export interface RoomBotBubble {
  text: string;
  tone: 'info' | 'ceki' | 'bom' | 'win';
  timestamp: number;
}

export interface LocalRoomSnapshot {
  roomId: string;
  status: LocalRoomStatus;
  playerCount: 3 | 4;
  hostId: string;
  seats: LocalRoomSeat[];
  gameState: GameState | null;
  botBubbles: Record<string, RoomBotBubble>;
  botDelayMs: number;
  createdAt: number;
}

export interface PublicRoomSummary {
  roomId: string;
  hostName: string;
  humanCount: number;
  playerCount: 3 | 4;
  status: LocalRoomStatus;
}

export type LocalRoomClientAction =
  | { type: 'DRAW_KOCOKAN' }
  | { type: 'TAKE_KOLAM'; targetIndex: number; meldCardIds?: string[] }
  | { type: 'LAY_MELD'; cardIds: string[] }
  | { type: 'DISCARD_NORMAL'; cardId: string; declareCeki: boolean; cancelCeki?: boolean }
  | { type: 'CLOSE_ROUND'; closingCardId: string }
  | { type: 'NEXT_ROUND' }
  | { type: 'RESTART_MATCH' }
  | { type: 'RETURN_TO_ROOM_LOBBY' };

interface InternalRoom {
  roomId: string;
  status: LocalRoomStatus;
  playerCount: 3 | 4;
  hostId: string;
  seats: LocalRoomSeat[]; // Always length 4 internally; active seats are 0..playerCount-1
  gameState: GameState | null;
  bots: Record<string, CekiBotAI>;
  botBubbles: Record<string, RoomBotBubble>;
  botDelayMs: number;
  botTimer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
  listeners: Map<string, (snapshot: LocalRoomSnapshot) => void>;
}

const DEFAULT_BOT_DIFFS: BotDifficulty[] = [
  'HARD_HTN',
  'EASY_FSM',
  'MEDIUM_BT',
  'HARD_HTN',
];

const DEFAULT_BOT_NAMES = [
  'Bot 1',
  'Bot Kanan',
  'Bot Atas',
  'Bot Kiri',
];

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `CEKI-${num}`;
    if (!existing.has(code)) return code;
  }
  return `CEKI-${Date.now().toString().slice(-4)}`;
}

export function normalizeRoomId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (/^\d{4}$/.test(cleaned)) {
    return `CEKI-${cleaned}`;
  }
  return cleaned;
}

function makeMaskedCard(index: number): Card {
  return {
    ...createCard('SPADE', '2', false),
    id: `HIDDEN_${index}`,
  };
}

/**
 * Pure TypeScript Local Room Manager for LAN / multi-tab multiplayer ("mabar").
 * Holds canonical Rule Engine state, validates turn ownership, runs Bot AI turns
 * for unfilled seats, and broadcasts sanitized per-player snapshots.
 */
export class LocalRoomManager {
  private rooms = new Map<string, InternalRoom>();

  listRooms(): PublicRoomSummary[] {
    const out: PublicRoomSummary[] = [];
    for (const r of this.rooms.values()) {
      const activeSeats = r.seats.slice(0, r.playerCount);
      const host = activeSeats.find((s) => s.id === r.hostId);
      out.push({
        roomId: r.roomId,
        hostName: host?.name ?? 'Host',
        humanCount: activeSeats.filter((s) => !s.isBot).length,
        playerCount: r.playerCount,
        status: r.status,
      });
    }
    return out;
  }

  createRoom(params: {
    hostName: string;
    playerCount?: 3 | 4;
    customRoomId?: string;
    botDelayMs?: number;
  }): { roomId: string; clientId: string; snapshot: LocalRoomSnapshot } {
    const cleanName = params.hostName.trim() || 'Host';
    const playerCount: 3 | 4 = params.playerCount === 3 ? 3 : 4;
    const clientId = randomId('plr');

    let roomId: string;
    if (params.customRoomId && params.customRoomId.trim()) {
      roomId = normalizeRoomId(params.customRoomId);
      if (this.rooms.has(roomId)) {
        throw new Error(`Room ID "${roomId}" sudah dipakai. Silakan gunakan ID lain.`);
      }
    } else {
      roomId = generateRoomCode(new Set(this.rooms.keys()));
    }

    const seats: LocalRoomSeat[] = [0, 1, 2, 3].map((idx) =>
      idx === 0
        ? {
            seatIndex: 0,
            id: clientId,
            name: cleanName,
            isBot: false,
            botDifficulty: DEFAULT_BOT_DIFFS[0],
            botLevel: 'MEDIUM' as BotLevel,
            isHost: true,
            connected: true,
          }
        : {
            seatIndex: idx,
            id: `bot_${roomId}_${idx}`,
            name: DEFAULT_BOT_NAMES[idx],
            isBot: true,
            botDifficulty: DEFAULT_BOT_DIFFS[idx],
            botLevel: 'MEDIUM' as BotLevel,
            isHost: false,
            connected: true,
          }
    );

    const room: InternalRoom = {
      roomId,
      status: 'WAITING',
      playerCount,
      hostId: clientId,
      seats,
      gameState: null,
      bots: {},
      botBubbles: {},
      botDelayMs: params.botDelayMs ?? 900,
      botTimer: null,
      createdAt: Date.now(),
      listeners: new Map(),
    };

    this.rooms.set(roomId, room);
    return {
      roomId,
      clientId,
      snapshot: this.getSanitizedSnapshot(roomId, clientId),
    };
  }

  joinRoom(params: {
    roomId: string;
    playerName: string;
  }): { roomId: string; clientId: string; seatIndex: number; snapshot: LocalRoomSnapshot } {
    const normalized = normalizeRoomId(params.roomId);
    const room = this.rooms.get(normalized);
    if (!room) {
      throw new Error(`Room "${normalized}" tidak ditemukan. Periksa kembali Room ID.`);
    }
    if (room.status !== 'WAITING') {
      throw new Error(`Room "${normalized}" sudah memulai permainan.`);
    }

    const activeSeats = room.seats.slice(0, room.playerCount);
    const openSeat = activeSeats.find((s) => s.isBot);
    if (!openSeat) {
      throw new Error(`Room "${normalized}" sudah penuh (${room.playerCount}/${room.playerCount} pemain).`);
    }

    const clientId = randomId('plr');
    const cleanName = params.playerName.trim() || `Pemain ${openSeat.seatIndex + 1}`;
    openSeat.id = clientId;
    openSeat.name = cleanName;
    openSeat.isBot = false;
    openSeat.isHost = false;
    openSeat.connected = true;

    this.broadcast(room);
    return {
      roomId: room.roomId,
      clientId,
      seatIndex: openSeat.seatIndex,
      snapshot: this.getSanitizedSnapshot(room.roomId, clientId),
    };
  }

  updateRoomConfig(params: {
    roomId: string;
    clientId: string;
    playerCount?: 3 | 4;
    seatBotDifficulty?: { seatIndex: number; difficulty: BotDifficulty };
    seatBotLevel?: { seatIndex: number; level: BotLevel };
    botDelayMs?: number;
  }): LocalRoomSnapshot {
    const room = this.requireRoom(params.roomId);
    if (room.hostId !== params.clientId) {
      throw new Error('Hanya Host yang dapat mengubah pengaturan room.');
    }

    if (params.botDelayMs !== undefined) {
      room.botDelayMs = Math.max(50, Math.min(2500, params.botDelayMs));
    }

    if (room.status === 'WAITING') {
      if (params.playerCount === 3 || params.playerCount === 4) {
        if (params.playerCount === 3 && !room.seats[3].isBot) {
          throw new Error('Tidak bisa ubah ke 3 pemain karena Kursi 4 sudah diisi pemain.');
        }
        room.playerCount = params.playerCount;
      }

      if (params.seatBotDifficulty) {
        const { seatIndex, difficulty } = params.seatBotDifficulty;
        const target = room.seats[seatIndex];
        if (target && target.isBot) {
          target.botDifficulty = difficulty;
        }
      }

      if (params.seatBotLevel) {
        const { seatIndex, level } = params.seatBotLevel;
        const target = room.seats[seatIndex];
        if (target && target.isBot) {
          target.botLevel = level;
        }
      }
    }

    this.broadcast(room);
    return this.getSanitizedSnapshot(room.roomId, params.clientId);
  }

  leaveRoom(roomId: string, clientId: string): void {
    const normalized = normalizeRoomId(roomId);
    const room = this.rooms.get(normalized);
    if (!room) return;

    room.listeners.delete(clientId);
    const seat = room.seats.find((s) => s.id === clientId);
    if (!seat) return;

    // Revert the seat back to a Bot AI so ongoing or waiting rooms don't break
    seat.id = `bot_${room.roomId}_${seat.seatIndex}`;
    seat.name = DEFAULT_BOT_NAMES[seat.seatIndex];
    seat.isBot = true;
    seat.isHost = false;

    const remainingHumans = room.seats
      .slice(0, room.playerCount)
      .filter((s) => !s.isBot);

    if (remainingHumans.length === 0) {
      this.clearBotTimer(room);
      this.rooms.delete(room.roomId);
      return;
    }

    // Transfer host if host left
    if (room.hostId === clientId) {
      room.hostId = remainingHumans[0].id;
      remainingHumans[0].isHost = true;
    }

    // If game is in progress, convert that player to a bot in gameState too
    if (room.gameState) {
      const p = room.gameState.players[seat.seatIndex];
      if (p) {
        p.isBot = true;
        p.botDifficulty = seat.botDifficulty;
        p.botLevel = seat.botLevel;
        p.name = `${p.name} (Bot)`;
        room.bots[p.id] = createBotByDifficulty(seat.botDifficulty, seat.botLevel);
      }
      this.scheduleBotIfNeeded(room);
    }

    this.broadcast(room);
  }

  startGame(roomId: string, clientId: string, seed?: number): LocalRoomSnapshot {
    const room = this.requireRoom(roomId);
    if (room.hostId !== clientId) {
      throw new Error('Hanya Host yang dapat memulai permainan.');
    }

    const activeSeats = room.seats.slice(0, room.playerCount);
    const playerConfigs: PlayerConfig[] = activeSeats.map((s) => ({
      id: s.id,
      name: s.name,
      isBot: s.isBot,
      botDifficulty: s.isBot ? s.botDifficulty : undefined,
      botLevel: s.isBot ? s.botLevel : undefined,
    }));

    room.bots = {};
    for (const cfg of playerConfigs) {
      if (cfg.isBot) {
        room.bots[cfg.id] = createBotByDifficulty(
          cfg.botDifficulty ?? 'MEDIUM_BT',
          cfg.botLevel ?? 'MEDIUM'
        );
      }
    }

    room.gameState = createMatch(playerConfigs, seed);
    room.status = 'PLAYING';
    room.botBubbles = {};
    this.broadcast(room);
    this.scheduleBotIfNeeded(room);

    return this.getSanitizedSnapshot(room.roomId, clientId);
  }

  performAction(
    roomId: string,
    clientId: string,
    action: LocalRoomClientAction
  ): LocalRoomSnapshot {
    const room = this.requireRoom(roomId);

    if (action.type === 'RETURN_TO_ROOM_LOBBY') {
      if (room.hostId !== clientId) {
        throw new Error('Hanya Host yang dapat kembali ke ruang tunggu.');
      }
      this.clearBotTimer(room);
      room.status = 'WAITING';
      room.gameState = null;
      room.botBubbles = {};
      this.broadcast(room);
      return this.getSanitizedSnapshot(room.roomId, clientId);
    }

    if (action.type === 'RESTART_MATCH') {
      return this.startGame(room.roomId, clientId);
    }

    if (!room.gameState) {
      throw new Error('Permainan belum dimulai.');
    }

    if (action.type === 'NEXT_ROUND') {
      if (room.gameState.phase !== 'ROUND_END') {
        throw new Error('Ronde belum selesai.');
      }
      room.gameState = advanceToNextRound(room.gameState);
      room.botBubbles = {};
      this.broadcast(room);
      this.scheduleBotIfNeeded(room);
      return this.getSanitizedSnapshot(room.roomId, clientId);
    }

    const activePlayer = room.gameState.players[room.gameState.currentTurnIndex];
    if (!activePlayer || activePlayer.id !== clientId) {
      throw new Error('Bukan giliran Anda.');
    }

    switch (action.type) {
      case 'DRAW_KOCOKAN': {
        const draw: DrawAction = { type: 'DRAW_KOCOKAN' };
        room.gameState = applyDrawAction(room.gameState, draw);
        break;
      }
      case 'TAKE_KOLAM': {
        const draw: DrawAction = {
          type: 'TAKE_KOLAM',
          targetIndex: action.targetIndex,
          meldCardIds: action.meldCardIds,
        };
        room.gameState = applyDrawAction(room.gameState, draw);
        break;
      }
      case 'LAY_MELD': {
        room.gameState = applyLayMeldFromHand(room.gameState, action.cardIds);
        break;
      }
      case 'DISCARD_NORMAL': {
        const disc: DiscardAction = {
          type: 'DISCARD_NORMAL',
          cardId: action.cardId,
          declareCeki: action.declareCeki,
          cancelCeki: action.cancelCeki,
        };
        room.gameState = applyDiscardAction(room.gameState, disc);
        break;
      }
      case 'CLOSE_ROUND': {
        const disc: DiscardAction = {
          type: 'CLOSE_ROUND',
          closingCardId: action.closingCardId,
        };
        room.gameState = applyDiscardAction(room.gameState, disc);
        break;
      }
    }

    this.broadcast(room);
    this.scheduleBotIfNeeded(room);
    return this.getSanitizedSnapshot(room.roomId, clientId);
  }

  subscribe(
    roomId: string,
    clientId: string,
    listener: (snapshot: LocalRoomSnapshot) => void
  ): () => void {
    const room = this.requireRoom(roomId);
    room.listeners.set(clientId, listener);
    // Immediately emit current snapshot
    listener(this.getSanitizedSnapshot(room.roomId, clientId));

    return () => {
      room.listeners.delete(clientId);
    };
  }

  /**
   * Returns a fair per-viewer snapshot:
   * During active play, hides other players' hands, kocokan cards, and unrevealed BOM indicator.
   */
  getSanitizedSnapshot(roomId: string, viewerClientId: string): LocalRoomSnapshot {
    const room = this.requireRoom(roomId);
    const activeSeats = room.seats.slice(0, room.playerCount).map((s) => ({ ...s }));

    let sanitizedState: GameState | null = null;
    if (room.gameState) {
      const gs = room.gameState;
      const isRevealedEnd = gs.phase === 'ROUND_END' || gs.phase === 'MATCH_END';

      sanitizedState = {
        ...gs,
        kocokan: isRevealedEnd
          ? gs.kocokan
          : gs.kocokan.map((_, i) => makeMaskedCard(i)),
        bomIndicatorCard:
          gs.isBomRevealed || isRevealedEnd
            ? gs.bomIndicatorCard
            : makeMaskedCard(999),
        players: gs.players.map((p) => {
          if (isRevealedEnd || p.id === viewerClientId) {
            return { ...p };
          }
          return {
            ...p,
            hand: p.hand.map((_, idx) => makeMaskedCard(idx)),
          };
        }),
      };
    }

    return {
      roomId: room.roomId,
      status: room.status,
      playerCount: room.playerCount,
      hostId: room.hostId,
      seats: activeSeats,
      gameState: sanitizedState,
      botBubbles: { ...room.botBubbles },
      botDelayMs: room.botDelayMs,
      createdAt: room.createdAt,
    };
  }

  /** Exposed for deterministic unit testing of bot turns inside a room. */
  stepBotNow(roomId: string): void {
    const room = this.rooms.get(normalizeRoomId(roomId));
    if (!room || !room.gameState) return;
    const gs = room.gameState;
    if (gs.phase !== 'TURN_DRAW' && gs.phase !== 'TURN_DISCARD') return;

    const active = gs.players[gs.currentTurnIndex];
    if (!active || !active.isBot) return;
    const bot = room.bots[active.id];
    if (!bot) return;

    if (gs.phase === 'TURN_DRAW') {
      const drawAction = bot.decideDraw(gs, active);
      room.gameState = applyDrawAction(gs, drawAction);
      room.botBubbles[active.id] = {
        text:
          drawAction.type === 'TAKE_KOLAM'
            ? `Mengambil ${gs.kolam.length - drawAction.targetIndex} kartu dari Kolam!`
            : 'Menarik dari Kocokan...',
        tone: 'info',
        timestamp: Date.now(),
      };
    } else {
      const discardAction = bot.decideDiscard(gs, active);
      room.gameState = applyDiscardAction(gs, discardAction);

      if (discardAction.type === 'CLOSE_ROUND') {
        room.botBubbles[active.id] = {
          text: 'TUTUP PERMAINAN!',
          tone: 'win',
          timestamp: Date.now(),
        };
      } else if (discardAction.cancelCeki) {
        room.botBubbles[active.id] = {
          text: 'Membatalkan CEKI!',
          tone: 'bom',
          timestamp: Date.now(),
        };
      } else if (discardAction.declareCeki) {
        room.botBubbles[active.id] = {
          text: 'CEKI!',
          tone: 'ceki',
          timestamp: Date.now(),
        };
      } else {
        const card = active.hand.find((c) => c.id === discardAction.cardId);
        room.botBubbles[active.id] = {
          text: `Buang ${card ? formatCardShort(card) : ''}`,
          tone: card?.isBom ? 'bom' : 'info',
          timestamp: Date.now(),
        };
      }
    }

    this.broadcast(room);
    this.scheduleBotIfNeeded(room);
  }

  private scheduleBotIfNeeded(room: InternalRoom): void {
    this.clearBotTimer(room);
    if (!room.gameState) return;
    const gs = room.gameState;
    if (gs.phase !== 'TURN_DRAW' && gs.phase !== 'TURN_DISCARD') return;

    const active = gs.players[gs.currentTurnIndex];
    if (!active || !active.isBot) return;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      this.stepBotNow(room.roomId);
    }, room.botDelayMs);
  }

  private clearBotTimer(room: InternalRoom): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  private broadcast(room: InternalRoom): void {
    for (const [clientId, listener] of room.listeners.entries()) {
      try {
        listener(this.getSanitizedSnapshot(room.roomId, clientId));
      } catch {
        room.listeners.delete(clientId);
      }
    }
  }

  private requireRoom(roomId: string): InternalRoom {
    const normalized = normalizeRoomId(roomId);
    const room = this.rooms.get(normalized);
    if (!room) {
      throw new Error(`Room "${normalized}" tidak ditemukan.`);
    }
    return room;
  }

  /** Clean up all active timers (useful in tests / shutdown). */
  disposeAll(): void {
    for (const r of this.rooms.values()) {
      this.clearBotTimer(r);
    }
    this.rooms.clear();
  }
}
