import { describe, expect, it } from 'vitest';
import {
  createCard,
  createMatch,
  createMeld,
  GameState,
  PlayerConfig,
} from '../../engine';
import { BTBot, FSMBot, HTNBot, runAISimulation } from '../index';

const THREE_BOTS: PlayerConfig[] = [
  { id: 'b0', name: 'Bot FSM', isBot: true, botDifficulty: 'EASY_FSM' },
  { id: 'b1', name: 'Bot BT', isBot: true, botDifficulty: 'MEDIUM_BT' },
  { id: 'b2', name: 'Bot HTN', isBot: true, botDifficulty: 'HARD_HTN' },
];

describe('Bot AI Strategies (FSM, BT, HTN)', () => {
  it('BTBot avoids discarding BOM cards when non-BOM cards exist', () => {
    const bt = new BTBot();
    const base = createMatch(THREE_BOTS, 11);
    const state: GameState = {
      ...base,
      currentTurnIndex: 1,
      phase: 'TURN_DISCARD',
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', '7', true),
      players: base.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              hand: [
                createCard('SPADE', '7', true), // BOM!
                createCard('HEART', '2', false),
                createCard('DIAMOND', '4', false),
                createCard('CLUB', '6', false),
                createCard('SPADE', '9', false),
                createCard('HEART', 'J', false),
                createCard('DIAMOND', 'K', false),
                createCard('CLUB', '3', false),
              ],
            }
          : p
      ),
    };

    const action = bt.decideDiscard(state, state.players[1]);
    expect(action.type).toBe('DISCARD_NORMAL');
    if (action.type === 'DISCARD_NORMAL') {
      expect(action.cardId).not.toBe('7_SPADE');
    }
  });

  it('HTNBot refuses KOLAM take when pursuing Pure Special Win (+250/+300)', () => {
    const htn = new HTNBot();
    const base = createMatch(THREE_BOTS, 21);
    // Give HTN (b2) 1 complete TRIS (9-9-9) + 1 pair (K-K) + 1 SERI pair (4S-5S) -> very close to Pure 250/300!
    // Put 6_SPADE on top of kolam (legal SERI take!), HTN should forbid kolam and draw kocokan!
    const state: GameState = {
      ...base,
      currentTurnIndex: 2,
      phase: 'TURN_DRAW',
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', '2', true),
      kolam: [
        {
          card: createCard('SPADE', '6'),
          discardedBy: 'b1',
          isLockedByBom: false,
          turnDiscarded: 3,
        },
      ],
      players: base.players.map((p, idx) =>
        idx === 2
          ? {
              ...p,
              hasTakenFromKolam: false,
              hand: [
                createCard('SPADE', '9'),
                createCard('HEART', '9'),
                createCard('DIAMOND', '9'),
                createCard('HEART', 'K'),
                createCard('DIAMOND', 'K'),
                createCard('SPADE', '4'),
                createCard('SPADE', '5'),
              ],
            }
          : p
      ),
    };

    const draw = htn.decideDraw(state, state.players[2]);
    expect(draw.type).toBe('DRAW_KOCOKAN');
    expect(htn.lastPlan).toBe('PursuePureSpecialWin');
  });

  it('HTNBot activates ExecuteOvertakeReset when opponent is within striking distance', () => {
    const htn = new HTNBot();
    const base = createMatch(THREE_BOTS, 31);
    const state: GameState = {
      ...base,
      currentTurnIndex: 2,
      phase: 'TURN_DRAW',
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', '2', true),
      kolam: [
        {
          card: createCard('SPADE', '6'),
          discardedBy: 'b1',
          isLockedByBom: false,
          turnDiscarded: 3,
        },
      ],
      players: base.players.map((p, idx) => {
        if (idx === 0) return { ...p, totalScore: 350 };
        if (idx === 2) {
          return {
            ...p,
            totalScore: 290, // 60 pts behind b0 -> within Salip Poin range!
            hasTakenFromKolam: true,
            cardPointArea: [
              createMeld(
                [createCard('HEART', '3'), createCard('HEART', '4'), createCard('HEART', '5')],
                'SERI'
              ),
            ],
            hand: [
              createCard('SPADE', '4'),
              createCard('SPADE', '5'),
              createCard('DIAMOND', '8'),
              createCard('CLUB', 'Q'),
            ],
          };
        }
        return p;
      }),
    };

    const draw = htn.decideDraw(state, state.players[2]);
    expect(htn.lastPlan).toBe('ExecuteOvertakeReset');
    expect(draw.type).toBe('TAKE_KOLAM');
  });

  it('FSM, BT, and HTN complete full 1000-point AI vs AI simulation matches without errors', () => {
    const result = runAISimulation({
      seats: [
        { id: 'fsm', name: 'FSM Bot', difficulty: 'EASY_FSM' },
        { id: 'bt', name: 'BT Bot', difficulty: 'MEDIUM_BT' },
        { id: 'htn', name: 'HTN Bot', difficulty: 'HARD_HTN' },
      ],
      matchCount: 6,
      baseSeed: 2026,
    });

    expect(result.matchesCompleted).toBe(6);
    expect(result.totalRoundsPlayed).toBeGreaterThanOrEqual(6);
    const totalWins = result.seatStats.reduce((s, st) => s + st.matchesWon, 0);
    expect(totalWins).toBe(6);

    for (const st of result.seatStats) {
      expect(st.totalDecisions).toBeGreaterThan(0);
      expect(st.avgDecisionTimeMs).toBeGreaterThanOrEqual(0);
    }

    // Verify FSMBot instantiates and works directly as well
    const fsm = new FSMBot();
    expect(fsm.difficulty).toBe('EASY_FSM');
  });

  it('FSM, BT, and HTN all avoid forbidden duplicate ranks during Putaran 1', () => {
    const base = createMatch(
      [
        { id: 'b0', name: 'P0', isBot: true, botDifficulty: 'EASY_FSM' },
        { id: 'b1', name: 'P1', isBot: true, botDifficulty: 'MEDIUM_BT' },
        { id: 'b2', name: 'P2', isBot: true, botDifficulty: 'HARD_HTN' },
        { id: 'b3', name: 'P3', isBot: true, botDifficulty: 'EASY_FSM' },
      ],
      404
    );
    const state: GameState = {
      ...base,
      currentTurnIndex: 3,
      turnCountInRound: 3,
      isBomRevealed: false,
      turn1DiscardedRanks: ['A', 'Q', '8'],
      phase: 'TURN_DISCARD',
      players: base.players.map((p, idx) =>
        idx === 3
          ? {
              ...p,
              hand: [
                createCard('CLUB', 'A'),
                createCard('SPADE', 'Q'),
                createCard('CLUB', '8'),
                createCard('HEART', '5'),
                createCard('DIAMOND', '9'),
                createCard('CLUB', '10'),
                createCard('SPADE', 'K'),
                createCard('HEART', 'A'),
              ],
            }
          : p
      ),
    };

    const bots = [new FSMBot('LOW'), new BTBot('MEDIUM'), new HTNBot('HIGH')];
    for (const bot of bots) {
      const action = bot.decideDiscard(state, state.players[3]);
      expect(action.type).toBe('DISCARD_NORMAL');
      if (action.type === 'DISCARD_NORMAL') {
        const chosen = state.players[3].hand.find((c) => c.id === action.cardId)!;
        expect(['A', 'Q', '8']).not.toContain(chosen.rank);
      }
    }
  });

  it('supports independent Low, Medium, and High levels for FSM, BT, and HTN', () => {
    const fsmLow = new FSMBot('LOW');
    const fsmHigh = new FSMBot('HIGH');
    const btLow = new BTBot('LOW');
    const btHigh = new BTBot('HIGH');
    const htnLow = new HTNBot('LOW');
    const htnMed = new HTNBot('MEDIUM');
    const htnHigh = new HTNBot('HIGH');

    expect(fsmLow.label).toBe('FSM (Low)');
    expect(fsmHigh.label).toBe('FSM (High)');
    expect(btLow.label).toBe('BT (Low)');
    expect(btHigh.label).toBe('BT (High)');
    expect(htnLow.label).toBe('HTN (Low)');
    expect(htnMed.label).toBe('HTN (Medium)');
    expect(htnHigh.label).toBe('HTN (High)');

    // Verify FSM HIGH avoids discarding BOM card when non-BOM exists
    const base = createMatch(THREE_BOTS, 51);
    const bomState: GameState = {
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DISCARD',
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', '7', true),
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [
                createCard('SPADE', '7', true), // BOM
                createCard('HEART', '2'),
                createCard('DIAMOND', '4'),
                createCard('CLUB', '6'),
                createCard('SPADE', '9'),
                createCard('HEART', 'J'),
                createCard('DIAMOND', 'K'),
                createCard('CLUB', '3'),
              ],
            }
          : p
      ),
    };
    const fsmHighAction = fsmHigh.decideDiscard(bomState, bomState.players[0]);
    expect(fsmHighAction.type).toBe('DISCARD_NORMAL');
    if (fsmHighAction.type === 'DISCARD_NORMAL') {
      expect(fsmHighAction.cardId).not.toBe('7_SPADE');
    }

    // Verify simulation supports mixed levels cleanly
    const sim = runAISimulation({
      seats: [
        { id: 's0', name: 'FSM High', difficulty: 'EASY_FSM', level: 'HIGH' },
        { id: 's1', name: 'BT Low', difficulty: 'MEDIUM_BT', level: 'LOW' },
        { id: 's2', name: 'HTN Medium', difficulty: 'HARD_HTN', level: 'MEDIUM' },
      ],
      matchCount: 2,
      baseSeed: 777,
    });
    expect(sim.matchesCompleted).toBe(2);
    expect(sim.seatStats.map((s) => s.level)).toEqual(['HIGH', 'LOW', 'MEDIUM']);
  });
});
