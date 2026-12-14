import { create } from 'zustand';
import {
  advanceToNextRound,
  applyDiscardAction,
  applyDrawAction,
  applyLayMeldFromHand,
  BotDifficulty,
  BotLevel,
  createMatch,
  formatCardShort,
  GameState,
  PlayerConfig,
} from '../engine';
import { CekiBotAI, createBotByDifficulty } from '../ai';
import {
  LocalRoomClientAction,
  LocalRoomSnapshot,
} from '../server/localRoomManager';
import {
  createLocalRoom,
  joinLocalRoom,
  leaveLocalRoom,
  sendLocalRoomAction,
  startLocalRoomGame,
  subscribeLocalRoomEvents,
  updateLocalRoomConfig,
} from '../utils/localRoomApi';
import { soundFX } from '../utils/sound';

export type AppScreen = 'HOME' | 'LOBBY' | 'LOCAL_ROOM' | 'TABLE' | 'SIMULATION';
export type BotSpeedMode = 'NORMAL' | 'FAST' | 'TURBO';
export type HandSortMode = 'SUIT' | 'RANK' | 'AUTO_MELD';

export interface BotBubble {
  text: string;
  tone: 'info' | 'ceki' | 'bom' | 'win';
  timestamp: number;
}

interface GameStoreState {
  screen: AppScreen;
  playerCount: 3 | 4;
  seatConfigs: PlayerConfig[];
  gameState: GameState | null;
  botInstances: Record<string, CekiBotAI>;
  botSpeed: BotSpeedMode;
  botBubbles: Record<string, BotBubble>;
  selectedCardIds: string[];
  handSortMode: HandSortMode;
  soundEnabled: boolean;
  isPaused: boolean;
  showRulesModal: boolean;

  // Local Room (Mabar) state
  isLocalRoomMode: boolean;
  localRoom: LocalRoomSnapshot | null;
  localClientId: string | null;
  localRoomError: string | null;
  unsubscribeRoomEvents: (() => void) | null;

  setScreen: (screen: AppScreen) => void;
  setPlayerCount: (count: 3 | 4) => void;
  updateSeatConfig: (index: number, patch: Partial<PlayerConfig>) => void;
  setBotSpeed: (speed: BotSpeedMode) => void;
  toggleSelectCard: (cardId: string) => void;
  clearSelectedCards: () => void;
  setHandSortMode: (mode: HandSortMode) => void;
  toggleSound: () => void;
  togglePause: () => void;
  setShowRulesModal: (open: boolean) => void;

  // Solo actions
  startMatch: () => void;
  startWatchAIVsAI: () => void;
  returnToLobby: () => void;
  nextRound: () => void;

  // Local Room actions
  clearLocalRoomError: () => void;
  createAndEnterLocalRoom: (params: {
    hostName: string;
    playerCount: 3 | 4;
    customRoomId?: string;
  }) => Promise<void>;
  joinExistingLocalRoom: (params: {
    roomId: string;
    playerName: string;
  }) => Promise<void>;
  updateLocalRoomSettings: (params: {
    playerCount?: 3 | 4;
    seatBotDifficulty?: { seatIndex: number; difficulty: BotDifficulty };
    seatBotLevel?: { seatIndex: number; level: BotLevel };
    botDelayMs?: number;
  }) => Promise<void>;
  startLocalRoomMatch: () => Promise<void>;
  exitLocalRoom: (targetScreen?: AppScreen) => Promise<void>;

  // Gameplay actions (works transparently for BOTH Solo & Local Room!)
  humanDrawKocokan: () => void;
  humanTakeKolam: (targetIndex: number, meldCardIds?: string[]) => void;
  humanLayMeldFromHand: (cardIds: string[]) => void;
  humanDiscard: (cardId: string, declareCeki: boolean, cancelCeki?: boolean) => void;
  humanCloseRound: (closingCardId: string) => void;

  executeBotStep: () => void;
}

const DEFAULT_SEATS: PlayerConfig[] = [
  { id: 'p0', name: 'Anda', isBot: false },
  { id: 'p1', name: 'Bot Kanan', isBot: true, botDifficulty: 'EASY_FSM', botLevel: 'MEDIUM' },
  { id: 'p2', name: 'Bot Atas', isBot: true, botDifficulty: 'MEDIUM_BT', botLevel: 'MEDIUM' },
  { id: 'p3', name: 'Bot Kiri', isBot: true, botDifficulty: 'HARD_HTN', botLevel: 'HIGH' },
];

function buildBotInstances(configs: PlayerConfig[]): Record<string, CekiBotAI> {
  const map: Record<string, CekiBotAI> = {};
  for (const cfg of configs) {
    if (cfg.isBot) {
      map[cfg.id] = createBotByDifficulty(
        cfg.botDifficulty ?? 'MEDIUM_BT',
        cfg.botLevel ?? 'MEDIUM'
      );
    }
  }
  return map;
}

export const BOT_SPEED_DELAY_MS: Record<BotSpeedMode, number> = {
  NORMAL: 950,
  FAST: 320,
  TURBO: 65,
};

export const useGameStore = create<GameStoreState>((set, get) => {
  const dispatchLocalAction = (action: LocalRoomClientAction) => {
    const { localRoom, localClientId } = get();
    if (!localRoom || !localClientId) return;
    sendLocalRoomAction({
      roomId: localRoom.roomId,
      clientId: localClientId,
      action,
    })
      .then(({ snapshot }) => {
        set({
          localRoom: snapshot,
          gameState: snapshot.gameState,
          botBubbles: snapshot.botBubbles,
          selectedCardIds: [],
          localRoomError: null,
        });
      })
      .catch((err) => {
        set({
          localRoomError:
            err instanceof Error ? err.message : 'Gagal mengirim aksi ke room.',
        });
      });
  };

  const attachRoomSubscription = (roomId: string, clientId: string) => {
    const prevUnsub = get().unsubscribeRoomEvents;
    prevUnsub?.();

    const unsub = subscribeLocalRoomEvents(roomId, clientId, (snapshot) => {
      const current = get();
      const prevGame = current.gameState;
      const nextGame = snapshot.gameState;

      // Play subtle sounds on remote state transitions
      if (prevGame && nextGame) {
        if (!prevGame.isBomRevealed && nextGame.isBomRevealed) {
          soundFX.playBomReveal();
        } else if (
          prevGame.phase !== 'ROUND_END' &&
          (nextGame.phase === 'ROUND_END' || nextGame.phase === 'MATCH_END')
        ) {
          soundFX.playWinFanfare();
        } else if (prevGame.turnCountInRound !== nextGame.turnCountInRound) {
          soundFX.playCardDiscard();
        }
      } else if (!prevGame && nextGame) {
        soundFX.playCardDraw();
      }

      const shouldClearSelection =
        prevGame?.phase !== nextGame?.phase ||
        prevGame?.currentTurnIndex !== nextGame?.currentTurnIndex;

      set({
        localRoom: snapshot,
        gameState: nextGame,
        botBubbles: snapshot.botBubbles,
        screen:
          snapshot.status === 'PLAYING'
            ? 'TABLE'
            : current.screen === 'TABLE'
              ? 'LOCAL_ROOM'
              : current.screen,
        selectedCardIds: shouldClearSelection ? [] : current.selectedCardIds,
      });
    });

    set({ unsubscribeRoomEvents: unsub });
  };

  return {
    screen: 'HOME',
    playerCount: 4,
    seatConfigs: DEFAULT_SEATS,
    gameState: null,
    botInstances: {},
    botSpeed: 'NORMAL',
    botBubbles: {},
    selectedCardIds: [],
    handSortMode: 'AUTO_MELD',
    soundEnabled: true,
    isPaused: false,
    showRulesModal: false,

    isLocalRoomMode: false,
    localRoom: null,
    localClientId: null,
    localRoomError: null,
    unsubscribeRoomEvents: null,

    setScreen: (screen) => set({ screen }),

    setPlayerCount: (count) => set({ playerCount: count }),

    updateSeatConfig: (index, patch) =>
      set((state) => {
        const next = state.seatConfigs.map((s, i) => {
          if (i !== index) return s;
          const merged = { ...s, ...patch };
          if (merged.isBot && !merged.botDifficulty) {
            merged.botDifficulty = 'MEDIUM_BT' as BotDifficulty;
          }
          if (merged.isBot && !merged.botLevel) {
            merged.botLevel = 'MEDIUM' as BotLevel;
          }
          return merged;
        });
        return { seatConfigs: next };
      }),

    setBotSpeed: (botSpeed) => {
      set({ botSpeed });
      const { isLocalRoomMode, localRoom, localClientId } = get();
      if (
        isLocalRoomMode &&
        localRoom &&
        localClientId &&
        localRoom.hostId === localClientId
      ) {
        updateLocalRoomConfig({
          roomId: localRoom.roomId,
          clientId: localClientId,
          botDelayMs: BOT_SPEED_DELAY_MS[botSpeed],
        }).catch(() => {});
      }
    },

    toggleSelectCard: (cardId) =>
      set((state) => {
        const exists = state.selectedCardIds.includes(cardId);
        return {
          selectedCardIds: exists
            ? state.selectedCardIds.filter((id) => id !== cardId)
            : [...state.selectedCardIds, cardId],
        };
      }),

    clearSelectedCards: () => set({ selectedCardIds: [] }),
    setHandSortMode: (handSortMode) => set({ handSortMode }),

    toggleSound: () =>
      set((state) => {
        const next = !state.soundEnabled;
        soundFX.enabled = next;
        return { soundEnabled: next };
      }),

    togglePause: () => set((state) => ({ isPaused: !state.isPaused })),
    setShowRulesModal: (showRulesModal) => set({ showRulesModal }),

    clearLocalRoomError: () => set({ localRoomError: null }),

    createAndEnterLocalRoom: async (params) => {
      try {
        const res = await createLocalRoom(params);
        set({
          isLocalRoomMode: true,
          localRoom: res.snapshot,
          localClientId: res.clientId,
          localRoomError: null,
          gameState: res.snapshot.gameState,
          screen: 'LOCAL_ROOM',
        });
        attachRoomSubscription(res.roomId, res.clientId);
      } catch (err) {
        set({
          localRoomError:
            err instanceof Error ? err.message : 'Gagal membuat Local Room.',
        });
      }
    },

    joinExistingLocalRoom: async (params) => {
      try {
        const res = await joinLocalRoom(params);
        set({
          isLocalRoomMode: true,
          localRoom: res.snapshot,
          localClientId: res.clientId,
          localRoomError: null,
          gameState: res.snapshot.gameState,
          screen: res.snapshot.status === 'PLAYING' ? 'TABLE' : 'LOCAL_ROOM',
        });
        attachRoomSubscription(res.roomId, res.clientId);
      } catch (err) {
        set({
          localRoomError:
            err instanceof Error ? err.message : 'Gagal bergabung ke Local Room.',
        });
      }
    },

    updateLocalRoomSettings: async (params) => {
      const { localRoom, localClientId } = get();
      if (!localRoom || !localClientId) return;
      try {
        const res = await updateLocalRoomConfig({
          roomId: localRoom.roomId,
          clientId: localClientId,
          ...params,
        });
        set({ localRoom: res.snapshot, localRoomError: null });
      } catch (err) {
        set({
          localRoomError:
            err instanceof Error ? err.message : 'Gagal mengubah pengaturan room.',
        });
      }
    },

    startLocalRoomMatch: async () => {
      const { localRoom, localClientId } = get();
      if (!localRoom || !localClientId) return;
      try {
        const res = await startLocalRoomGame({
          roomId: localRoom.roomId,
          clientId: localClientId,
        });
        soundFX.playCardDraw();
        set({
          localRoom: res.snapshot,
          gameState: res.snapshot.gameState,
          botBubbles: res.snapshot.botBubbles,
          selectedCardIds: [],
          localRoomError: null,
          screen: 'TABLE',
        });
      } catch (err) {
        set({
          localRoomError:
            err instanceof Error ? err.message : 'Gagal memulai permainan.',
        });
      }
    },

    exitLocalRoom: async (targetScreen = 'LOCAL_ROOM') => {
      const { localRoom, localClientId, unsubscribeRoomEvents } = get();
      unsubscribeRoomEvents?.();
      if (localRoom && localClientId) {
        try {
          await leaveLocalRoom({
            roomId: localRoom.roomId,
            clientId: localClientId,
          });
        } catch {
          // ignore network errors on exit
        }
      }
      set({
        isLocalRoomMode: false,
        localRoom: null,
        localClientId: null,
        localRoomError: null,
        unsubscribeRoomEvents: null,
        gameState: null,
        botBubbles: {},
        selectedCardIds: [],
        screen: targetScreen,
      });
    },

    startMatch: () => {
      const { isLocalRoomMode, seatConfigs, playerCount } = get();
      if (isLocalRoomMode) {
        dispatchLocalAction({ type: 'RESTART_MATCH' });
        return;
      }
      const activeConfigs = seatConfigs.slice(0, playerCount);
      const gameState = createMatch(activeConfigs);
      const botInstances = buildBotInstances(activeConfigs);
      soundFX.playCardDraw();
      set({
        isLocalRoomMode: false,
        gameState,
        botInstances,
        botBubbles: {},
        selectedCardIds: [],
        isPaused: false,
        screen: 'TABLE',
      });
    },

    startWatchAIVsAI: () => {
      const { playerCount } = get();
      const allAiSeats: PlayerConfig[] = [
        { id: 'ai0', name: 'Bot HTN (Alpha)', isBot: true, botDifficulty: 'HARD_HTN', botLevel: 'HIGH' },
        { id: 'ai1', name: 'Bot FSM (Bravo)', isBot: true, botDifficulty: 'EASY_FSM', botLevel: 'HIGH' },
        { id: 'ai2', name: 'Bot BT (Charlie)', isBot: true, botDifficulty: 'MEDIUM_BT', botLevel: 'HIGH' },
        { id: 'ai3', name: 'Bot HTN (Delta)', isBot: true, botDifficulty: 'HARD_HTN', botLevel: 'MEDIUM' },
      ];
      const aiSeats = allAiSeats.slice(0, playerCount);

      const gameState = createMatch(aiSeats);
      const botInstances = buildBotInstances(aiSeats);
      set({
        isLocalRoomMode: false,
        gameState,
        botInstances,
        botBubbles: {},
        selectedCardIds: [],
        isPaused: false,
        botSpeed: 'FAST',
        screen: 'TABLE',
      });
    },

    returnToLobby: () => {
      const { isLocalRoomMode, exitLocalRoom } = get();
      if (isLocalRoomMode) {
        exitLocalRoom('HOME');
        return;
      }
      set({
        screen: 'LOBBY',
        gameState: null,
        botBubbles: {},
        selectedCardIds: [],
        isPaused: false,
      });
    },

    nextRound: () => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        dispatchLocalAction({ type: 'NEXT_ROUND' });
        return;
      }
      if (!gameState || gameState.phase !== 'ROUND_END') return;
      const nextState = advanceToNextRound(gameState);
      soundFX.playCardDraw();
      set({
        gameState: nextState,
        botBubbles: {},
        selectedCardIds: [],
      });
    },

    humanDrawKocokan: () => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        soundFX.playCardDraw();
        dispatchLocalAction({ type: 'DRAW_KOCOKAN' });
        return;
      }
      if (!gameState || gameState.phase !== 'TURN_DRAW') return;
      const active = gameState.players[gameState.currentTurnIndex];
      if (active.isBot) return;

      const next = applyDrawAction(gameState, { type: 'DRAW_KOCOKAN' });
      soundFX.playCardDraw();
      set({ gameState: next, selectedCardIds: [] });
    },

    humanTakeKolam: (targetIndex, meldCardIds) => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        soundFX.playKolamTake();
        dispatchLocalAction({ type: 'TAKE_KOLAM', targetIndex, meldCardIds });
        return;
      }
      if (!gameState || gameState.phase !== 'TURN_DRAW') return;
      const active = gameState.players[gameState.currentTurnIndex];
      if (active.isBot) return;

      const next = applyDrawAction(gameState, {
        type: 'TAKE_KOLAM',
        targetIndex,
        meldCardIds,
      });
      soundFX.playKolamTake();
      set({ gameState: next, selectedCardIds: [] });
    },

    humanLayMeldFromHand: (cardIds) => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        soundFX.playKolamTake();
        dispatchLocalAction({ type: 'LAY_MELD', cardIds });
        return;
      }
      if (
        !gameState ||
        (gameState.phase !== 'TURN_DRAW' && gameState.phase !== 'TURN_DISCARD')
      ) {
        return;
      }
      const active = gameState.players[gameState.currentTurnIndex];
      if (active.isBot) return;

      const next = applyLayMeldFromHand(gameState, cardIds);
      soundFX.playKolamTake();
      set({ gameState: next, selectedCardIds: [] });
    },

    humanDiscard: (cardId, declareCeki, cancelCeki) => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        if (declareCeki) soundFX.playCekiAlert();
        else soundFX.playCardDiscard();
        dispatchLocalAction({
          type: 'DISCARD_NORMAL',
          cardId,
          declareCeki,
          cancelCeki,
        });
        return;
      }
      if (!gameState || gameState.phase !== 'TURN_DISCARD') return;
      const active = gameState.players[gameState.currentTurnIndex];
      if (active.isBot) return;

      const wasBomRevealed = gameState.isBomRevealed;
      const next = applyDiscardAction(gameState, {
        type: 'DISCARD_NORMAL',
        cardId,
        declareCeki,
        cancelCeki,
      });

      if (!wasBomRevealed && next.isBomRevealed) {
        soundFX.playBomReveal();
      } else if (declareCeki) {
        soundFX.playCekiAlert();
      } else {
        soundFX.playCardDiscard();
      }

      set({ gameState: next, selectedCardIds: [] });
    },

    humanCloseRound: (closingCardId) => {
      const { isLocalRoomMode, gameState } = get();
      if (isLocalRoomMode) {
        soundFX.playWinFanfare();
        dispatchLocalAction({ type: 'CLOSE_ROUND', closingCardId });
        return;
      }
      if (!gameState || gameState.phase !== 'TURN_DISCARD') return;
      const active = gameState.players[gameState.currentTurnIndex];
      if (active.isBot) return;

      const next = applyDiscardAction(gameState, {
        type: 'CLOSE_ROUND',
        closingCardId,
      });
      soundFX.playWinFanfare();
      set({ gameState: next, selectedCardIds: [] });
    },

    executeBotStep: () => {
      const { isLocalRoomMode, gameState, botInstances, isPaused, botBubbles } =
        get();
      if (isLocalRoomMode || !gameState || isPaused) return;
      if (gameState.phase !== 'TURN_DRAW' && gameState.phase !== 'TURN_DISCARD') {
        return;
      }

      const active = gameState.players[gameState.currentTurnIndex];
      if (!active.isBot) return;

      const bot = botInstances[active.id];
      if (!bot) return;

      const wasBomRevealed = gameState.isBomRevealed;

      if (gameState.phase === 'TURN_DRAW') {
        const drawAction = bot.decideDraw(gameState, active);
        const next = applyDrawAction(gameState, drawAction);

        let bubbleText = 'Menarik dari Kocokan...';
        if (drawAction.type === 'TAKE_KOLAM') {
          const depth = gameState.kolam.length - drawAction.targetIndex;
          bubbleText = `Mengambil ${depth} kartu dari Kolam!`;
          soundFX.playKolamTake();
        } else {
          soundFX.playCardDraw();
        }

        set({
          gameState: next,
          botBubbles: {
            ...botBubbles,
            [active.id]: {
              text: bubbleText,
              tone: 'info',
              timestamp: Date.now(),
            },
          },
        });
        return;
      }

      // TURN_DISCARD
      const discardAction = bot.decideDiscard(gameState, active);
      const next = applyDiscardAction(gameState, discardAction);

      let bubble: BotBubble = {
        text: '',
        tone: 'info',
        timestamp: Date.now(),
      };

      if (discardAction.type === 'CLOSE_ROUND') {
        bubble = {
          text: 'TUTUP PERMAINAN!',
          tone: 'win',
          timestamp: Date.now(),
        };
        soundFX.playWinFanfare();
      } else if (discardAction.cancelCeki) {
        bubble = {
          text: 'Membatalkan CEKI!',
          tone: 'bom',
          timestamp: Date.now(),
        };
        soundFX.playCardDiscard();
      } else if (discardAction.declareCeki) {
        bubble = {
          text: 'CEKI!',
          tone: 'ceki',
          timestamp: Date.now(),
        };
        soundFX.playCekiAlert();
      } else {
        const card = active.hand.find((c) => c.id === discardAction.cardId);
        bubble = {
          text: `Buang ${card ? formatCardShort(card) : ''}`,
          tone: card?.isBom ? 'bom' : 'info',
          timestamp: Date.now(),
        };
        if (!wasBomRevealed && next.isBomRevealed) {
          soundFX.playBomReveal();
        } else {
          soundFX.playCardDiscard();
        }
      }

      set({
        gameState: next,
        botBubbles: {
          ...botBubbles,
          [active.id]: bubble,
        },
      });
    },
  };
});
