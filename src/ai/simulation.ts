import {
  advanceToNextRound,
  applyDiscardAction,
  applyDrawAction,
  BotDifficulty,
  BotLevel,
  createMatch,
  GameState,
  PlayerConfig,
} from '../engine';
import { BTBot } from './BTBot';
import { FSMBot } from './FSMBot';
import { HTNBot } from './HTNBot';
import { CekiBotAI } from './types';

export function createBotByDifficulty(
  difficulty: BotDifficulty,
  level: BotLevel = 'MEDIUM'
): CekiBotAI {
  switch (difficulty) {
    case 'EASY_FSM':
      return new FSMBot(level);
    case 'MEDIUM_BT':
      return new BTBot(level);
    case 'HARD_HTN':
      return new HTNBot(level);
  }
}

export interface SimulationSeatConfig {
  id: string;
  name: string;
  difficulty: BotDifficulty;
  level?: BotLevel;
}

export interface SimulationConfig {
  seats: SimulationSeatConfig[];
  matchCount: number;
  baseSeed?: number;
  maxRoundsPerMatch?: number;
}

export interface SeatBenchmarkStats {
  playerId: string;
  name: string;
  difficulty: BotDifficulty;
  level: BotLevel;
  matchesWon: number;
  winRate: number; // 0..100
  roundsPlayed: number;
  roundsClosed: number;
  totalRoundScore: number;
  avgRoundScore: number;
  specialWins250: number;
  specialWins300: number;
  overtakesTriggered: number;
  timesOvertaken: number;
  cekiFeedsCaused: number;
  bomPenaltiesCount: number;
  totalDecisions: number;
  totalDecisionTimeMs: number;
  avgDecisionTimeMs: number;
}

export interface SimulationResult {
  matchesCompleted: number;
  totalRoundsPlayed: number;
  totalElapsedMs: number;
  seatStats: SeatBenchmarkStats[];
}

/**
 * Headless AI vs AI benchmark runner for fair research testing.
 * Measures win rate, average round score, special wins (250/300),
 * overtake triggers, and per-decision execution latency (ms).
 */
export function runAISimulation(config: SimulationConfig): SimulationResult {
  const startAll = performance.now();
  const maxRounds = config.maxRoundsPerMatch ?? 60;

  const statsMap = new Map<string, SeatBenchmarkStats>();
  const bots = new Map<string, CekiBotAI>();

  for (const seat of config.seats) {
    const level: BotLevel = seat.level ?? 'MEDIUM';
    bots.set(seat.id, createBotByDifficulty(seat.difficulty, level));
    statsMap.set(seat.id, {
      playerId: seat.id,
      name: seat.name,
      difficulty: seat.difficulty,
      level,
      matchesWon: 0,
      winRate: 0,
      roundsPlayed: 0,
      roundsClosed: 0,
      totalRoundScore: 0,
      avgRoundScore: 0,
      specialWins250: 0,
      specialWins300: 0,
      overtakesTriggered: 0,
      timesOvertaken: 0,
      cekiFeedsCaused: 0,
      bomPenaltiesCount: 0,
      totalDecisions: 0,
      totalDecisionTimeMs: 0,
      avgDecisionTimeMs: 0,
    });
  }

  const playerConfigs: PlayerConfig[] = config.seats.map((s) => ({
    id: s.id,
    name: s.name,
    isBot: true,
    botDifficulty: s.difficulty,
    botLevel: s.level ?? 'MEDIUM',
  }));

  let totalRoundsPlayed = 0;

  for (let m = 0; m < config.matchCount; m++) {
    const matchSeed =
      config.baseSeed !== undefined ? config.baseSeed + m * 1009 : undefined;
    let state: GameState = createMatch(playerConfigs, matchSeed);
    let roundsInMatch = 0;

    while (state.phase !== 'MATCH_END' && roundsInMatch < maxRounds) {
      let turnGuard = 0;
      while (
        (state.phase === 'TURN_DRAW' || state.phase === 'TURN_DISCARD') &&
        turnGuard < 300
      ) {
        turnGuard++;
        const activePlayer = state.players[state.currentTurnIndex];
        const bot = bots.get(activePlayer.id)!;
        const stat = statsMap.get(activePlayer.id)!;

        if (state.phase === 'TURN_DRAW') {
          const t0 = performance.now();
          const drawAction = bot.decideDraw(state, activePlayer);
          const dt = performance.now() - t0;
          stat.totalDecisions += 1;
          stat.totalDecisionTimeMs += dt;
          state = applyDrawAction(state, drawAction);
        } else if (state.phase === 'TURN_DISCARD') {
          const t0 = performance.now();
          const discardAction = bot.decideDiscard(state, activePlayer);
          const dt = performance.now() - t0;
          stat.totalDecisions += 1;
          stat.totalDecisionTimeMs += dt;
          state = applyDiscardAction(state, discardAction);
        }
      }

      // Collect round telemetry
      roundsInMatch++;
      totalRoundsPlayed++;
      const summary = state.lastRoundSummary;
      if (summary) {
        for (const bd of summary.breakdowns) {
          const st = statsMap.get(bd.playerId)!;
          st.roundsPlayed += 1;
          st.totalRoundScore += bd.roundScore;
          if (summary.closedByPlayerId === bd.playerId) {
            st.roundsClosed += 1;
          }
          if (bd.bomDiscardPenalty < 0) {
            st.bomPenaltiesCount += 1;
          }
        }
        if (summary.specialWin) {
          const st = statsMap.get(summary.specialWin.winnerId)!;
          if (summary.specialWin.type === 'FULL_TRIS_300') st.specialWins300 += 1;
          else st.specialWins250 += 1;
        }
        for (const ov of summary.overtakes) {
          statsMap.get(ov.overtakerId)!.overtakesTriggered += 1;
          statsMap.get(ov.targetId)!.timesOvertaken += 1;
        }
        if (summary.cekiFeedEvent) {
          statsMap.get(summary.cekiFeedEvent.feederId)!.cekiFeedsCaused += 1;
        }
      }

      if (state.phase === 'ROUND_END') {
        const nextSeed =
          matchSeed !== undefined ? matchSeed + roundsInMatch * 37 : undefined;
        state = advanceToNextRound(state, nextSeed);
      }
    }

    // Record match winner (if maxRounds hit without 1000, credit highest totalScore)
    const winnerId =
      state.lastRoundSummary?.matchWinnerId ??
      [...state.players].sort((a, b) => b.totalScore - a.totalScore)[0].id;
    statsMap.get(winnerId)!.matchesWon += 1;
  }

  const seatStats = Array.from(statsMap.values()).map((st) => ({
    ...st,
    winRate: config.matchCount > 0 ? (st.matchesWon / config.matchCount) * 100 : 0,
    avgRoundScore: st.roundsPlayed > 0 ? st.totalRoundScore / st.roundsPlayed : 0,
    avgDecisionTimeMs:
      st.totalDecisions > 0 ? st.totalDecisionTimeMs / st.totalDecisions : 0,
  }));

  return {
    matchesCompleted: config.matchCount,
    totalRoundsPlayed,
    totalElapsedMs: performance.now() - startAll,
    seatStats,
  };
}
