import { createCard, getBigCardValue, getCardPointValue, RANKS, SUITS } from './deck';
import { createMeld, hasSeriOrAceSet, validateMeld } from './melds';
import { Card, Meld, MeldType, Rank, SpecialWinType } from './types';

interface CandidateMeld {
  mask: number;
  indices: number[];
  type: MeldType;
  isValidSeri: boolean;
  isValidTris: boolean;
  usesBom: boolean;
  points: number;
}

export interface RegularPartitionResult {
  melds: Meld[];
  deadwood: Card[];
  hasSeri: boolean;
  netHandScore: number;
  handMeldPoints: number;
  deadwoodPenalty: number;
  unusedBomPenalty: number;
}

export interface ClosingOption {
  closingCard: Card;
  melds: Meld[];
  specialWinType: SpecialWinType | null;
}

function combineIndices(arr: number[], k: number): number[][] {
  if (k === 0) return [[]];
  if (k > arr.length) return [];
  const out: number[][] = [];
  const cur: number[] = [];
  const dfs = (start: number) => {
    if (cur.length === k) {
      out.push([...cur]);
      return;
    }
    for (let i = start; i <= arr.length - (k - cur.length); i++) {
      cur.push(arr[i]);
      dfs(i + 1);
      cur.pop();
    }
  };
  dfs(0);
  return out;
}

function getSeriGroupKey(card: Card): string {
  const tier = card.numericValue >= 11 ? 'FACE' : 'NUM';
  return `${card.suit}_${tier}`;
}

function sameSeriTier(valA: number, valB: number): boolean {
  return (
    (valA >= 2 && valA <= 10 && valB >= 2 && valB <= 10) ||
    (valA >= 11 && valA <= 13 && valB >= 11 && valB <= 13)
  );
}

/**
 * Generates candidate melds from `cards`.
 * When `includeWildcardMelds === true`, generates BOTH natural melds (`usesBom: false`)
 * AND BOM-wildcard melds (`usesBom: true`). Note that a meld of BOM cards that ALSO works
 * naturally (e.g. 2C-3C(BOM)-4C or 7S-7H-7D) is marked `usesBom: false` when natural!
 */
function generateCandidateMelds(
  cards: Card[],
  includeWildcardMelds: boolean,
  maxNumSeriSize = 5
): CandidateMeld[] {
  const n = cards.length;
  const candidates: CandidateMeld[] = [];
  const byMask = new Map<number, CandidateMeld>();

  const registerCandidate = (indices: number[], allowWild: boolean) => {
    let mask = 0;
    for (const idx of indices) mask |= 1 << idx;

    const subset = indices.map((i) => cards[i]);
    // First check if this exact subset is valid NATURALLY (without wildcard substitution)
    const naturalRes = validateMeld(subset, false);
    const res = naturalRes.isValid
      ? naturalRes
      : allowWild
        ? validateMeld(subset, true)
        : naturalRes;

    if (!res.isValid || !res.primaryType) return;

    const existing = byMask.get(mask);
    if (existing) {
      // Prefer the non-wildcard (natural) interpretation if the same mask appears twice
      if (existing.usesBom && !res.usesBom) {
        existing.usesBom = false;
        existing.type = res.primaryType;
        existing.isValidSeri = res.isValidSeri;
        existing.isValidTris = res.isValidTris;
      }
      return;
    }

    let points = 0;
    for (const c of subset) points += getCardPointValue(c.rank);

    const cand: CandidateMeld = {
      mask,
      indices,
      type: res.primaryType,
      isValidSeri: res.isValidSeri,
      isValidTris: res.isValidTris,
      usesBom: res.usesBom,
      points,
    };
    byMask.set(mask, cand);
    candidates.push(cand);
  };

  // Pass A: Natural melds (using every card's actual rank & suit, including BOM cards naturally!)
  const naturalByRank = new Map<Rank, number[]>();
  const naturalBySeriGroup = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const c = cards[i];
    const rl = naturalByRank.get(c.rank) ?? [];
    rl.push(i);
    naturalByRank.set(c.rank, rl);
    if (c.rank !== 'A') {
      const gk = getSeriGroupKey(c);
      const sl = naturalBySeriGroup.get(gk) ?? [];
      sl.push(i);
      naturalBySeriGroup.set(gk, sl);
    }
  }

  for (const [, rIndices] of naturalByRank) {
    for (const size of [3, 4]) {
      if (rIndices.length >= size) {
        for (const combo of combineIndices(rIndices, size)) {
          registerCandidate(combo, false);
        }
      }
    }
  }

  for (const [groupKey, sIndices] of naturalBySeriGroup) {
    const maxLen = groupKey.endsWith('_FACE') ? 3 : maxNumSeriSize;
    const sorted = [...sIndices].sort(
      (a, b) => cards[a].numericValue - cards[b].numericValue
    );
    for (let start = 0; start < sorted.length; start++) {
      for (let len = 3; len <= maxLen && start + len <= sorted.length; len++) {
        const slice = sorted.slice(start, start + len);
        const span =
          cards[slice[slice.length - 1]].numericValue -
          cards[slice[0]].numericValue +
          1;
        if (span === len) {
          registerCandidate(slice, false);
        }
      }
    }
  }

  if (!includeWildcardMelds) {
    return candidates;
  }

  // Pass B: Wildcard melds (using active BOM cards as wildcards)
  const wildIndices: number[] = [];
  const nonWildByRank = new Map<Rank, number[]>();
  const nonWildBySeriGroup = new Map<string, number[]>();

  for (let i = 0; i < n; i++) {
    const c = cards[i];
    if (c.isBom) {
      wildIndices.push(i);
    } else {
      const rl = nonWildByRank.get(c.rank) ?? [];
      rl.push(i);
      nonWildByRank.set(c.rank, rl);
      if (c.rank !== 'A') {
        const gk = getSeriGroupKey(c);
        const sl = nonWildBySeriGroup.get(gk) ?? [];
        sl.push(i);
        nonWildBySeriGroup.set(gk, sl);
      }
    }
  }

  if (wildIndices.length === 0) {
    return candidates;
  }

  // 1. All-BOM melds (size 3 or 4)
  for (const size of [3, 4]) {
    if (wildIndices.length >= size) {
      for (const combo of combineIndices(wildIndices, size)) {
        registerCandidate(combo, true);
      }
    }
  }

  // 2. Wildcard TRIS / ACE_SET
  for (const [, rankIndices] of nonWildByRank) {
    for (let nonWildCount = 1; nonWildCount <= Math.min(3, rankIndices.length); nonWildCount++) {
      const nonWildCombos = combineIndices(rankIndices, nonWildCount);
      for (const totalSize of [3, 4]) {
        const neededWilds = totalSize - nonWildCount;
        if (neededWilds <= 0 || neededWilds > wildIndices.length) continue;
        const wildCombos = combineIndices(wildIndices, neededWilds);
        for (const nb of nonWildCombos) {
          for (const bm of wildCombos) {
            registerCandidate([...nb, ...bm], true);
          }
        }
      }
    }
  }

  // 3. Wildcard SERI per suit & tier (Numbers 2..10 up to maxNumSeriSize; Face J..K strictly size 3)
  for (const [groupKey, suitIndices] of nonWildBySeriGroup) {
    const maxMeldSize = groupKey.endsWith('_FACE') ? 3 : maxNumSeriSize;
    const sorted = [...suitIndices].sort(
      (a, b) => cards[a].numericValue - cards[b].numericValue
    );
    for (
      let nonWildCount = 1;
      nonWildCount <= Math.min(maxMeldSize - 1, sorted.length);
      nonWildCount++
    ) {
      const nonWildCombos = combineIndices(sorted, nonWildCount);
      for (const nb of nonWildCombos) {
        const minVal = cards[nb[0]].numericValue;
        const maxVal = cards[nb[nb.length - 1]].numericValue;
        const span = maxVal - minVal + 1;
        if (span > maxMeldSize) continue;

        const minWildsNeeded = Math.max(1, span - nonWildCount);
        for (let totalSize = Math.max(3, span); totalSize <= maxMeldSize; totalSize++) {
          const neededWilds = totalSize - nonWildCount;
          if (neededWilds < minWildsNeeded || neededWilds > wildIndices.length) continue;
          const wildCombos = combineIndices(wildIndices, neededWilds);
          for (const bm of wildCombos) {
            registerCandidate([...nb, ...bm], true);
          }
        }
      }
    }
  }

  return candidates;
}

/**
 * Returns true if `cards` contains at least one natural SERI or ACE_SET
 * (without needing BOM wildcard substitution).
 */
export function hasNaturalSeriInCards(cards: Card[]): boolean {
  if (cards.length < 3) return false;
  const naturals = generateCandidateMelds(cards, false);
  return naturals.some((c) => c.isValidSeri && !c.usesBom);
}

function buildCardIndexTable(n: number, candidates: CandidateMeld[]): CandidateMeld[][] {
  const byCard: CandidateMeld[][] = Array.from({ length: n }, () => []);
  for (const cand of candidates) {
    for (const idx of cand.indices) {
      byCard[idx].push(cand);
    }
  }
  return byCard;
}

function materializeMelds(
  cards: Card[],
  chosen: CandidateMeld[],
  mode: 'FULL_TRIS' | 'REQUIRE_SERI' | 'ANY',
  cpHasSeri: boolean
): Meld[] {
  let needsSeri = mode === 'REQUIRE_SERI' && !cpHasSeri;
  return chosen.map((c, idx) => {
    let meldType = c.type;
    if (mode === 'FULL_TRIS' && c.type !== 'ACE_SET') {
      meldType = 'TRIS';
    } else if (needsSeri && c.isValidSeri && !c.usesBom) {
      if (meldType === 'TRIS') meldType = 'SERI';
      needsSeri = false;
    }
    return createMeld(
      c.indices.map((i) => cards[i]),
      meldType,
      String(idx),
      c.usesBom
    );
  });
}

/**
 * Exact search for a complete partition of `cards` (0 deadwood).
 * Rule: Any BOM wildcard meld (`usesBom: true`) is legal iff the player has at least one
 * natural SERI or ACE_SET (either in `CP` via `cpHasSeri`, OR inside `cards` itself!).
 */
export function findCompletePartition(
  cards: Card[],
  mode: 'FULL_TRIS' | 'REQUIRE_SERI' | 'ANY' = 'ANY',
  cpHasSeri = false
): Meld[] | null {
  if (cards.length === 0) {
    if (mode === 'REQUIRE_SERI' && !cpHasSeri) return null;
    return [];
  }
  if (cards.length < 3 || cards.length > 22) return null;

  const hasAnyNaturalSeri = cpHasSeri || hasNaturalSeriInCards(cards);
  const allCandidates = generateCandidateMelds(cards, hasAnyNaturalSeri);
  const candidates =
    mode === 'FULL_TRIS'
      ? allCandidates.filter((c) => c.isValidTris)
      : allCandidates;

  const byCard = buildCardIndexTable(cards.length, candidates);
  for (let i = 0; i < cards.length; i++) {
    if (byCard[i].length === 0) return null;
  }

  const fullMask = (1 << cards.length) - 1;
  const memo = new Map<number, CandidateMeld[] | null>();

  const dfs = (
    remMask: number,
    hasNaturalSeri: boolean,
    usedWildcard: boolean
  ): CandidateMeld[] | null => {
    if (remMask === 0) {
      if (usedWildcard && !hasNaturalSeri) return null;
      if (mode === 'REQUIRE_SERI' && !hasNaturalSeri) return null;
      return [];
    }

    const key =
      (remMask << 2) | ((hasNaturalSeri ? 1 : 0) << 1) | (usedWildcard ? 1 : 0);
    if (memo.has(key)) return memo.get(key)!;

    const lsb = remMask & -remMask;
    const firstIdx = Math.clz32(lsb) ^ 31;

    for (const cand of byCard[firstIdx]) {
      if ((cand.mask & remMask) === cand.mask) {
        const nextNatSeri = hasNaturalSeri || (cand.isValidSeri && !cand.usesBom);
        const nextUsedWild = usedWildcard || cand.usesBom;
        const sub = dfs(remMask ^ cand.mask, nextNatSeri, nextUsedWild);
        if (sub !== null) {
          const res = [cand, ...sub];
          memo.set(key, res);
          return res;
        }
      }
    }

    memo.set(key, null);
    return null;
  };

  const chosen = dfs(fullMask, cpHasSeri, false);
  if (!chosen) return null;

  return materializeMelds(cards, chosen, mode, cpHasSeri);
}

/**
 * Finds the optimal partition of `hand` (given `cpMelds`) that maximizes regular Ceki score.
 * Rule:
 * - Regular meld points AND BOM wildcard usage require at least one natural SERI or ACE_SET,
 *   which may be EITHER in `cpMelds` OR inside `hand` itself!
 */
export function findBestRegularPartition(
  hand: Card[],
  cpMelds: Meld[]
): RegularPartitionResult {
  const cpHasSeri = hasSeriOrAceSet(cpMelds);
  const cpPoints = cpMelds.reduce(
    (sum, m) => sum + m.cards.reduce((s, c) => s + getCardPointValue(c.rank), 0),
    0
  );

  const calcDeadwoodStats = (deadwoodCards: Card[]) => {
    let deadwoodPenalty = 0;
    let unusedBomPenalty = 0;
    for (const c of deadwoodCards) {
      if (c.isBom) unusedBomPenalty -= getBigCardValue(c.rank);
      else deadwoodPenalty -= getCardPointValue(c.rank);
    }
    return { deadwoodPenalty, unusedBomPenalty };
  };

  const baselineStats = calcDeadwoodStats(hand);
  const baselineResult: RegularPartitionResult = {
    melds: [],
    deadwood: [...hand],
    hasSeri: cpHasSeri,
    netHandScore: cpHasSeri
      ? cpPoints + baselineStats.deadwoodPenalty + baselineStats.unusedBomPenalty
      : baselineStats.deadwoodPenalty + baselineStats.unusedBomPenalty,
    handMeldPoints: 0,
    deadwoodPenalty: baselineStats.deadwoodPenalty,
    unusedBomPenalty: baselineStats.unusedBomPenalty,
  };

  if (hand.length < 3) return baselineResult;
  if (hand.length > 16) {
    return greedyFallbackPartition(hand, cpHasSeri, cpPoints);
  }

  // Fast exact exit: if neither CP nor hand has a natural SERI/ACE_SET, no hand meld can score!
  if (!cpHasSeri && !hasNaturalSeriInCards(hand)) {
    return baselineResult;
  }

  // Generate BOTH natural melds and BOM-wildcard melds; DP enforces `hasNaturalSeri === true`!
  const candidates = generateCandidateMelds(hand, true);
  if (candidates.length === 0) return baselineResult;

  const n = hand.length;
  const byCard = buildCardIndexTable(n, candidates);

  interface MemoEntry {
    score: number;
    chosen: CandidateMeld[];
    hasNaturalSeri: boolean;
  }

  const memo = new Map<number, MemoEntry>();
  const penalties = hand.map((c) =>
    c.isBom ? -getBigCardValue(c.rank) : -getCardPointValue(c.rank)
  );

  const dfs = (remMask: number, hasNaturalSeri: boolean): MemoEntry => {
    if (remMask === 0) {
      if (!hasNaturalSeri) {
        return { score: -Infinity, chosen: [], hasNaturalSeri: false };
      }
      return { score: 0, chosen: [], hasNaturalSeri: true };
    }

    const key = (remMask << 1) | (hasNaturalSeri ? 1 : 0);
    const cached = memo.get(key);
    if (cached) return cached;

    const lsb = remMask & -remMask;
    const firstIdx = Math.clz32(lsb) ^ 31;

    // Option 1: Leave firstIdx as deadwood
    const subDead = dfs(remMask ^ lsb, hasNaturalSeri);
    let best: MemoEntry = {
      score: subDead.score === -Infinity ? -Infinity : subDead.score + penalties[firstIdx],
      chosen: subDead.chosen,
      hasNaturalSeri: subDead.hasNaturalSeri,
    };

    // Option 2: Cover firstIdx with a candidate meld
    for (const cand of byCard[firstIdx]) {
      if ((cand.mask & remMask) === cand.mask) {
        const nextNatSeri = hasNaturalSeri || (cand.isValidSeri && !cand.usesBom);
        const sub = dfs(remMask ^ cand.mask, nextNatSeri);
        if (sub.score !== -Infinity) {
          const candScore = cand.points + sub.score;
          if (candScore > best.score) {
            best = {
              score: candScore,
              chosen: [cand, ...sub.chosen],
              hasNaturalSeri: sub.hasNaturalSeri,
            };
          }
        }
      }
    }

    memo.set(key, best);
    return best;
  };

  const fullMask = (1 << n) - 1;
  const best = dfs(fullMask, cpHasSeri);

  if (best.score === -Infinity || !best.hasNaturalSeri) return baselineResult;

  const usedIndices = new Set<number>();
  for (const c of best.chosen) {
    for (const i of c.indices) usedIndices.add(i);
  }
  const melds = materializeMelds(hand, best.chosen, 'REQUIRE_SERI', cpHasSeri);
  const deadwood = hand.filter((_, idx) => !usedIndices.has(idx));
  const dwStats = calcDeadwoodStats(deadwood);
  const handMeldPoints = melds.reduce(
    (sum, m) => sum + m.cards.reduce((s, c) => s + getCardPointValue(c.rank), 0),
    0
  );

  return {
    melds,
    deadwood,
    hasSeri: true,
    netHandScore: cpPoints + handMeldPoints + dwStats.deadwoodPenalty + dwStats.unusedBomPenalty,
    handMeldPoints,
    deadwoodPenalty: dwStats.deadwoodPenalty,
    unusedBomPenalty: dwStats.unusedBomPenalty,
  };
}

function greedyFallbackPartition(
  hand: Card[],
  cpHasSeri: boolean,
  cpPoints: number
): RegularPartitionResult {
  let remaining = [...hand];
  const melds: Meld[] = [];
  let hasNaturalSeri = cpHasSeri;

  while (remaining.length >= 3) {
    // Only allow wildcard melds once we already have a natural SERI
    const cands = generateCandidateMelds(remaining, hasNaturalSeri).sort((a, b) => {
      if (!hasNaturalSeri) {
        const aNat = a.isValidSeri && !a.usesBom ? 1 : 0;
        const bNat = b.isValidSeri && !b.usesBom ? 1 : 0;
        if (aNat !== bNat) return bNat - aNat;
      }
      return b.points - a.points;
    });
    if (cands.length === 0) break;
    const pick = cands[0];
    const usedSet = new Set(pick.indices);
    melds.push(
      createMeld(
        pick.indices.map((i) => remaining[i]),
        pick.type,
        String(melds.length),
        pick.usesBom
      )
    );
    if (pick.isValidSeri && !pick.usesBom) hasNaturalSeri = true;
    remaining = remaining.filter((_, i) => !usedSet.has(i));
  }

  if (!hasNaturalSeri) {
    let deadwoodPenalty = 0;
    let unusedBomPenalty = 0;
    for (const c of hand) {
      if (c.isBom) unusedBomPenalty -= getBigCardValue(c.rank);
      else deadwoodPenalty -= getCardPointValue(c.rank);
    }
    return {
      melds: [],
      deadwood: [...hand],
      hasSeri: false,
      netHandScore: deadwoodPenalty + unusedBomPenalty,
      handMeldPoints: 0,
      deadwoodPenalty,
      unusedBomPenalty,
    };
  }

  let deadwoodPenalty = 0;
  let unusedBomPenalty = 0;
  for (const c of remaining) {
    if (c.isBom) unusedBomPenalty -= getBigCardValue(c.rank);
    else deadwoodPenalty -= getCardPointValue(c.rank);
  }
  const handMeldPoints = melds.reduce(
    (sum, m) => sum + m.cards.reduce((s, c) => s + getCardPointValue(c.rank), 0),
    0
  );

  return {
    melds,
    deadwood: remaining,
    hasSeri: true,
    netHandScore: cpPoints + handMeldPoints + deadwoodPenalty + unusedBomPenalty,
    handMeldPoints,
    deadwoodPenalty,
    unusedBomPenalty,
  };
}

/**
 * Returns all legal closing options during TURN_DISCARD.
 * BOM wildcard melds are allowed iff the player has at least one natural SERI / ACE_SET
 * (either in CP or in the remaining hand melds!).
 */
export function getClosingOptions(
  hand: Card[],
  cpMelds: Meld[],
  hasTakenFromKolam: boolean
): ClosingOption[] {
  const n = hand.length;
  if (n === 0 || n > 22) return [];

  const cpHasSeri = hasSeriOrAceSet(cpMelds);
  const cpAllTrisOrAce = cpMelds.every((m) => m.type === 'TRIS' || m.type === 'ACE_SET');

  if (n === 1) {
    if (cpMelds.length === 0) return [];
    if (!hasTakenFromKolam) {
      if (cpAllTrisOrAce) {
        return [{ closingCard: hand[0], melds: [], specialWinType: 'FULL_TRIS_300' }];
      }
      if (cpHasSeri) {
        return [{ closingCard: hand[0], melds: [], specialWinType: 'PURE_SERI_250' }];
      }
      return [];
    }
    if (cpHasSeri) {
      return [{ closingCard: hand[0], melds: [], specialWinType: null }];
    }
    return [];
  }

  if (n - 1 < 3) return [];

  const hasAnyNaturalSeri = cpHasSeri || hasNaturalSeriInCards(hand);
  const allCandidates = generateCandidateMelds(hand, hasAnyNaturalSeri);
  if (allCandidates.length === 0) return [];

  const allByCard = buildCardIndexTable(n, allCandidates);
  const trisCandidates = allCandidates.filter((c) => c.isValidTris);
  const trisByCard = buildCardIndexTable(n, trisCandidates);

  const fullMask = (1 << n) - 1;
  const memoAll = new Map<number, CandidateMeld[] | null>();
  const memoTris = new Map<number, CandidateMeld[] | null>();

  const dfsAny = (
    remMask: number,
    hasNaturalSeri: boolean,
    usedWildcard: boolean,
    byCard: CandidateMeld[][],
    memo: Map<number, CandidateMeld[] | null>,
    requireSeri: boolean
  ): CandidateMeld[] | null => {
    if (remMask === 0) {
      if (usedWildcard && !hasNaturalSeri) return null;
      if (requireSeri && !hasNaturalSeri) return null;
      return [];
    }
    const key =
      (remMask << 2) | ((hasNaturalSeri ? 1 : 0) << 1) | (usedWildcard ? 1 : 0);
    if (memo.has(key)) return memo.get(key)!;

    const lsb = remMask & -remMask;
    const firstIdx = Math.clz32(lsb) ^ 31;

    for (const cand of byCard[firstIdx]) {
      if ((cand.mask & remMask) === cand.mask) {
        const sub = dfsAny(
          remMask ^ cand.mask,
          hasNaturalSeri || (cand.isValidSeri && !cand.usesBom),
          usedWildcard || cand.usesBom,
          byCard,
          memo,
          requireSeri
        );
        if (sub !== null) {
          const res = [cand, ...sub];
          memo.set(key, res);
          return res;
        }
      }
    }

    memo.set(key, null);
    return null;
  };

  const options: ClosingOption[] = [];

  for (let i = 0; i < n; i++) {
    const restMask = fullMask ^ (1 << i);
    const closingCard = hand[i];

    if (!hasTakenFromKolam) {
      if (cpAllTrisOrAce) {
        const chosenTris = dfsAny(restMask, cpHasSeri, false, trisByCard, memoTris, false);
        if (chosenTris !== null && (chosenTris.length > 0 || cpMelds.length > 0)) {
          options.push({
            closingCard,
            melds: materializeMelds(hand, chosenTris, 'FULL_TRIS', cpHasSeri),
            specialWinType: 'FULL_TRIS_300',
          });
          continue;
        }
      }
      const chosenSeri = dfsAny(restMask, cpHasSeri, false, allByCard, memoAll, true);
      if (chosenSeri !== null && (chosenSeri.length > 0 || cpMelds.length > 0)) {
        options.push({
          closingCard,
          melds: materializeMelds(hand, chosenSeri, 'REQUIRE_SERI', cpHasSeri),
          specialWinType: 'PURE_SERI_250',
        });
      }
    } else {
      const chosenReg = dfsAny(restMask, cpHasSeri, false, allByCard, memoAll, true);
      if (chosenReg !== null && (chosenReg.length > 0 || cpMelds.length > 0)) {
        options.push({
          closingCard,
          melds: materializeMelds(hand, chosenReg, 'REQUIRE_SERI', cpHasSeri),
          specialWinType: null,
        });
      }
    }
  }

  return options;
}

export function canCloseWithCard(
  hand: Card[],
  closingCardId: string,
  cpMelds: Meld[],
  hasTakenFromKolam: boolean
): ClosingOption | null {
  const options = getClosingOptions(hand, cpMelds, hasTakenFromKolam);
  return options.find((o) => o.closingCard.id === closingCardId) ?? null;
}

/**
 * Exact, ultra-fast CEKI waiting card finder using a single shared-memo 1-skip bitmask DP.
 * Natural SERI / ACE_SET either in CP OR in hand unlocks BOM wildcard melds.
 */
export function getCekiWaitingCards(
  remainingHand: Card[],
  cpMelds: Meld[],
  hasTakenFromKolam: boolean,
  bomRankIfRevealed: Rank | null
): Card[] {
  const n = remainingHand.length;
  if (n > 20) return [];

  const ownedIds = new Set<string>();
  for (const c of remainingHand) ownedIds.add(c.id);
  for (const m of cpMelds) {
    for (const c of m.cards) ownedIds.add(c.id);
  }

  const cpHasSeri = hasSeriOrAceSet(cpMelds);
  const handHasNatSeri = n >= 3 && hasNaturalSeriInCards(remainingHand);
  const allowWildOnRemHand = cpHasSeri || handHasNatSeri;
  const cpAllTrisOrAce = cpMelds.every((m) => m.type === 'TRIS' || m.type === 'ACE_SET');

  const allCandidates =
    n >= 3 ? generateCandidateMelds(remainingHand, allowWildOnRemHand) : [];
  const allByCard = buildCardIndexTable(n, allCandidates);
  const trisCandidates = allCandidates.filter((c) => c.isValidTris);
  const trisByCard = buildCardIndexTable(n, trisCandidates);

  const fullMask = (1 << n) - 1;

  // For SERI/Regular path: valid iff skipsLeft === 0 && hasNaturalSeri
  const memoSeri = new Map<number, boolean>();
  const canPartitionSeri = (
    remMask: number,
    hasNaturalSeri: boolean,
    skipsLeft: 0 | 1
  ): boolean => {
    if (remMask === 0) {
      return skipsLeft === 0 && hasNaturalSeri;
    }
    const key = (remMask << 2) | ((hasNaturalSeri ? 1 : 0) << 1) | skipsLeft;
    const cached = memoSeri.get(key);
    if (cached !== undefined) return cached;

    const lsb = remMask & -remMask;
    const firstIdx = Math.clz32(lsb) ^ 31;

    for (const cand of allByCard[firstIdx]) {
      if ((cand.mask & remMask) === cand.mask) {
        const nextNat = hasNaturalSeri || (cand.isValidSeri && !cand.usesBom);
        if (canPartitionSeri(remMask ^ cand.mask, nextNat, skipsLeft)) {
          memoSeri.set(key, true);
          return true;
        }
      }
    }

    if (skipsLeft === 1) {
      if (canPartitionSeri(remMask ^ lsb, hasNaturalSeri, 0)) {
        memoSeri.set(key, true);
        return true;
      }
    }

    memoSeri.set(key, false);
    return false;
  };

  // For FULL_TRIS path: valid iff skipsLeft === 0 && (!usedWildcard || hasNaturalSeri)
  const memoTris = new Map<number, boolean>();
  const canPartitionTris = (
    remMask: number,
    hasNaturalSeri: boolean,
    usedWildcard: boolean,
    skipsLeft: 0 | 1
  ): boolean => {
    if (remMask === 0) {
      return skipsLeft === 0 && (!usedWildcard || hasNaturalSeri);
    }
    const key =
      (remMask << 3) |
      ((hasNaturalSeri ? 1 : 0) << 2) |
      ((usedWildcard ? 1 : 0) << 1) |
      skipsLeft;
    const cached = memoTris.get(key);
    if (cached !== undefined) return cached;

    const lsb = remMask & -remMask;
    const firstIdx = Math.clz32(lsb) ^ 31;

    for (const cand of trisByCard[firstIdx]) {
      if ((cand.mask & remMask) === cand.mask) {
        const nextNat = hasNaturalSeri || (cand.isValidSeri && !cand.usesBom);
        const nextWild = usedWildcard || cand.usesBom;
        if (canPartitionTris(remMask ^ cand.mask, nextNat, nextWild, skipsLeft)) {
          memoTris.set(key, true);
          return true;
        }
      }
    }

    if (skipsLeft === 1) {
      if (canPartitionTris(remMask ^ lsb, hasNaturalSeri, usedWildcard, 0)) {
        memoTris.set(key, true);
        return true;
      }
    }

    memoTris.set(key, false);
    return false;
  };

  // Case A: remainingHand ALREADY partitions completely (0 skips) -> ANY unowned card closes!
  const alreadyComplete =
    (n > 0 || cpMelds.length > 0) &&
    ((!hasTakenFromKolam && cpAllTrisOrAce && canPartitionTris(fullMask, cpHasSeri, false, 0)) ||
      canPartitionSeri(fullMask, cpHasSeri, 0));

  if (alreadyComplete) {
    const allUnowned: Card[] = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const id = `${rank}_${suit}`;
        if (!ownedIds.has(id)) {
          allUnowned.push(createCard(suit, rank, bomRankIfRevealed === rank));
        }
      }
    }
    return allUnowned;
  }

  if (n < 3) return [];

  const relevantIds = new Set<string>();
  const wildIndices: number[] = [];
  const rankMap = new Map<Rank, number[]>();
  const suitMap = new Map<string, number[]>();

  for (let i = 0; i < n; i++) {
    const c = remainingHand[i];
    if (c.isBom) {
      wildIndices.push(i);
    }
    // Always index natural rank & suit too (so natural melds with BOM cards work)
    const rl = rankMap.get(c.rank) ?? [];
    rl.push(i);
    rankMap.set(c.rank, rl);
    if (c.rank !== 'A') {
      const gKey = getSeriGroupKey(c);
      const sl = suitMap.get(gKey) ?? [];
      sl.push(i);
      suitMap.set(gKey, sl);
    }

    for (const s of SUITS) {
      const id = `${c.rank}_${s}`;
      if (!ownedIds.has(id)) relevantIds.add(id);
    }
    if (c.rank !== 'A') {
      for (const r of RANKS) {
        if (r === 'A') continue;
        const probe = createCard(c.suit, r, bomRankIfRevealed === r);
        if (
          sameSeriTier(probe.numericValue, c.numericValue) &&
          Math.abs(probe.numericValue - c.numericValue) <= 2 &&
          !ownedIds.has(probe.id)
        ) {
          relevantIds.add(probe.id);
        }
      }
    }
  }
  if (allowWildOnRemHand && bomRankIfRevealed) {
    for (const s of SUITS) {
      const id = `${bomRankIfRevealed}_${s}`;
      if (!ownedIds.has(id)) relevantIds.add(id);
    }
  }

  const waitingCards: Card[] = [];

  for (const id of relevantIds) {
    const [rank, suit] = id.split('_') as [Rank, typeof SUITS[number]];
    const probe = createCard(suit, rank, bomRankIfRevealed === rank);

    const partnerSubsets = findPartnerSubsetsForProbe(
      probe,
      remainingHand,
      allowWildOnRemHand ? wildIndices : [],
      rankMap,
      suitMap,
      allowWildOnRemHand
    );

    let wins = false;
    for (const sub of partnerSubsets) {
      const remMask = fullMask ^ sub.mask;
      if (remMask === 0) continue;

      const subNatSeri = sub.isValidSeri && !sub.usesBom;

      if (
        !hasTakenFromKolam &&
        cpAllTrisOrAce &&
        sub.isValidTris &&
        canPartitionTris(remMask, cpHasSeri || subNatSeri, sub.usesBom, 1)
      ) {
        wins = true;
        break;
      }

      if (canPartitionSeri(remMask, cpHasSeri || subNatSeri, 1)) {
        wins = true;
        break;
      }
    }

    if (wins) {
      waitingCards.push(probe);
    }
  }

  return waitingCards;
}

interface ProbePartnerSubset {
  mask: number;
  isValidSeri: boolean;
  isValidTris: boolean;
  usesBom: boolean;
}

function findPartnerSubsetsForProbe(
  probe: Card,
  hand: Card[],
  wildIndices: number[],
  rankMap: Map<Rank, number[]>,
  suitMap: Map<string, number[]>,
  allowBomWildcard: boolean
): ProbePartnerSubset[] {
  const out: ProbePartnerSubset[] = [];
  const byMask = new Map<number, ProbePartnerSubset>();

  const trySubset = (indices: number[]) => {
    let mask = 0;
    for (const idx of indices) {
      const bit = 1 << idx;
      if ((mask & bit) !== 0) return; // duplicate index
      mask |= bit;
    }
    const cards = [probe, ...indices.map((i) => hand[i])];
    const natV = validateMeld(cards, false);
    const v = natV.isValid
      ? natV
      : allowBomWildcard
        ? validateMeld(cards, true)
        : natV;
    if (!v.isValid) return;

    const existing = byMask.get(mask);
    if (existing) {
      if (existing.usesBom && !v.usesBom) {
        existing.usesBom = false;
        existing.isValidSeri = v.isValidSeri;
        existing.isValidTris = v.isValidTris;
      }
      return;
    }
    const entry: ProbePartnerSubset = {
      mask,
      isValidSeri: v.isValidSeri,
      isValidTris: v.isValidTris,
      usesBom: v.usesBom,
    };
    byMask.set(mask, entry);
    out.push(entry);
  };

  if (allowBomWildcard && probe.isBom) {
    for (const k of [2, 3]) {
      for (const combo of combineIndices(wildIndices, k)) trySubset(combo);
    }
    for (const [, rList] of rankMap) {
      for (let rCount = 1; rCount <= Math.min(3, rList.length); rCount++) {
        const rCombos = combineIndices(rList, rCount);
        for (const totalPartner of [2, 3]) {
          const needB = totalPartner - rCount;
          if (needB < 0 || needB > wildIndices.length) continue;
          const bCombos = combineIndices(wildIndices, needB);
          for (const rc of rCombos) {
            for (const bc of bCombos) trySubset([...rc, ...bc]);
          }
        }
      }
    }
    for (const [gKey, sList] of suitMap) {
      const maxMeldSize = gKey.endsWith('_FACE') ? 3 : 5;
      const sorted = [...sList].sort((a, b) => hand[a].numericValue - hand[b].numericValue);
      for (let sCount = 1; sCount <= Math.min(maxMeldSize - 1, sorted.length); sCount++) {
        const sCombos = combineIndices(sorted, sCount);
        for (const sc of sCombos) {
          const span = hand[sc[sc.length - 1]].numericValue - hand[sc[0]].numericValue + 1;
          if (span > maxMeldSize) continue;
          for (let totalPartner = 2; totalPartner <= maxMeldSize - 1; totalPartner++) {
            const needB = totalPartner - sCount;
            if (needB < 0 || needB > wildIndices.length) continue;
            const bCombos = combineIndices(wildIndices, needB);
            for (const bc of bCombos) trySubset([...sc, ...bc]);
          }
        }
      }
    }
    return out;
  }

  // Non-BOM probe:
  const sameRank = rankMap.get(probe.rank) ?? [];
  for (let rCount = 0; rCount <= Math.min(3, sameRank.length); rCount++) {
    const rCombos = combineIndices(sameRank, rCount);
    for (const totalPartner of [2, 3]) {
      const needB = totalPartner - rCount;
      if (needB < 0 || needB > wildIndices.length) continue;
      const bCombos = combineIndices(wildIndices, needB);
      for (const rc of rCombos) {
        for (const bc of bCombos) trySubset([...rc, ...bc]);
      }
    }
  }

  if (probe.rank !== 'A') {
    const gKey = getSeriGroupKey(probe);
    const maxMeldSize = gKey.endsWith('_FACE') ? 3 : 5;
    const nearbySuit = (suitMap.get(gKey) ?? []).filter(
      (idx) => Math.abs(hand[idx].numericValue - probe.numericValue) <= maxMeldSize - 1
    );
    for (let sCount = 1; sCount <= Math.min(maxMeldSize - 1, nearbySuit.length); sCount++) {
      const sCombos = combineIndices(nearbySuit, sCount);
      for (const sc of sCombos) {
        let minV = probe.numericValue;
        let maxV = probe.numericValue;
        for (const idx of sc) {
          const v = hand[idx].numericValue;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        const span = maxV - minV + 1;
        if (span > maxMeldSize) continue;
        for (let totalPartner = 2; totalPartner <= maxMeldSize - 1; totalPartner++) {
          const needB = totalPartner - sCount;
          if (needB < 0 || needB > wildIndices.length) continue;
          const bCombos = combineIndices(wildIndices, needB);
          for (const bc of bCombos) trySubset([...sc, ...bc]);
        }
      }
    }
  }

  return out;
}

export function canDeclareCekiAfterDiscard(
  hand: Card[],
  discardCardId: string,
  cpMelds: Meld[],
  hasTakenFromKolam: boolean,
  bomRankIfRevealed: Rank | null
): { canCeki: boolean; waitingCards: Card[] } {
  const remaining = hand.filter((c) => c.id !== discardCardId);
  if (remaining.length === hand.length) {
    return { canCeki: false, waitingCards: [] };
  }
  const waitingCards = getCekiWaitingCards(
    remaining,
    cpMelds,
    hasTakenFromKolam,
    bomRankIfRevealed
  );
  return {
    canCeki: waitingCards.length > 0,
    waitingCards,
  };
}

/**
 * Finds all valid melds that include `targetCard` using cards from `hand ∪ takenCards`.
 * - BOM wildcard is active if `cpHasSeri === true` OR if the remaining hand already has a natural SERI.
 * - At least 2 cards in the formed meld MUST come from `hand` (when `requireTwoFromHand === true`).
 * - Must leave at least 1 card in hand for the mandatory TURN_DISCARD / CLOSE_ROUND step.
 */
export function findKolamMeldOptions(
  hand: Card[],
  takenCards: Card[],
  targetCard: Card,
  cpHasSeri: boolean,
  requireTwoFromHand = true
): Meld[] {
  const pool = [...hand, ...takenCards];
  const targetIdx = pool.findIndex((c) => c.id === targetCard.id);
  if (targetIdx === -1) return [];

  const targetBit = 1 << targetIdx;
  const candidates = generateCandidateMelds(pool, true, 9).filter((cand) => {
    if ((cand.mask & targetBit) === 0) return false;
    if (pool.length - cand.indices.length < 1) return false;
    if (!cpHasSeri && !cand.isValidSeri) return false;
    if (requireTwoFromHand) {
      let handCardCount = 0;
      for (const idx of cand.indices) {
        if (idx < hand.length) handCardCount++;
      }
      if (handCardCount < 2) return false;
    }
    if (cand.usesBom && !cpHasSeri) {
      // Allow BOM wildcard in Kolam take only if player already holds a natural SERI in remaining hand
      const usedSet = new Set(cand.indices);
      const remHandCards = hand.filter((_, i) => !usedSet.has(i));
      if (!hasNaturalSeriInCards(remHandCards)) return false;
    }
    return true;
  });

  const scored = candidates.map((cand, idx) => {
    let type = cand.type;
    if (!cpHasSeri && type === 'TRIS' && cand.isValidSeri) {
      type = 'SERI';
    }
    const meld = createMeld(
      cand.indices.map((i) => pool[i]),
      type,
      String(idx),
      cand.usesBom
    );
    const usedIds = new Set(meld.cards.map((c) => c.id));
    const remHand = pool.filter((c) => !usedIds.has(c.id));
    const canCloseNow = getClosingOptions(remHand, [meld], true).length > 0;
    return { meld, canCloseNow, points: cand.points, usesBom: cand.usesBom };
  });

  scored.sort((a, b) => {
    if (a.canCloseNow !== b.canCloseNow) return a.canCloseNow ? -1 : 1;
    if (a.usesBom !== b.usesBom) return a.usesBom ? 1 : -1;
    return b.points - a.points;
  });

  return scored.map((s) => s.meld);
}

/**
 * Computes Initial Deal Bonus for a starting 7-card hand (before BOM reveal, no wildcard).
 */
export function calculateInitialDealBonus(hand: Card[]): number {
  const candidates = generateCandidateMelds(hand, false);
  if (candidates.length === 0) return 0;

  let maxBonus = 0;
  for (const cand of candidates) {
    for (const idx of cand.indices) {
      const tier = getBigCardValue(hand[idx].rank);
      if (tier > maxBonus) maxBonus = tier;
    }
  }
  return maxBonus;
}
