export type Suit = 'SPADE' | 'HEART' | 'DIAMOND' | 'CLUB';
export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface Card {
  id: string; // e.g. "7_HEART"
  suit: Suit;
  rank: Rank;
  numericValue: number; // 2..10 = 2..10, J=11, Q=12, K=13, A=14 (not used for SERI ordering)
  isBom: boolean; // true once BOM is revealed and rank === bomIndicatorCard.rank
}

export type BotDifficulty = 'EASY_FSM' | 'MEDIUM_BT' | 'HARD_HTN';
export type BotLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type MeldType = 'SERI' | 'TRIS' | 'ACE_SET';

export interface Meld {
  id: string;
  type: MeldType;
  cards: Card[];
  usesBom: boolean;
}

export interface PlayerConfig {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  botLevel?: BotLevel;
}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  botLevel?: BotLevel;
  seatIndex: number; // 0..(totalPlayers-1), turn order moves right: (seatIndex + 1) % totalPlayers
  hand: Card[];
  cardPointArea: Meld[];
  hasTakenFromKolam: boolean;
  isCeki: boolean;
  roundBonusPoints: number; // Sum of initialDealBonus + bomDiscardPenalty + cekiFeedPenalty
  initialDealBonus: number;
  bomDiscardPenalty: number; // <= 0
  cekiFeedPenalty: number; // <= 0
  totalScore: number;
}

export interface KolamItem {
  card: Card;
  discardedBy: string; // Player ID
  isLockedByBom: boolean;
  isFaceDown?: boolean; // True for the closing card
  turnDiscarded: number;
}

export type GamePhase =
  | 'SETUP'
  | 'TURN_DRAW'
  | 'TURN_DISCARD'
  | 'ROUND_END'
  | 'MATCH_END';

export type GameEventType =
  | 'ROUND_START'
  | 'INITIAL_BONUS'
  | 'DRAW_KOCOKAN'
  | 'TAKE_KOLAM'
  | 'LAY_MELD'
  | 'DISCARD'
  | 'BOM_REVEAL'
  | 'BOM_PENALTY'
  | 'CEKI_DECLARE'
  | 'CEKI_CANCEL'
  | 'CEKI_FEED'
  | 'CLOSE_ROUND'
  | 'DECK_EXHAUSTED'
  | 'SPECIAL_WIN'
  | 'OVERTAKE_RESET'
  | 'MATCH_END';

export interface GameEvent {
  id: string;
  turn: number;
  type: GameEventType;
  playerId?: string;
  message: string;
}

export interface OvertakeEvent {
  overtakerId: string;
  overtakerName: string;
  targetId: string;
  targetName: string;
  targetPreviousScore: number;
  overtakerNewScore: number;
}

export type SpecialWinType = 'FULL_TRIS_300' | 'PURE_SERI_250';

export interface PlayerRoundBreakdown {
  playerId: string;
  playerName: string;
  hasSeri: boolean;
  isSpecialWinner: boolean;
  specialWinType: SpecialWinType | null;
  cpMelds: Meld[];
  handMelds: Meld[];
  deadwood: Card[];
  meldPoints: number;
  deadwoodPenalty: number; // <= 0 (non-BOM deadwood)
  unusedBomPenalty: number; // <= 0 (BOM deadwood)
  initialDealBonus: number;
  closingBonus: number;
  bomDiscardPenalty: number; // <= 0
  cekiFeedPenalty: number; // <= 0
  roundScore: number;
  previousTotalScore: number;
  newTotalScore: number;
  wasResetByOvertake: boolean;
}

export interface RoundSummary {
  gameNumber: number;
  closedByPlayerId: string | null;
  closingCard: Card | null;
  specialWin: {
    winnerId: string;
    type: SpecialWinType;
    points: 250 | 300;
  } | null;
  cekiFeedEvent: {
    feederId: string;
    winnerId: string;
    penalty: number;
  } | null;
  overtakes: OvertakeEvent[];
  breakdowns: PlayerRoundBreakdown[];
  nextStarterId: string;
  matchWinnerId: string | null;
}

export interface GameState {
  gameNumber: number;
  players: Player[];
  currentTurnIndex: number;
  startingPlayerIndex: number;
  turnCountInRound: number;
  kocokan: Card[];
  kolam: KolamItem[];
  bomIndicatorCard: Card;
  isBomRevealed: boolean;
  turn1DiscardedRanks: Rank[]; // Ranks already discarded during Putaran 1 (no duplicate rank allowed in Putaran 1)
  phase: GamePhase;
  tookFromLeftThisTurn: { cardId: string; discardedBy: string } | null;
  wasCekiBeforeTurn: boolean;
  lastRoundSummary: RoundSummary | null;
  eventLog: GameEvent[];
}

export type DrawAction =
  | { type: 'DRAW_KOCOKAN' }
  | { type: 'TAKE_KOLAM'; targetIndex: number; meldCardIds?: string[] };

export type DiscardAction =
  | {
      type: 'DISCARD_NORMAL';
      cardId: string;
      declareCeki: boolean;
      cancelCeki?: boolean;
    }
  | { type: 'CLOSE_ROUND'; closingCardId: string };

export const TARGET_MATCH_SCORE = 1000;
export const MAX_KOLAM_DEPTH = 7;
export const INITIAL_HAND_SIZE = 7;
