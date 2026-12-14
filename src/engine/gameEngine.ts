import {
  createDeck,
  createRng,
  formatCardShort,
  getBigCardValue,
  shuffleDeck,
} from './deck';
import { createMeld, hasSeriOrAceSet, validateMeld } from './melds';
import { evaluateRoundScores } from './scoring';
import {
  calculateInitialDealBonus,
  canCloseWithCard,
  canDeclareCekiAfterDiscard,
  findKolamMeldOptions,
  hasNaturalSeriInCards,
} from './solver';
import {
  Card,
  DiscardAction,
  DrawAction,
  GameEvent,
  GameEventType,
  GameState,
  INITIAL_HAND_SIZE,
  KolamItem,
  MAX_KOLAM_DEPTH,
  Meld,
  Player,
  PlayerConfig,
  Rank,
  SpecialWinType,
} from './types';

let eventSeq = 0;
function makeEvent(
  turn: number,
  type: GameEventType,
  message: string,
  playerId?: string
): GameEvent {
  eventSeq += 1;
  return {
    id: `evt_${turn}_${eventSeq}`,
    turn,
    type,
    playerId,
    message,
  };
}

export function getLeftPlayerIndex(playerIndex: number, totalPlayers: number): number {
  return (playerIndex - 1 + totalPlayers) % totalPlayers;
}

export function getRightPlayerIndex(playerIndex: number, totalPlayers: number): number {
  return (playerIndex + 1) % totalPlayers;
}

function cloneCard(c: Card, bomRank?: Card['rank']): Card {
  return {
    ...c,
    isBom: bomRank !== undefined ? c.rank === bomRank : c.isBom,
  };
}

function cloneMeld(m: Meld, bomRank?: Card['rank']): Meld {
  const cards = m.cards.map((c) => cloneCard(c, bomRank));
  return {
    ...m,
    cards,
    usesBom: m.usesBom,
  };
}

function clonePlayer(p: Player, bomRank?: Card['rank']): Player {
  return {
    ...p,
    hand: p.hand.map((c) => cloneCard(c, bomRank)),
    cardPointArea: p.cardPointArea.map((m) => cloneMeld(m, bomRank)),
  };
}

/**
 * Starts a brand new match (Game 1) with 3 or 4 players.
 */
export function createMatch(playerConfigs: PlayerConfig[], seed?: number): GameState {
  if (playerConfigs.length < 3 || playerConfigs.length > 4) {
    throw new Error(`CEKI requires 3 or 4 players (got ${playerConfigs.length})`);
  }

  return startRoundInternal({
    playerConfigs,
    previousScores: Object.fromEntries(playerConfigs.map((c) => [c.id, 0])),
    gameNumber: 1,
    startingPlayerIndex: 0,
    seed,
  });
}

/**
 * Starts the next round (Game N+1) after ROUND_END, preserving total scores
 * and setting the highest scorer of the previous round as starting player.
 */
export function advanceToNextRound(state: GameState, seed?: number): GameState {
  if (state.phase !== 'ROUND_END' || !state.lastRoundSummary) {
    throw new Error('Cannot advance round unless phase is ROUND_END');
  }

  const starterIdx = state.players.findIndex(
    (p) => p.id === state.lastRoundSummary!.nextStarterId
  );

  const configs: PlayerConfig[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    botDifficulty: p.botDifficulty,
    botLevel: p.botLevel,
  }));

  const prevScores = Object.fromEntries(
    state.players.map((p) => [p.id, p.totalScore])
  );

  return startRoundInternal({
    playerConfigs: configs,
    previousScores: prevScores,
    gameNumber: state.gameNumber + 1,
    startingPlayerIndex: starterIdx >= 0 ? starterIdx : 0,
    seed,
  });
}

interface StartRoundParams {
  playerConfigs: PlayerConfig[];
  previousScores: Record<string, number>;
  gameNumber: number;
  startingPlayerIndex: number;
  seed?: number;
}

function startRoundInternal(params: StartRoundParams): GameState {
  const { playerConfigs, previousScores, gameNumber, startingPlayerIndex, seed } = params;
  const rng = createRng(seed);
  const deck = shuffleDeck(createDeck(), rng);
  const events: GameEvent[] = [];

  let cursor = 0;
  const players: Player[] = playerConfigs.map((cfg, seatIndex) => {
    const hand = deck.slice(cursor, cursor + INITIAL_HAND_SIZE);
    cursor += INITIAL_HAND_SIZE;
    const initialDealBonus = calculateInitialDealBonus(hand);

    return {
      id: cfg.id,
      name: cfg.name,
      isBot: cfg.isBot,
      botDifficulty: cfg.botDifficulty,
      botLevel: cfg.isBot ? (cfg.botLevel ?? 'MEDIUM') : undefined,
      seatIndex,
      hand,
      cardPointArea: [],
      hasTakenFromKolam: false,
      isCeki: false,
      roundBonusPoints: initialDealBonus,
      initialDealBonus,
      bomDiscardPenalty: 0,
      cekiFeedPenalty: 0,
      totalScore: previousScores[cfg.id] ?? 0,
    };
  });

  // Set aside 1 face-down BOM indicator card (revealed after 1 full cycle)
  const bomIndicatorCard = deck[cursor];
  cursor += 1;
  const kocokan = deck.slice(cursor);

  const starter = players[startingPlayerIndex];
  events.push(
    makeEvent(
      0,
      'ROUND_START',
      `Game #${gameNumber} dimulai! ${starter.name} jalan pertama. Kartu BOM masih tertutup.`,
      starter.id
    )
  );

  for (const p of players) {
    if (p.initialDealBonus > 0) {
      events.push(
        makeEvent(
          0,
          'INITIAL_BONUS',
          `${p.name} mendapat Bonus Pembagian Awal +${p.initialDealBonus} poin!`,
          p.id
        )
      );
    }
  }

  return {
    gameNumber,
    players,
    currentTurnIndex: startingPlayerIndex,
    startingPlayerIndex,
    turnCountInRound: 0,
    kocokan,
    kolam: [],
    bomIndicatorCard,
    isBomRevealed: false,
    turn1DiscardedRanks: [],
    phase: 'TURN_DRAW',
    tookFromLeftThisTurn: null,
    wasCekiBeforeTurn: false,
    lastRoundSummary: null,
    eventLog: events,
  };
}

export interface KolamTakeValidation {
  valid: boolean;
  reason?: string;
  depth: number;
  takenCards: Card[];
  meldOptions: Meld[];
}

/**
 * Validates whether `playerIndex` can legally take `kolam[targetIndex .. topIdx]`.
 */
export function getKolamTakeValidation(
  state: GameState,
  playerIndex: number,
  targetIndex: number
): KolamTakeValidation {
  const invalid = (reason: string, depth = 0): KolamTakeValidation => ({
    valid: false,
    reason,
    depth,
    takenCards: [],
    meldOptions: [],
  });

  if (state.phase !== 'TURN_DRAW') {
    return invalid('Bukan fase menarik kartu');
  }
  if (state.currentTurnIndex !== playerIndex) {
    return invalid('Bukan giliran pemain ini');
  }
  if (!state.isBomRevealed) {
    return invalid('Putaran 1: tidak boleh mengambil kartu dari KOLAM (wajib tarik dari KOCOKAN)');
  }
  if (state.kolam.length === 0) {
    return invalid('Kolam masih kosong');
  }
  if (targetIndex < 0 || targetIndex >= state.kolam.length) {
    return invalid('Indeks kartu di kolam tidak valid');
  }

  const topIdx = state.kolam.length - 1;
  const depth = topIdx - targetIndex + 1;
  if (depth < 1 || depth > MAX_KOLAM_DEPTH) {
    return invalid(`Maksimal hanya bisa mengambil ${MAX_KOLAM_DEPTH} kartu teratas (kedalaman: ${depth})`, depth);
  }

  const slice = state.kolam.slice(targetIndex);
  if (slice.some((item) => item.isLockedByBom)) {
    return invalid('Kartu terkunci oleh kartu BOM di kolam', depth);
  }

  const player = state.players[playerIndex];
  const takenCards = slice.map((item) => item.card);
  const targetCard = slice[0].card;
  const cpHasSeri = hasSeriOrAceSet(player.cardPointArea);

  const meldOptions = findKolamMeldOptions(
    player.hand,
    takenCards,
    targetCard,
    cpHasSeri
  );

  if (meldOptions.length === 0) {
    // Check if the only reason it failed was having fewer than 2 cards from hand in the meld
    const withoutTwoHandRule = findKolamMeldOptions(
      player.hand,
      takenCards,
      targetCard,
      cpHasSeri,
      false
    );
    if (withoutTwoHandRule.length > 0) {
      return invalid(
        'Minimal harus ada 2 kartu dari tangan yang ikut membentuk SERI/TRIS/AS bersama kartu Kolam',
        depth
      );
    }
    return invalid(
      cpHasSeri
        ? 'Kartu target tidak membentuk kombinasi SERI/TRIS/AS yang sah (minimal 2 kartu dari tangan)'
        : 'Pengambilan pertama dari KOLAM wajib membentuk SERI/AS murni dengan minimal 2 kartu dari tangan',
      depth
    );
  }

  return {
    valid: true,
    depth,
    takenCards,
    meldOptions,
  };
}

export interface LayMeldValidation {
  valid: boolean;
  reason?: string;
  meld?: Meld;
}

/**
 * Validates whether `playerIndex` can manually move a set of cards from their hand
 * into `cardPointArea` (CP) as a valid SERI, TRIS, or ACE_SET.
 * - Allowed during TURN_DRAW or TURN_DISCARD on the player's turn.
 * - During TURN_DISCARD, at least 1 card must remain in hand for the mandatory discard/close.
 * - Wildcard BOM is only active if the player already has a SERI/ACE_SET in CP.
 */
export function validateLayMeldFromHand(
  state: GameState,
  playerIndex: number,
  cardIds: string[]
): LayMeldValidation {
  if (state.phase !== 'TURN_DRAW' && state.phase !== 'TURN_DISCARD') {
    return { valid: false, reason: 'Hanya bisa menurunkan kartu saat giliran aktif' };
  }
  if (state.currentTurnIndex !== playerIndex) {
    return { valid: false, reason: 'Bukan giliran pemain ini' };
  }
  if (cardIds.length < 3) {
    return { valid: false, reason: 'Pilih minimal 3 kartu untuk membentuk SERI/TRIS/AS' };
  }

  const uniqueIds = new Set(cardIds);
  if (uniqueIds.size !== cardIds.length) {
    return { valid: false, reason: 'Terdapat duplikasi kartu yang dipilih' };
  }

  const player = state.players[playerIndex];
  const selectedCards: Card[] = [];
  for (const id of cardIds) {
    const found = player.hand.find((c) => c.id === id);
    if (!found) {
      return { valid: false, reason: 'Kartu yang dipilih tidak ada di tangan' };
    }
    selectedCards.push(found);
  }

  const minRemaining = state.phase === 'TURN_DISCARD' ? 1 : 0;
  if (player.hand.length - selectedCards.length < minRemaining) {
    return {
      valid: false,
      reason: 'Minimal harus menyisakan 1 kartu di tangan untuk dibuang/menutup',
    };
  }

  const cpHasSeri = hasSeriOrAceSet(player.cardPointArea);
  const remainingHand = player.hand.filter((c) => !uniqueIds.has(c.id));
  const hasNaturalSeri = cpHasSeri || hasNaturalSeriInCards(remainingHand);
  const res = validateMeld(selectedCards, hasNaturalSeri);

  if (!res.isValid || !res.primaryType) {
    if (!hasNaturalSeri && selectedCards.some((c) => c.isBom)) {
      const withWild = validateMeld(selectedCards, true);
      if (withWild.isValid) {
        return {
          valid: false,
          reason:
            'Fungsi Wildcard BOM baru aktif setelah Anda memiliki SERI / AS SET murni (di tangan atau di area CP)',
        };
      }
    }
    return {
      valid: false,
      reason: 'Kartu yang dipilih tidak membentuk kombinasi SERI, TRIS, atau AS yang sah',
    };
  }

  const meld = createMeld(
    selectedCards,
    res.primaryType,
    `hand_${state.turnCountInRound}_${player.cardPointArea.length}`,
    res.usesBom
  );

  return { valid: true, meld };
}

/**
 * Manually moves a valid SERI, TRIS, or ACE_SET from the active player's hand to their CP.
 * Does not end the player's turn and does not mark `hasTakenFromKolam`.
 */
export function applyLayMeldFromHand(
  state: GameState,
  cardIds: string[]
): GameState {
  const activeIdx = state.currentTurnIndex;
  const validation = validateLayMeldFromHand(state, activeIdx, cardIds);
  if (!validation.valid || !validation.meld) {
    throw new Error(`Illegal LAY_MELD: ${validation.reason}`);
  }

  const activePlayer = state.players[activeIdx];
  const hadSeriInCpBefore = hasSeriOrAceSet(activePlayer.cardPointArea);
  const meld = validation.meld;
  const idSet = new Set(cardIds);

  const nextPlayers = state.players.map((p, idx) => {
    const cp = clonePlayer(p);
    if (idx === activeIdx) {
      cp.hand = cp.hand.filter((c) => !idSet.has(c.id));
      cp.cardPointArea.push(cloneMeld(meld));
    }
    return cp;
  });

  const unlockedBomNow =
    !hadSeriInCpBefore &&
    (meld.type === 'SERI' || meld.type === 'ACE_SET') &&
    state.isBomRevealed;

  const meldStr = meld.cards.map(formatCardShort).join(' ');
  const suffix = unlockedBomNow ? ' (Wildcard BOM aktif!)' : '';
  const evt = makeEvent(
    state.turnCountInRound,
    'LAY_MELD',
    `${activePlayer.name} menurunkan ${meld.type} [${meldStr}] dari tangan ke CP.${suffix}`,
    activePlayer.id
  );

  return {
    ...state,
    players: nextPlayers,
    eventLog: [...state.eventLog, evt],
  };
}

/**
 * Applies a draw action (`DRAW_KOCOKAN` or `TAKE_KOLAM`) during `TURN_DRAW`.
 */
export function applyDrawAction(state: GameState, action: DrawAction): GameState {
  if (state.phase !== 'TURN_DRAW') {
    throw new Error(`Invalid draw action in phase ${state.phase}`);
  }

  const activeIdx = state.currentTurnIndex;
  const activePlayer = state.players[activeIdx];
  const wasCekiBeforeTurn = activePlayer.isCeki;

  if (action.type === 'DRAW_KOCOKAN') {
    if (state.kocokan.length === 0) {
      return finalizeRoundState(
        state,
        null,
        null,
        null,
        null,
        null,
        [makeEvent(state.turnCountInRound, 'DECK_EXHAUSTED', 'Tumpukan KOCOKAN habis! Ronde berakhir.')]
      );
    }

    const drawnCard = cloneCard(state.kocokan[0]);
    const nextKocokan = state.kocokan.slice(1).map((c) => cloneCard(c));
    const nextPlayers = state.players.map((p, idx) => {
      const cp = clonePlayer(p);
      if (idx === activeIdx) {
        cp.hand.push(drawnCard);
      }
      return cp;
    });

    const evt = makeEvent(
      state.turnCountInRound,
      'DRAW_KOCOKAN',
      `${activePlayer.name} menarik 1 kartu dari KOCOKAN (sisa ${nextKocokan.length}).`,
      activePlayer.id
    );

    return {
      ...state,
      players: nextPlayers,
      kocokan: nextKocokan,
      phase: 'TURN_DISCARD',
      tookFromLeftThisTurn: null,
      wasCekiBeforeTurn,
      eventLog: [...state.eventLog, evt],
    };
  }

  // TAKE_KOLAM
  const validation = getKolamTakeValidation(state, activeIdx, action.targetIndex);
  if (!validation.valid) {
    throw new Error(`Illegal TAKE_KOLAM: ${validation.reason}`);
  }

  let chosenMeld = validation.meldOptions[0];
  if (action.meldCardIds && action.meldCardIds.length >= 3) {
    const requestedSet = new Set(action.meldCardIds);
    const matched = validation.meldOptions.find(
      (m) =>
        m.cards.length === requestedSet.size &&
        m.cards.every((c) => requestedSet.has(c.id))
    );
    if (!matched) {
      throw new Error('Requested meldCardIds do not form a valid KOLAM meld');
    }
    chosenMeld = matched;
  }

  const meldCardIdSet = new Set(chosenMeld.cards.map((c) => c.id));
  const topIdx = state.kolam.length - 1;
  const topItem = state.kolam[topIdx];
  const leftIdx = getLeftPlayerIndex(activeIdx, state.players.length);
  const leftPlayerId = state.players[leftIdx].id;

  const isFreshLeftDiscard =
    action.targetIndex === topIdx &&
    topItem.discardedBy === leftPlayerId &&
    topItem.turnDiscarded === state.turnCountInRound - 1;

  const nextKolam = state.kolam.slice(0, action.targetIndex).map((item) => ({
    ...item,
    card: cloneCard(item.card),
  }));

  const nextPlayers = state.players.map((p, idx) => {
    const cp = clonePlayer(p);
    if (idx === activeIdx) {
      const combined = [...cp.hand, ...validation.takenCards.map((c) => cloneCard(c))];
      cp.hand = combined.filter((c) => !meldCardIdSet.has(c.id));
      cp.cardPointArea.push(cloneMeld(chosenMeld));
      cp.hasTakenFromKolam = true;
    }
    return cp;
  });

  const meldStr = chosenMeld.cards.map(formatCardShort).join(' ');
  const evt = makeEvent(
    state.turnCountInRound,
    'TAKE_KOLAM',
    `${activePlayer.name} mengambil ${validation.depth} kartu dari KOLAM → menurunkan ${chosenMeld.type} [${meldStr}] ke CP.`,
    activePlayer.id
  );

  return {
    ...state,
    players: nextPlayers,
    kolam: nextKolam,
    phase: 'TURN_DISCARD',
    tookFromLeftThisTurn: isFreshLeftDiscard
      ? { cardId: topItem.card.id, discardedBy: leftPlayerId }
      : null,
    wasCekiBeforeTurn,
    eventLog: [...state.eventLog, evt],
  };
}

/**
 * Returns the list of card ranks forbidden to discard normally during Putaran 1
 * (every rank already discarded by previous players in Putaran 1).
 * Empty once Putaran 1 finishes (turnCountInRound >= players.length).
 */
export function getTurn1ForbiddenRanks(state: GameState): Rank[] {
  if (state.isBomRevealed || state.turnCountInRound >= state.players.length) {
    return [];
  }
  return state.turn1DiscardedRanks;
}

/**
 * Checks whether `player` is legally allowed to discard `cardId` under the Putaran 1 rule
 * (no two players may discard the same rank in Putaran 1, unless the player's entire hand
 * consists solely of forbidden ranks).
 */
export function canDiscardCardInTurn1(
  state: GameState,
  player: Player,
  cardId: string
): { allowed: boolean; reason?: string } {
  const card = player.hand.find((c) => c.id === cardId);
  if (!card) {
    return { allowed: false, reason: 'Kartu tidak ada di tangan' };
  }

  const forbidden = getTurn1ForbiddenRanks(state);
  if (forbidden.length === 0) {
    return { allowed: true };
  }

  const forbiddenSet = new Set(forbidden);
  if (!forbiddenSet.has(card.rank)) {
    return { allowed: true };
  }

  // Deadlock guard: allow if EVERY card in player's hand is in forbiddenSet
  const hasAnyLegalAlternative = player.hand.some((c) => !forbiddenSet.has(c.rank));
  if (!hasAnyLegalAlternative) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: `Putaran 1: tidak boleh membuang angka ${card.rank} (angka ${forbidden.join(', ')} sudah dikeluarkan pemain sebelumnya)`,
  };
}

/**
 * Applies a discard or close action (`DISCARD_NORMAL` or `CLOSE_ROUND`) during `TURN_DISCARD`.
 */
export function applyDiscardAction(state: GameState, action: DiscardAction): GameState {
  if (state.phase !== 'TURN_DISCARD') {
    throw new Error(`Invalid discard action in phase ${state.phase}`);
  }

  const activeIdx = state.currentTurnIndex;
  const activePlayer = state.players[activeIdx];
  const newEvents: GameEvent[] = [];

  if (action.type === 'CLOSE_ROUND') {
    const closeOpt = canCloseWithCard(
      activePlayer.hand,
      action.closingCardId,
      activePlayer.cardPointArea,
      activePlayer.hasTakenFromKolam
    );
    if (!closeOpt) {
      throw new Error(`Illegal CLOSE_ROUND with card ${action.closingCardId}`);
    }

    const closingCard = cloneCard(closeOpt.closingCard);
    const nextPlayers = state.players.map((p, idx) => {
      const cp = clonePlayer(p);
      if (idx === activeIdx) {
        cp.hand = cp.hand.filter((c) => c.id !== closingCard.id);
      }
      return cp;
    });

    const nextKolam: KolamItem[] = [
      ...state.kolam.map((it) => ({ ...it, card: cloneCard(it.card) })),
      {
        card: closingCard,
        discardedBy: activePlayer.id,
        isLockedByBom: false,
        isFaceDown: true,
        turnDiscarded: state.turnCountInRound,
      },
    ];

    let cekiFeedEvent: { feederId: string; winnerId: string; penalty: number } | null = null;

    // Spec 3D.3: Suapan CEKI check
    if (state.tookFromLeftThisTurn) {
      const feederIdx = nextPlayers.findIndex(
        (p) => p.id === state.tookFromLeftThisTurn!.discardedBy
      );
      if (feederIdx >= 0) {
        const feeder = nextPlayers[feederIdx];
        if (state.wasCekiBeforeTurn) {
          const penalty = getBigCardValue(closingCard.rank);
          feeder.cekiFeedPenalty -= penalty;
          feeder.roundBonusPoints -= penalty;
          cekiFeedEvent = {
            feederId: feeder.id,
            winnerId: activePlayer.id,
            penalty,
          };
          newEvents.push(
            makeEvent(
              state.turnCountInRound,
              'CEKI_FEED',
              `SUAPAN CEKI! ${feeder.name} menyuapi ${activePlayer.name} → denda -${penalty} poin (kartu tutup ${formatCardShort(closingCard)})!`,
              feeder.id
            )
          );
        } else {
          newEvents.push(
            makeEvent(
              state.turnCountInRound,
              'CLOSE_ROUND',
              `${activePlayer.name} menutup dari buangan ${feeder.name}, tetapi lupa deklarasi CEKI (tidak ada denda suapan).`,
              activePlayer.id
            )
          );
        }
      }
    }

    newEvents.push(
      makeEvent(
        state.turnCountInRound,
        'CLOSE_ROUND',
        `${activePlayer.name} MENUTUP PERMAINAN dengan kartu terbalik ${formatCardShort(closingCard)}!`,
        activePlayer.id
      )
    );

    const preFinalState: GameState = {
      ...state,
      players: nextPlayers,
      kolam: nextKolam,
      tookFromLeftThisTurn: null,
      wasCekiBeforeTurn: false,
    };

    return finalizeRoundState(
      preFinalState,
      activePlayer.id,
      closingCard,
      closeOpt.melds,
      closeOpt.specialWinType,
      cekiFeedEvent,
      newEvents
    );
  }

  // DISCARD_NORMAL
  const cardIdx = activePlayer.hand.findIndex((c) => c.id === action.cardId);
  if (cardIdx === -1) {
    throw new Error(`Card ${action.cardId} not found in ${activePlayer.name}'s hand`);
  }

  const turn1Check = canDiscardCardInTurn1(state, activePlayer, action.cardId);
  if (!turn1Check.allowed) {
    throw new Error(`Illegal DISCARD_NORMAL: ${turn1Check.reason}`);
  }

  const discardedCard = cloneCard(activePlayer.hand[cardIdx]);
  const bomRankIfRevealed = state.isBomRevealed ? state.bomIndicatorCard.rank : null;
  const nextTurn1DiscardedRanks =
    !state.isBomRevealed &&
    state.turnCountInRound < state.players.length &&
    !state.turn1DiscardedRanks.includes(discardedCard.rank)
      ? [...state.turn1DiscardedRanks, discardedCard.rank]
      : state.turn1DiscardedRanks;

  const nextPlayers = state.players.map((p) => clonePlayer(p));
  const curPlayer = nextPlayers[activeIdx];
  curPlayer.hand = curPlayer.hand.filter((c) => c.id !== discardedCard.id);

  // CEKI state transitions
  const cekiCheck = canDeclareCekiAfterDiscard(
    activePlayer.hand,
    discardedCard.id,
    activePlayer.cardPointArea,
    activePlayer.hasTakenFromKolam,
    bomRankIfRevealed
  );

  if (action.cancelCeki && curPlayer.isCeki) {
    curPlayer.isCeki = false;
    newEvents.push(
      makeEvent(
        state.turnCountInRound,
        'CEKI_CANCEL',
        `${curPlayer.name} MEMBATALKAN status CEKI demi strategi baru!`,
        curPlayer.id
      )
    );
  } else if (action.declareCeki) {
    if (cekiCheck.canCeki) {
      if (!curPlayer.isCeki) {
        newEvents.push(
          makeEvent(
            state.turnCountInRound,
            'CEKI_DECLARE',
            `${curPlayer.name} berteriak "CEKI!" (kurang 1 kartu untuk menutup).`,
            curPlayer.id
          )
        );
      }
      curPlayer.isCeki = true;
    } else {
      curPlayer.isCeki = false;
    }
  } else if (curPlayer.isCeki && !cekiCheck.canCeki) {
    // Player broke their ready hand without explicit cancel flag
    curPlayer.isCeki = false;
    newEvents.push(
      makeEvent(
        state.turnCountInRound,
        'CEKI_CANCEL',
        `${curPlayer.name} merombak kombinasi sehingga status CEKI otomatis batal.`,
        curPlayer.id
      )
    );
  }

  // Place discarded card onto KOLAM
  let nextKolam: KolamItem[] = state.kolam.map((it) => ({
    ...it,
    card: cloneCard(it.card),
  }));

  if (state.isBomRevealed && discardedCard.isBom) {
    // Discarding an active BOM locks all cards beneath it and applies immediate penalty
    nextKolam = nextKolam.map((it) => ({ ...it, isLockedByBom: true }));
    nextKolam.push({
      card: discardedCard,
      discardedBy: curPlayer.id,
      isLockedByBom: true,
      turnDiscarded: state.turnCountInRound,
    });
    const penalty = getBigCardValue(discardedCard.rank);
    curPlayer.bomDiscardPenalty -= penalty;
    curPlayer.roundBonusPoints -= penalty;
    newEvents.push(
      makeEvent(
        state.turnCountInRound,
        'BOM_PENALTY',
        `${curPlayer.name} membuang kartu BOM ${formatCardShort(discardedCard)}! Kolam terkunci & denda -${penalty} poin.`,
        curPlayer.id
      )
    );
  } else {
    nextKolam.push({
      card: discardedCard,
      discardedBy: curPlayer.id,
      isLockedByBom: false,
      turnDiscarded: state.turnCountInRound,
    });
    newEvents.push(
      makeEvent(
        state.turnCountInRound,
        'DISCARD',
        `${curPlayer.name} membuang ${formatCardShort(discardedCard)} ke KOLAM.`,
        curPlayer.id
      )
    );
  }

  const nextTurnCount = state.turnCountInRound + 1;
  let nextIsBomRevealed = state.isBomRevealed;
  let nextBomIndicator = cloneCard(state.bomIndicatorCard);
  let nextKocokan = state.kocokan.map((c) => cloneCard(c));
  let finalPlayers = nextPlayers;

  // Spec 3B: Reveal BOM right after 1 full cycle (turnCountInRound === players.length)
  if (!state.isBomRevealed && nextTurnCount === state.players.length) {
    nextIsBomRevealed = true;
    const bomRank = state.bomIndicatorCard.rank;
    nextBomIndicator = cloneCard(state.bomIndicatorCard, bomRank);
    nextKocokan = nextKocokan.map((c) => cloneCard(c, bomRank));
    finalPlayers = nextPlayers.map((p) => clonePlayer(p, bomRank));
    nextKolam = nextKolam.map((it) => ({
      ...it,
      card: cloneCard(it.card, bomRank),
    }));

    newEvents.push(
      makeEvent(
        nextTurnCount,
        'BOM_REVEAL',
        `Putaran 1 selesai! Kartu penentu BOM dibuka: ${formatCardShort(nextBomIndicator)} → Semua kartu angka ${bomRank} menjadi BOM!`,
        undefined
      )
    );

    // Retroactive Lock & Penalty (Efek Surut Putaran 1)
    let highestBomIdx = -1;
    for (let i = 0; i < nextKolam.length; i++) {
      if (nextKolam[i].card.isBom) {
        highestBomIdx = i;
        const offender = finalPlayers.find((p) => p.id === nextKolam[i].discardedBy);
        if (offender) {
          const penalty = getBigCardValue(nextKolam[i].card.rank);
          offender.bomDiscardPenalty -= penalty;
          offender.roundBonusPoints -= penalty;
          newEvents.push(
            makeEvent(
              nextTurnCount,
              'BOM_PENALTY',
              `EFEK SURUT BOM! ${offender.name} terlanjur membuang ${formatCardShort(nextKolam[i].card)} di Putaran 1 → kartu diputar menyamping, mengunci kartu di bawahnya, & denda -${penalty} poin!`,
              offender.id
            )
          );
        }
      }
    }

    if (highestBomIdx >= 0) {
      nextKolam = nextKolam.map((it, idx) =>
        idx <= highestBomIdx ? { ...it, isLockedByBom: true } : it
      );
    }
  }

  // If kocokan is now empty after discarding, end the round cleanly
  if (nextKocokan.length === 0) {
    const exhaustedState: GameState = {
      ...state,
      players: finalPlayers,
      kocokan: nextKocokan,
      kolam: nextKolam,
      bomIndicatorCard: nextBomIndicator,
      isBomRevealed: nextIsBomRevealed,
      turn1DiscardedRanks: nextTurn1DiscardedRanks,
      turnCountInRound: nextTurnCount,
      tookFromLeftThisTurn: null,
      wasCekiBeforeTurn: false,
      eventLog: [...state.eventLog, ...newEvents],
    };

    return finalizeRoundState(
      exhaustedState,
      null,
      null,
      null,
      null,
      null,
      [
        makeEvent(
          nextTurnCount,
          'DECK_EXHAUSTED',
          'Kartu KOCOKAN habis! Ronde berakhir dan seluruh tangan dihitung.'
        ),
      ]
    );
  }

  const nextTurnIndex = getRightPlayerIndex(activeIdx, finalPlayers.length);

  return {
    ...state,
    players: finalPlayers,
    currentTurnIndex: nextTurnIndex,
    turnCountInRound: nextTurnCount,
    kocokan: nextKocokan,
    kolam: nextKolam,
    bomIndicatorCard: nextBomIndicator,
    isBomRevealed: nextIsBomRevealed,
    turn1DiscardedRanks: nextTurn1DiscardedRanks,
    phase: 'TURN_DRAW',
    tookFromLeftThisTurn: null,
    wasCekiBeforeTurn: false,
    eventLog: [...state.eventLog, ...newEvents],
  };
}

function finalizeRoundState(
  state: GameState,
  closedByPlayerId: string | null,
  closingCard: Card | null,
  closingMelds: Meld[] | null,
  specialWinType: SpecialWinType | null,
  cekiFeedEvent: { feederId: string; winnerId: string; penalty: number } | null,
  extraEvents: GameEvent[]
): GameState {
  const { updatedPlayers, summary } = evaluateRoundScores({
    gameNumber: state.gameNumber,
    players: state.players,
    closedByPlayerId,
    closingCard,
    closingMelds,
    specialWinType,
    cekiFeedEvent,
  });

  const endEvents: GameEvent[] = [...extraEvents];

  if (summary.specialWin) {
    const winner = updatedPlayers.find((p) => p.id === summary.specialWin!.winnerId);
    const label =
      summary.specialWin.type === 'FULL_TRIS_300'
        ? 'FULL TRIS MURNI (+300)'
        : 'SERI / SERI & TRIS MURNI (+250)';
    endEvents.push(
      makeEvent(
        state.turnCountInRound,
        'SPECIAL_WIN',
        `KEMENANGAN SPESIAL! ${winner?.name ?? ''} meraih ${label} Poin Flat! Poin lawan ronde ini hangus (0).`,
        summary.specialWin.winnerId
      )
    );
  }

  for (const ov of summary.overtakes) {
    endEvents.push(
      makeEvent(
        state.turnCountInRound,
        'OVERTAKE_RESET',
        `SALIP POIN! ${ov.overtakerName} (${ov.overtakerNewScore}) menyalip ${ov.targetName} (sebelumnya ${ov.targetPreviousScore}) → skor ${ov.targetName} di-reset ke 0!`,
        ov.overtakerId
      )
    );
  }

  if (summary.matchWinnerId) {
    const champ = updatedPlayers.find((p) => p.id === summary.matchWinnerId);
    endEvents.push(
      makeEvent(
        state.turnCountInRound,
        'MATCH_END',
        `PERTANDINGAN SELESAI! ${champ?.name ?? ''} mencapai ${champ?.totalScore ?? 0} poin dan memenangkan Match!`,
        summary.matchWinnerId
      )
    );
  }

  return {
    ...state,
    players: updatedPlayers,
    phase: summary.matchWinnerId ? 'MATCH_END' : 'ROUND_END',
    lastRoundSummary: summary,
    eventLog: [...state.eventLog, ...endEvents],
  };
}
