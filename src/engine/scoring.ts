import { getBigCardValue, getCardPointValue } from './deck';
import { hasSeriOrAceSet } from './melds';
import { findBestRegularPartition, findCompletePartition } from './solver';
import {
  Card,
  Meld,
  OvertakeEvent,
  Player,
  PlayerRoundBreakdown,
  RoundSummary,
  SpecialWinType,
  TARGET_MATCH_SCORE,
} from './types';

export interface FinalizeScoringInput {
  gameNumber: number;
  players: Player[];
  closedByPlayerId: string | null;
  closingCard: Card | null;
  closingMelds: Meld[] | null;
  specialWinType: SpecialWinType | null;
  cekiFeedEvent: {
    feederId: string;
    winnerId: string;
    penalty: number;
  } | null;
}

export interface FinalizeScoringOutput {
  updatedPlayers: Player[];
  summary: RoundSummary;
}

/**
 * Checks if any player achieves a 250 / 300 pure special win
 * (when deck is exhausted or when a player closes purely from KOCOKAN).
 */
function detectSpecialWin(
  players: Player[],
  closedByPlayerId: string | null,
  explicitSpecialType: SpecialWinType | null
): { winnerId: string; type: SpecialWinType; points: 250 | 300 } | null {
  if (closedByPlayerId && explicitSpecialType) {
    return {
      winnerId: closedByPlayerId,
      type: explicitSpecialType,
      points: explicitSpecialType === 'FULL_TRIS_300' ? 300 : 250,
    };
  }

  // If deck exhausted (no closer), check if any player holds a complete pure hand
  if (!closedByPlayerId) {
    for (const p of players) {
      if (p.hasTakenFromKolam) continue;
      const cpAllTrisOrAce = p.cardPointArea.every(
        (m) => m.type === 'TRIS' || m.type === 'ACE_SET'
      );
      if (cpAllTrisOrAce) {
        const fullTris = findCompletePartition(p.hand, 'FULL_TRIS', false);
        if (fullTris !== null && (fullTris.length > 0 || p.cardPointArea.length > 0)) {
          return { winnerId: p.id, type: 'FULL_TRIS_300', points: 300 };
        }
      }
      const pureSeri = findCompletePartition(
        p.hand,
        'REQUIRE_SERI',
        hasSeriOrAceSet(p.cardPointArea)
      );
      if (pureSeri !== null && (pureSeri.length > 0 || p.cardPointArea.length > 0)) {
        return { winnerId: p.id, type: 'PURE_SERI_250', points: 250 };
      }
    }
  }

  return null;
}

/**
 * Evaluates end-of-round scores (Special 250/300 OR Regular Scoring),
 * applies the Salip Poin (Overtake Reset) rule, determines match winner (>= 1000),
 * and selects the starting player for the next round.
 */
export function evaluateRoundScores(input: FinalizeScoringInput): FinalizeScoringOutput {
  const {
    gameNumber,
    players,
    closedByPlayerId,
    closingCard,
    closingMelds,
    specialWinType,
    cekiFeedEvent,
  } = input;

  const specialWin = detectSpecialWin(players, closedByPlayerId, specialWinType);
  const previousScores: Record<string, number> = {};
  for (const p of players) {
    previousScores[p.id] = p.totalScore;
  }

  const breakdowns: PlayerRoundBreakdown[] = [];
  const roundScores: Record<string, number> = {};

  for (const p of players) {
    const isCloser = p.id === closedByPlayerId;

    if (specialWin) {
      // Spec 5A: Special win gives flat +250 / +300 to winner; all other players get 0
      const isWinner = p.id === specialWin.winnerId;
      let handMelds: Meld[] = [];
      let deadwood: Card[] = [];

      if (isWinner && isCloser && closingMelds) {
        handMelds = closingMelds;
      } else if (isWinner) {
        handMelds =
          findCompletePartition(
            p.hand,
            specialWin.type === 'FULL_TRIS_300' ? 'FULL_TRIS' : 'REQUIRE_SERI',
            hasSeriOrAceSet(p.cardPointArea)
          ) ?? [];
      } else {
        const part = findBestRegularPartition(p.hand, p.cardPointArea);
        handMelds = part.melds;
        deadwood = part.deadwood;
      }

      const score = isWinner ? specialWin.points : 0;
      roundScores[p.id] = score;

      breakdowns.push({
        playerId: p.id,
        playerName: p.name,
        hasSeri: isWinner ? true : hasSeriOrAceSet([...p.cardPointArea, ...handMelds]),
        isSpecialWinner: isWinner,
        specialWinType: isWinner ? specialWin.type : null,
        cpMelds: p.cardPointArea,
        handMelds,
        deadwood,
        meldPoints: 0,
        deadwoodPenalty: 0,
        unusedBomPenalty: 0,
        initialDealBonus: 0,
        closingBonus: 0,
        bomDiscardPenalty: 0,
        cekiFeedPenalty: 0,
        roundScore: score,
        previousTotalScore: previousScores[p.id],
        newTotalScore: previousScores[p.id] + score,
        wasResetByOvertake: false,
      });
    } else {
      // Spec 5B: Regular Scoring
      let hasSeri: boolean;
      let handMelds: Meld[];
      let deadwood: Card[];
      let meldPoints: number;
      let deadwoodPenalty: number;
      let unusedBomPenalty: number;

      if (isCloser && closingMelds !== null) {
        hasSeri = true;
        handMelds = closingMelds;
        deadwood = [];
        const cpPts = p.cardPointArea.reduce(
          (s, m) => s + m.cards.reduce((cs, c) => cs + getCardPointValue(c.rank), 0),
          0
        );
        const handPts = handMelds.reduce(
          (s, m) => s + m.cards.reduce((cs, c) => cs + getCardPointValue(c.rank), 0),
          0
        );
        meldPoints = cpPts + handPts;
        deadwoodPenalty = 0;
        unusedBomPenalty = 0;
      } else {
        const part = findBestRegularPartition(p.hand, p.cardPointArea);
        hasSeri = part.hasSeri;
        handMelds = part.melds;
        deadwood = part.deadwood;
        const cpCards = p.cardPointArea.flatMap((m) => m.cards);
        let cpDeadwoodPenalty = 0;
        let cpUnusedBomPenalty = 0;
        if (!hasSeri && cpCards.length > 0) {
          for (const c of cpCards) {
            if (c.isBom) cpUnusedBomPenalty -= getBigCardValue(c.rank);
            else cpDeadwoodPenalty -= getCardPointValue(c.rank);
          }
        }
        const cpPts = hasSeri
          ? cpCards.reduce((cs, c) => cs + getCardPointValue(c.rank), 0)
          : 0;
        meldPoints = hasSeri ? cpPts + part.handMeldPoints : 0;
        deadwoodPenalty = part.deadwoodPenalty + cpDeadwoodPenalty;
        unusedBomPenalty = part.unusedBomPenalty + cpUnusedBomPenalty;
      }

      const closingBonus =
        isCloser && closingCard ? getBigCardValue(closingCard.rank) : 0;

      const roundScore =
        meldPoints +
        deadwoodPenalty +
        unusedBomPenalty +
        p.initialDealBonus +
        closingBonus +
        p.bomDiscardPenalty +
        p.cekiFeedPenalty;

      roundScores[p.id] = roundScore;

      breakdowns.push({
        playerId: p.id,
        playerName: p.name,
        hasSeri,
        isSpecialWinner: false,
        specialWinType: null,
        cpMelds: p.cardPointArea,
        handMelds,
        deadwood,
        meldPoints,
        deadwoodPenalty,
        unusedBomPenalty,
        initialDealBonus: p.initialDealBonus,
        closingBonus,
        bomDiscardPenalty: p.bomDiscardPenalty,
        cekiFeedPenalty: p.cekiFeedPenalty,
        roundScore,
        previousTotalScore: previousScores[p.id],
        newTotalScore: previousScores[p.id] + roundScore,
        wasResetByOvertake: false,
      });
    }
  }

  // Apply round scores to candidate totals
  const updatedPlayers: Player[] = players.map((p) => ({
    ...p,
    totalScore: p.totalScore + roundScores[p.id],
  }));

  // Spec 5C + Custom Rule: Salip Poin (Overtake Reset)
  // Only applies when the overtaken target has POSITIVE points (> 0) both before and after this round.
  // Players with minus (or 0) scores cannot be overtaken / reset to 0.
  const playersToReset = new Set<string>();
  const overtakes: OvertakeEvent[] = [];

  for (const overtaker of updatedPlayers) {
    for (const target of updatedPlayers) {
      if (overtaker.id === target.id) continue;
      if (
        previousScores[target.id] > 0 &&
        target.totalScore > 0 &&
        previousScores[overtaker.id] < previousScores[target.id] &&
        overtaker.totalScore > target.totalScore
      ) {
        playersToReset.add(target.id);
        overtakes.push({
          overtakerId: overtaker.id,
          overtakerName: overtaker.name,
          targetId: target.id,
          targetName: target.name,
          targetPreviousScore: previousScores[target.id],
          overtakerNewScore: overtaker.totalScore,
        });
      }
    }
  }

  for (const p of updatedPlayers) {
    if (playersToReset.has(p.id)) {
      p.totalScore = 0;
    }
  }

  for (const bd of breakdowns) {
    if (playersToReset.has(bd.playerId)) {
      bd.newTotalScore = 0;
      bd.wasResetByOvertake = true;
    }
  }

  // Check match winner (>= 1000 points; highest score if multiple cross 1000 simultaneously)
  const winners = updatedPlayers
    .filter((p) => p.totalScore >= TARGET_MATCH_SCORE)
    .sort((a, b) => b.totalScore - a.totalScore);
  const matchWinnerId = winners.length > 0 ? winners[0].id : null;

  // Next game starter: highest roundScore in this round (tie-break: closer first, then seatIndex)
  const sortedForStarter = [...updatedPlayers].sort((a, b) => {
    const diff = roundScores[b.id] - roundScores[a.id];
    if (diff !== 0) return diff;
    if (a.id === closedByPlayerId) return -1;
    if (b.id === closedByPlayerId) return 1;
    return a.seatIndex - b.seatIndex;
  });
  const nextStarterId = sortedForStarter[0].id;

  return {
    updatedPlayers,
    summary: {
      gameNumber,
      closedByPlayerId,
      closingCard,
      specialWin,
      cekiFeedEvent,
      overtakes,
      breakdowns,
      nextStarterId,
      matchWinnerId,
    },
  };
}
