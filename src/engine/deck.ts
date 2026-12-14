import { Card, Rank, Suit } from './types';

export const SUITS: readonly Suit[] = ['SPADE', 'HEART', 'DIAMOND', 'CLUB'];

export const RANKS: readonly Rank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

export const RANK_NUMERIC_VALUE: Record<Rank, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

export function createCard(suit: Suit, rank: Rank, isBom = false): Card {
  return {
    id: `${rank}_${suit}`,
    suit,
    rank,
    numericValue: RANK_NUMERIC_VALUE[rank],
    isBom,
  };
}

/** Creates a standard 52-card deck without Jokers. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(createCard(suit, rank, false));
    }
  }
  return deck;
}

/** Deterministic Mulberry32 PRNG for reproducible tests & AI benchmarks. */
export function createRng(seed?: number): () => number {
  if (seed === undefined) {
    return Math.random;
  }
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle returning a new array. */
export function shuffleDeck(cards: Card[], rng: () => number = Math.random): Card[] {
  const result = cards.map((c) => ({ ...c }));
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/** Per-card meld / deadwood point value: 2-10 => 5, J/Q/K => 10, A => 15. */
export function getCardPointValue(rank: Rank): number {
  if (rank === 'A') return 15;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return 5;
}

/** Big bonus / penalty tier: 2-10 => 50, J/Q/K => 100, A => 150. */
export function getBigCardValue(rank: Rank): number {
  if (rank === 'A') return 150;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 100;
  return 50;
}

export function formatCardShort(card: Pick<Card, 'rank' | 'suit'>): string {
  const symbolMap: Record<Suit, string> = {
    SPADE: '♠',
    HEART: '♥',
    DIAMOND: '♦',
    CLUB: '♣',
  };
  return `${card.rank}${symbolMap[card.suit]}`;
}
