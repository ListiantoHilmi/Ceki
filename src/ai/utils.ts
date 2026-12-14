import {
  canDeclareCekiAfterDiscard,
  canDiscardCardInTurn1,
  Card,
  ClosingOption,
  findBestRegularPartition,
  GameState,
  getBigCardValue,
  getCardPointValue,
  getClosingOptions,
  getKolamTakeValidation,
  getRightPlayerIndex,
  MAX_KOLAM_DEPTH,
  Meld,
  Player,
  Rank,
} from '../engine';

export interface LegalKolamOption {
  targetIndex: number;
  depth: number;
  takenCards: Card[];
  bestMeld: Meld;
  allMelds: Meld[];
  allowsInstantClose: boolean;
  instantCloseOption: ClosingOption | null;
}

/**
 * Returns ONLY cards legally observable to `bot` (fair AI: no peeking at hidden hands or deck!).
 */
export function getObservableCards(state: GameState, bot: Player): Card[] {
  const seen: Card[] = [...bot.hand];
  for (const p of state.players) {
    for (const m of p.cardPointArea) {
      seen.push(...m.cards);
    }
  }
  for (const item of state.kolam) {
    if (!item.isFaceDown) {
      seen.push(item.card);
    }
  }
  if (state.isBomRevealed) {
    seen.push(state.bomIndicatorCard);
  }
  return seen;
}

export function getObservableCardIds(state: GameState, bot: Player): Set<string> {
  return new Set(getObservableCards(state, bot).map((c) => c.id));
}

/**
 * Enumerates all legal TAKE_KOLAM options within the top 7 unlocked cards.
 */
export function getLegalKolamOptions(state: GameState, bot: Player): LegalKolamOption[] {
  const playerIdx = state.players.findIndex((p) => p.id === bot.id);
  if (playerIdx === -1 || state.kolam.length === 0) return [];

  const topIdx = state.kolam.length - 1;
  const minIdx = Math.max(0, topIdx - MAX_KOLAM_DEPTH + 1);
  const options: LegalKolamOption[] = [];

  for (let idx = topIdx; idx >= minIdx; idx--) {
    if (state.kolam[idx].isLockedByBom) break; // BOM locks everything below it
    const val = getKolamTakeValidation(state, playerIdx, idx);
    if (!val.valid || val.meldOptions.length === 0) continue;

    let chosenMeld = val.meldOptions[0];
    let instantCloseOption: ClosingOption | null = null;

    // Check if any meld option lets the bot close on this exact turn
    for (const meld of val.meldOptions) {
      const usedIds = new Set(meld.cards.map((c) => c.id));
      const remHand = [...bot.hand, ...val.takenCards].filter(
        (c) => !usedIds.has(c.id)
      );
      const closeOpts = getClosingOptions(
        remHand,
        [...bot.cardPointArea, meld],
        true
      );
      if (closeOpts.length > 0) {
        chosenMeld = meld;
        instantCloseOption = pickBestClosingOption(closeOpts);
        break;
      }
    }

    options.push({
      targetIndex: idx,
      depth: val.depth,
      takenCards: val.takenCards,
      bestMeld: chosenMeld,
      allMelds: val.meldOptions,
      allowsInstantClose: instantCloseOption !== null,
      instantCloseOption,
    });
  }

  return options;
}

/**
 * Picks the closing option with the highest strategic value:
 * FULL_TRIS_300 > PURE_SERI_250 > highest closing bonus tier (A > J/Q/K > 2-10).
 */
export function pickBestClosingOption(options: ClosingOption[]): ClosingOption {
  const sorted = [...options].sort((a, b) => {
    const rankSpecial = (opt: ClosingOption) =>
      opt.specialWinType === 'FULL_TRIS_300'
        ? 3
        : opt.specialWinType === 'PURE_SERI_250'
          ? 2
          : 1;
    const diffSpecial = rankSpecial(b) - rankSpecial(a);
    if (diffSpecial !== 0) return diffSpecial;
    return getBigCardValue(b.closingCard.rank) - getBigCardValue(a.closingCard.rank);
  });
  return sorted[0];
}

function sameSeriTier(valA: number, valB: number): boolean {
  return (
    (valA >= 2 && valA <= 10 && valB >= 2 && valB <= 10) ||
    (valA >= 11 && valA <= 13 && valB >= 11 && valB <= 13)
  );
}

/**
 * Measures how much synergy a card has with the rest of `hand`
 * (same-rank pairs, adjacent or 1-gap same-suit connections within the same SERI tier,
 * and BOM wildcard value).
 */
export function computeCardSynergy(card: Card, hand: Card[]): number {
  if (card.isBom) return 100;

  let score = 0;
  for (const other of hand) {
    if (other.id === card.id) continue;
    if (other.isBom) continue;

    if (other.rank === card.rank) {
      score += card.rank === 'A' ? 28 : 18;
    }

    if (
      other.suit === card.suit &&
      card.rank !== 'A' &&
      other.rank !== 'A' &&
      sameSeriTier(card.numericValue, other.numericValue)
    ) {
      const diff = Math.abs(other.numericValue - card.numericValue);
      if (diff === 1) score += 20;
      else if (diff === 2) score += 9;
    }
  }

  return score;
}

/**
 * Estimates danger of discarding `card` when right neighbor (`nextPlayer`) is CEKI (or close).
 * Higher number = MORE DANGEROUS to discard. Uses strictly observable data.
 */
export function computeDiscardDanger(
  state: GameState,
  bot: Player,
  card: Card
): number {
  const botIdx = state.players.findIndex((p) => p.id === bot.id);
  const nextIdx = getRightPlayerIndex(botIdx, state.players.length);
  const nextPlayer = state.players[nextIdx];
  const seenIds = getObservableCardIds(state, bot);

  let danger = 0;

  // Discarding a revealed BOM is always terrible
  if (card.isBom) {
    danger += 500 + getBigCardValue(card.rank);
  }

  // If right neighbor is CEKI, analyze how live `card` is (how many connecting cards are still unseen)
  if (nextPlayer.isCeki) {
    // Base risk scales with card tier because a CEKI feed penalty is -50/-100/-150
    danger += 20;

    // Count how many same-rank cards are UNSEEN (potential TRIS/ACE_SET completion for nextPlayer)
    let unseenSameRank = 0;
    for (const suit of ['SPADE', 'HEART', 'DIAMOND', 'CLUB'] as const) {
      const id = `${card.rank}_${suit}`;
      if (!seenIds.has(id)) unseenSameRank++;
    }
    if (unseenSameRank >= 2) danger += card.rank === 'A' ? 35 : 22;
    else if (unseenSameRank === 1) danger += 6;
    // If all other same-rank cards are already visible (0 unseen), safe against TRIS!

    // Count how many adjacent same-suit cards in the same SERI tier are UNSEEN
    if (card.rank !== 'A') {
      let unseenAdj = 0;
      for (const delta of [-2, -1, 1, 2]) {
        const val = card.numericValue + delta;
        if (!sameSeriTier(card.numericValue, val)) continue;
        const rankStr = numericToRank(val);
        const id = `${rankStr}_${card.suit}`;
        if (!seenIds.has(id)) {
          unseenAdj += Math.abs(delta) === 1 ? 2 : 1;
        }
      }
      danger += unseenAdj * 6;
    }

    // If nextPlayer already dropped a meld in CP, cards extending their CP number SERI are extra risky
    for (const m of nextPlayer.cardPointArea) {
      if (m.type === 'SERI' && card.rank !== 'A') {
        const nonBom = m.cards.filter((c) => !c.isBom);
        if (
          nonBom.length > 0 &&
          nonBom[0].suit === card.suit &&
          sameSeriTier(nonBom[0].numericValue, card.numericValue)
        ) {
          const vals = nonBom.map((c) => c.numericValue);
          const minV = Math.min(...vals);
          const maxV = Math.max(...vals);
          if (card.numericValue === minV - 1 || card.numericValue === maxV + 1) {
            danger += 14;
          }
        }
      }
    }

    // Cards recently discarded by OTHER players without nextPlayer taking them are much safer!
    const recentSafeRanks = new Set(
      state.kolam.slice(-4).map((it) => it.card.rank)
    );
    if (recentSafeRanks.has(card.rank)) {
      danger -= 15;
    }
  }

  return danger;
}

function numericToRank(v: number): Rank {
  if (v === 11) return 'J';
  if (v === 12) return 'Q';
  if (v === 13) return 'K';
  return String(v) as Rank;
}

/**
 * Evaluates all candidate discards for CEKI readiness & remaining hand quality.
 */
export interface DiscardCandidateEval {
  card: Card;
  canCeki: boolean;
  unseenOuts: number;
  regularHandScore: number;
  synergy: number;
  danger: number;
}

/**
 * Returns the cards in `bot.hand` that are legally allowed to be discarded normally
 * (respecting the Putaran 1 no-duplicate-rank rule).
 */
export function getLegalNormalDiscardCards(state: GameState, bot: Player): Card[] {
  const legal = bot.hand.filter(
    (c) => canDiscardCardInTurn1(state, bot, c.id).allowed
  );
  return legal.length > 0 ? legal : [...bot.hand];
}

export function evaluateDiscardCandidates(
  state: GameState,
  bot: Player
): DiscardCandidateEval[] {
  const bomRank = state.isBomRevealed ? state.bomIndicatorCard.rank : null;
  const seenIds = getObservableCardIds(state, bot);
  const legalCards = getLegalNormalDiscardCards(state, bot);

  return legalCards.map((card) => {
    const remaining = bot.hand.filter((c) => c.id !== card.id);
    const cekiRes = canDeclareCekiAfterDiscard(
      bot.hand,
      card.id,
      bot.cardPointArea,
      bot.hasTakenFromKolam,
      bomRank
    );
    const unseenOuts = cekiRes.waitingCards.filter((w) => !seenIds.has(w.id)).length;
    const partition = findBestRegularPartition(remaining, bot.cardPointArea);
    const synergy = computeCardSynergy(card, bot.hand);
    const danger = computeDiscardDanger(state, bot, card);

    return {
      card,
      canCeki: cekiRes.canCeki,
      unseenOuts,
      regularHandScore: partition.netHandScore,
      synergy,
      danger,
    };
  });
}

/**
 * Estimates how many cards away `hand` is from a Pure Full-Tris (+300)
 * vs Pure Seri/Mixed (+250) win.
 * Because a pure hand has no SERI in CP, BOM cards do NOT act as wildcards here
 * (they only participate via their natural rank & suit).
 */
export function analyzePureSpecialPotential(hand: Card[]): {
  trisGroups: number;
  trisPairs: number;
  seriGroups: number;
  seriPairs: number;
  bomCount: number;
  estimatedCardsTo300: number;
  estimatedCardsTo250: number;
} {
  const bomCount = hand.filter((c) => c.isBom).length;

  // Natural rank grouping for TRIS / ACE_SET
  const byRank = new Map<Rank, Card[]>();
  for (const c of hand) {
    const arr = byRank.get(c.rank) ?? [];
    arr.push(c);
    byRank.set(c.rank, arr);
  }

  let trisGroups = 0;
  let trisPairs = 0;
  for (const [, cards] of byRank) {
    if (cards.length >= 3) trisGroups++;
    else if (cards.length === 2) trisPairs++;
  }

  // Natural suit grouping for SERI
  const bySuit = new Map<string, Card[]>();
  for (const c of hand) {
    if (c.rank === 'A') continue;
    const arr = bySuit.get(c.suit) ?? [];
    arr.push(c);
    bySuit.set(c.suit, arr);
  }

  let seriGroups = 0;
  let seriPairs = 0;
  for (const [, cards] of bySuit) {
    const sorted = [...cards].sort((a, b) => a.numericValue - b.numericValue);
    let run = 1;
    for (let i = 1; i < sorted.length; i++) {
      const diff = sorted[i].numericValue - sorted[i - 1].numericValue;
      if (diff === 1 && sameSeriTier(sorted[i].numericValue, sorted[i - 1].numericValue)) {
        run++;
      } else {
        if (run >= 3) seriGroups++;
        else if (run === 2) seriPairs++;
        run = 1;
      }
    }
    if (run >= 3) seriGroups++;
    else if (run === 2) seriPairs++;
  }

  const estimatedCardsTo300 =
    trisGroups >= 2
      ? 1
      : trisGroups === 1 && trisPairs >= 1
        ? 1
        : trisGroups === 1
          ? 2
          : trisPairs >= 2
            ? 2
            : 4;

  const totalGroups = trisGroups + seriGroups;
  const totalPairs = trisPairs + seriPairs;
  const estimatedCardsTo250 =
    totalGroups >= 2
      ? 1
      : totalGroups === 1 && totalPairs >= 1
        ? 1
        : totalGroups === 1
          ? 2
          : totalPairs >= 2
            ? 2
            : 4;

  return {
    trisGroups,
    trisPairs,
    seriGroups,
    seriPairs,
    bomCount,
    estimatedCardsTo300,
    estimatedCardsTo250,
  };
}

export function getCardRankPenaltyTier(card: Card): number {
  return getCardPointValue(card.rank);
}
