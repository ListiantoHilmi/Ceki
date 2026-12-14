import { afterEach, describe, expect, it } from 'vitest';
import { LocalRoomManager, normalizeRoomId } from '../localRoomManager';

describe('LocalRoomManager (Local Mabar)', () => {
  const managers: LocalRoomManager[] = [];

  afterEach(() => {
    while (managers.length > 0) {
      managers.pop()?.disposeAll();
    }
  });

  function makeManager(): LocalRoomManager {
    const m = new LocalRoomManager();
    managers.push(m);
    return m;
  }

  it('creates a room with generated or custom Room ID and lets friends join by ID', () => {
    const mgr = makeManager();

    const created = mgr.createRoom({
      hostName: 'Andi',
      playerCount: 3,
      customRoomId: '4829',
      botDelayMs: 5000,
    });
    expect(created.roomId).toBe('CEKI-4829');
    expect(normalizeRoomId('4829')).toBe('CEKI-4829');
    expect(created.snapshot.seats).toHaveLength(3);
    expect(created.snapshot.seats[0].name).toBe('Andi');
    expect(created.snapshot.seats[1].isBot).toBe(true);

    // Friend 1 joins using short 4-digit code "4829"
    const joined1 = mgr.joinRoom({ roomId: '4829', playerName: 'Budi' });
    expect(joined1.roomId).toBe('CEKI-4829');
    expect(joined1.seatIndex).toBe(1);
    expect(joined1.snapshot.seats[1].name).toBe('Budi');
    expect(joined1.snapshot.seats[1].isBot).toBe(false);

    // Friend 2 joins using full ID
    const joined2 = mgr.joinRoom({ roomId: 'ceki-4829', playerName: 'Citra' });
    expect(joined2.seatIndex).toBe(2);

    // 4th player cannot join a 3-player room
    expect(() =>
      mgr.joinRoom({ roomId: 'CEKI-4829', playerName: 'Dina' })
    ).toThrow(/penuh/i);
  });

  it('masks opponent hands per viewer and enforces turn ownership during gameplay', () => {
    const mgr = makeManager();
    const host = mgr.createRoom({
      hostName: 'Andi',
      playerCount: 3,
      botDelayMs: 60000,
    });
    const guest = mgr.joinRoom({ roomId: host.roomId, playerName: 'Budi' });

    // Non-host cannot start the game
    expect(() => mgr.startGame(host.roomId, guest.clientId, 100)).toThrow(
      /Host/i
    );

    // Host starts game (Seats: 0=Andi, 1=Budi, 2=Bot)
    const hostSnap = mgr.startGame(host.roomId, host.clientId, 100);
    const guestSnap = mgr.getSanitizedSnapshot(host.roomId, guest.clientId);

    expect(hostSnap.status).toBe('PLAYING');
    expect(hostSnap.gameState).not.toBeNull();

    // Host sees own real cards, but Budi's cards are masked HIDDEN_*
    expect(
      hostSnap.gameState!.players[0].hand.every((c) => !c.id.startsWith('HIDDEN_'))
    ).toBe(true);
    expect(
      hostSnap.gameState!.players[1].hand.every((c) => c.id.startsWith('HIDDEN_'))
    ).toBe(true);

    // Guest (Budi) sees own real cards, while Host's cards are masked HIDDEN_*
    expect(
      guestSnap.gameState!.players[1].hand.every((c) => !c.id.startsWith('HIDDEN_'))
    ).toBe(true);
    expect(
      guestSnap.gameState!.players[0].hand.every((c) => c.id.startsWith('HIDDEN_'))
    ).toBe(true);

    // Turn 0 belongs to Host (Andi) -> Guest cannot act out of turn!
    expect(() =>
      mgr.performAction(host.roomId, guest.clientId, { type: 'DRAW_KOCOKAN' })
    ).toThrow(/giliran/i);

    // Host draws & discards -> turn passes to Guest (Budi)
    const afterDraw = mgr.performAction(host.roomId, host.clientId, {
      type: 'DRAW_KOCOKAN',
    });
    const dropCardId = afterDraw.gameState!.players[0].hand[0].id;
    const afterDiscard = mgr.performAction(host.roomId, host.clientId, {
      type: 'DISCARD_NORMAL',
      cardId: dropCardId,
      declareCeki: false,
    });
    expect(afterDiscard.gameState!.currentTurnIndex).toBe(1);

    // Guest draws & discards a non-duplicate rank -> turn passes to Bot (Seat 2)
    const guestAfterDraw = mgr.performAction(host.roomId, guest.clientId, {
      type: 'DRAW_KOCOKAN',
    });
    const forbiddenRank = afterDiscard.gameState!.turn1DiscardedRanks[0];
    const guestCard = guestAfterDraw.gameState!.players[1].hand.find(
      (c) => c.rank !== forbiddenRank
    )!;
    const guestAfterDiscard = mgr.performAction(host.roomId, guest.clientId, {
      type: 'DISCARD_NORMAL',
      cardId: guestCard.id,
      declareCeki: false,
    });
    expect(guestAfterDiscard.gameState!.currentTurnIndex).toBe(2);

    // Bot executes draw + discard -> Putaran 1 finishes & BOM reveals!
    mgr.stepBotNow(host.roomId);
    mgr.stepBotNow(host.roomId);
    const snapAfterCycle = mgr.getSanitizedSnapshot(host.roomId, host.clientId);
    expect(snapAfterCycle.gameState!.isBomRevealed).toBe(true);
    expect(snapAfterCycle.gameState!.currentTurnIndex).toBe(0);
  });

  it('transfers Host role when Host leaves a waiting room', () => {
    const mgr = makeManager();
    const host = mgr.createRoom({ hostName: 'Andi', playerCount: 3 });
    const guest = mgr.joinRoom({ roomId: host.roomId, playerName: 'Budi' });

    mgr.leaveRoom(host.roomId, host.clientId);
    const snap = mgr.getSanitizedSnapshot(host.roomId, guest.clientId);
    expect(snap.hostId).toBe(guest.clientId);
    expect(snap.seats[1].isHost).toBe(true);
  });
});
