import { Card, Meld, MeldType, Suit } from './types';

export interface MeldValidationResult {
  isValid: boolean;
  isValidSeri: boolean;
  isValidTris: boolean;
  isValidAceSet: boolean;
  primaryType: MeldType | null;
  usesBom: boolean;
}

const SUIT_ORDER: Record<Suit, number> = {
  SPADE: 0,
  HEART: 1,
  DIAMOND: 2,
  CLUB: 3,
};

/**
 * Validates whether a set of cards forms a legal CEKI combination:
 * - ACE_SET: 3-4 cards where all non-wildcard cards are Aces (distinct suits). Counts as BOTH SERI and TRIS.
 * - TRIS: 3-4 cards where all non-wildcard cards share the same rank and distinct suits.
 * - SERI: 3-12 cards where no non-wildcard card is an Ace, all non-wildcard cards share the same suit and
 *         distinct numeric values (2..13), and sum(gap - 1) <= wildcardCount.
 *
 * Rule: BOM cards only act as wildcards when `allowBomWildcard === true`
 * (i.e. the player already has at least one SERI or ACE_SET in their CP area).
 * When `allowBomWildcard === false`, BOM cards only match their natural rank and suit.
 */
export function validateMeld(
  cards: Card[],
  allowBomWildcard = true
): MeldValidationResult {
  const invalid: MeldValidationResult = {
    isValid: false,
    isValidSeri: false,
    isValidTris: false,
    isValidAceSet: false,
    primaryType: null,
    usesBom: false,
  };

  if (cards.length < 3) return invalid;

  // Guard against duplicate card IDs
  const seenIds = new Set<string>();
  for (const c of cards) {
    if (seenIds.has(c.id)) return invalid;
    seenIds.add(c.id);
  }

  const nonWild = allowBomWildcard ? cards.filter((c) => !c.isBom) : cards;
  const wildCount = cards.length - nonWild.length;
  const usesBom = wildCount > 0;

  let isValidAceSet = false;
  let isValidTris = false;
  let isValidSeri = false;

  // 1. Check ACE_SET (3..4 cards, all non-wildcard are 'A' with distinct suits; or 3..4 Ace BOMs)
  if (cards.length <= 4) {
    if (nonWild.length === 0) {
      if (cards.every((c) => c.rank === 'A')) {
        isValidAceSet = true;
      }
    } else if (nonWild.every((c) => c.rank === 'A')) {
      const suits = new Set(nonWild.map((c) => c.suit));
      if (suits.size === nonWild.length) {
        isValidAceSet = true;
      }
    }
  }

  if (isValidAceSet) {
    // Spec 3A.1: ACE_SET counts as BOTH SERI and TRIS
    isValidSeri = true;
    isValidTris = true;
  } else {
    // 2. Check TRIS (3..4 cards, same rank, distinct suits)
    if (cards.length <= 4) {
      if (nonWild.length === 0) {
        // 3 or 4 wildcard BOM cards form a legal TRIS
        isValidTris = true;
      } else {
        const firstRank = nonWild[0].rank;
        const sameRank = nonWild.every((c) => c.rank === firstRank);
        if (sameRank) {
          const suits = new Set(nonWild.map((c) => c.suit));
          if (suits.size === nonWild.length) {
            isValidTris = true;
          }
        }
      }
    }

    // 3. Check SERI:
    //    - No non-wildcard Aces
    //    - Same suit & distinct values
    //    - Strict tier separation: Number cards (2..10, max len 9) CANNOT mix with Face cards (J..K, max len 3)
    //    - Internal gaps <= wildCount
    if (cards.length <= 9) {
      if (nonWild.length === 0) {
        // 3+ wildcard BOM cards can represent a wildcard SERI
        isValidSeri = true;
      } else {
        const hasNonWildAce = nonWild.some((c) => c.rank === 'A');
        if (!hasNonWildAce) {
          const allNumbers = nonWild.every(
            (c) => c.numericValue >= 2 && c.numericValue <= 10
          );
          const allFaces = nonWild.every(
            (c) => c.numericValue >= 11 && c.numericValue <= 13
          );
          const maxAllowedLen = allFaces ? 3 : 9;

          if ((allNumbers || allFaces) && cards.length <= maxAllowedLen) {
            const firstSuit = nonWild[0].suit;
            const sameSuit = nonWild.every((c) => c.suit === firstSuit);
            if (sameSuit) {
              const sortedValues = nonWild
                .map((c) => c.numericValue)
                .sort((a, b) => a - b);
              let distinct = true;
              let totalGaps = 0;
              for (let i = 1; i < sortedValues.length; i++) {
                const diff = sortedValues[i] - sortedValues[i - 1];
                if (diff === 0) {
                  distinct = false;
                  break;
                }
                totalGaps += diff - 1;
              }
              if (distinct && totalGaps <= wildCount) {
                isValidSeri = true;
              }
            }
          }
        }
      }
    }
  }

  const isValid = isValidAceSet || isValidSeri || isValidTris;
  let primaryType: MeldType | null = null;
  if (isValidAceSet) {
    primaryType = 'ACE_SET';
  } else if (isValidSeri && !isValidTris) {
    primaryType = 'SERI';
  } else if (isValidTris) {
    primaryType = 'TRIS';
  }

  return {
    isValid,
    isValidSeri,
    isValidTris,
    isValidAceSet,
    primaryType,
    usesBom,
  };
}

/**
 * Sorts cards inside a meld for clean visual presentation
 * (places active BOM wildcards inside internal sequence gaps for SERI).
 */
export function sortMeldCards(
  cards: Card[],
  type: MeldType,
  allowBomWildcard = true
): Card[] {
  const isWild = (c: Card) => allowBomWildcard && c.isBom;

  if (type === 'TRIS' || type === 'ACE_SET') {
    return [...cards].sort((a, b) => {
      if (isWild(a) !== isWild(b)) return isWild(a) ? 1 : -1;
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    });
  }

  // SERI: place non-wildcard cards in numeric order and interleave wildcards in gaps
  const nonWild = cards
    .filter((c) => !isWild(c))
    .sort((a, b) => a.numericValue - b.numericValue);
  const wilds = cards.filter((c) => isWild(c));

  if (nonWild.length === 0) return [...wilds];

  const ordered: Card[] = [nonWild[0]];
  let wildIdx = 0;

  for (let i = 1; i < nonWild.length; i++) {
    const gap = nonWild[i].numericValue - nonWild[i - 1].numericValue - 1;
    for (let g = 0; g < gap && wildIdx < wilds.length; g++) {
      ordered.push(wilds[wildIdx++]);
    }
    ordered.push(nonWild[i]);
  }

  // Place remaining wildcards after highest card up to group upper bound (10 for numbers, 13 for J-Q-K), then before lowest card
  const groupMaxBound = nonWild[0].numericValue >= 11 ? 13 : 10;
  let maxVal = nonWild[nonWild.length - 1].numericValue;
  while (wildIdx < wilds.length && maxVal < groupMaxBound) {
    ordered.push(wilds[wildIdx++]);
    maxVal++;
  }
  while (wildIdx < wilds.length) {
    ordered.unshift(wilds[wildIdx++]);
  }

  return ordered;
}

export function createMeld(
  cards: Card[],
  type: MeldType,
  idSuffix = '',
  allowBomWildcard = true
): Meld {
  const sorted = sortMeldCards(cards, type, allowBomWildcard);
  const usesBom = allowBomWildcard && sorted.some((c) => c.isBom);
  const id = `${type}_${sorted.map((c) => c.id).join('-')}${idSuffix ? '_' + idSuffix : ''}`;
  return {
    id,
    type,
    cards: sorted,
    usesBom,
  };
}

export function hasSeriOrAceSet(melds: Meld[]): boolean {
  return melds.some((m) => m.type === 'SERI' || m.type === 'ACE_SET');
}
