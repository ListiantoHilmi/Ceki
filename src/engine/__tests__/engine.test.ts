import { describe, expect, it } from 'vitest';
import {
  advanceToNextRound,
  applyDiscardAction,
  applyDrawAction,
  applyLayMeldFromHand,
  canDeclareCekiAfterDiscard,
  canDiscardCardInTurn1,
  createCard,
  createDeck,
  createMatch,
  createMeld,
  evaluateRoundScores,
  findBestRegularPartition,
  getClosingOptions,
  getKolamTakeValidation,
  validateLayMeldFromHand,
  validateMeld,
  GameState,
  Player,
  PlayerConfig,
} from '../index';

const THREE_PLAYERS: PlayerConfig[] = [
  { id: 'p0', name: 'Andi', isBot: false },
  { id: 'p1', name: 'Budi', isBot: true, botDifficulty: 'EASY_FSM' },
  { id: 'p2', name: 'Citra', isBot: true, botDifficulty: 'MEDIUM_BT' },
];

const FOUR_PLAYERS: PlayerConfig[] = [
  ...THREE_PLAYERS,
  { id: 'p3', name: 'Dina', isBot: true, botDifficulty: 'HARD_HTN' },
];

describe('Deck & Match Setup', () => {
  it('creates a 52-card deck without Jokers', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(52);
  });

  it('deals 7 cards per player and hides 1 BOM indicator card', () => {
    const state3 = createMatch(THREE_PLAYERS, 42);
    expect(state3.players).toHaveLength(3);
    expect(state3.players.every((p) => p.hand.length === 7)).toBe(true);
    expect(state3.kocokan).toHaveLength(52 - 21 - 1);
    expect(state3.isBomRevealed).toBe(false);
    expect(state3.bomIndicatorCard.isBom).toBe(false);

    const state4 = createMatch(FOUR_PLAYERS, 99);
    expect(state4.players).toHaveLength(4);
    expect(state4.players.every((p) => p.hand.length === 7)).toBe(true);
    expect(state4.kocokan).toHaveLength(52 - 28 - 1);
  });
});

describe('Meld Validation (SERI, TRIS, ACE_SET, BOM)', () => {
  it('validates natural SERI and rejects Ace in A-2-3 or Q-K-A', () => {
    const validSeri = validateMeld([
      createCard('SPADE', '4'),
      createCard('SPADE', '5'),
      createCard('SPADE', '6'),
    ]);
    expect(validSeri.isValid).toBe(true);
    expect(validSeri.isValidSeri).toBe(true);
    expect(validSeri.primaryType).toBe('SERI');

    const invalidLowAce = validateMeld([
      createCard('SPADE', 'A'),
      createCard('SPADE', '2'),
      createCard('SPADE', '3'),
    ]);
    expect(invalidLowAce.isValid).toBe(false);

    const invalidHighAce = validateMeld([
      createCard('HEART', 'Q'),
      createCard('HEART', 'K'),
      createCard('HEART', 'A'),
    ]);
    expect(invalidHighAce.isValid).toBe(false);
  });

  it('allows Ace as BOM wildcard inside a SERI when bomRank is A', () => {
    const seriWithAceBom = validateMeld([
      createCard('SPADE', '4', false),
      createCard('HEART', 'A', true),
      createCard('SPADE', '6', false),
    ]);
    expect(seriWithAceBom.isValid).toBe(true);
    expect(seriWithAceBom.isValidSeri).toBe(true);
    expect(seriWithAceBom.usesBom).toBe(true);
  });

  it('validates ACE_SET as BOTH SERI and TRIS', () => {
    const aceSet = validateMeld([
      createCard('SPADE', 'A'),
      createCard('HEART', 'A'),
      createCard('DIAMOND', 'A'),
    ]);
    expect(aceSet.isValid).toBe(true);
    expect(aceSet.isValidAceSet).toBe(true);
    expect(aceSet.isValidSeri).toBe(true);
    expect(aceSet.isValidTris).toBe(true);
    expect(aceSet.primaryType).toBe('ACE_SET');

    const aceWithBom = validateMeld([
      createCard('SPADE', 'A'),
      createCard('CLUB', '7', true),
      createCard('DIAMOND', '7', true),
    ]);
    expect(aceWithBom.isValidAceSet).toBe(true);
    expect(aceWithBom.isValidSeri).toBe(true);
    expect(aceWithBom.isValidTris).toBe(true);
  });

  it('validates TRIS and SERI with BOM wildcards', () => {
    const trisBom = validateMeld([
      createCard('SPADE', '9'),
      createCard('HEART', '9'),
      createCard('CLUB', '3', true),
    ]);
    expect(trisBom.isValidTris).toBe(true);
    expect(trisBom.isValidSeri).toBe(false);

    const seriGapBom = validateMeld([
      createCard('DIAMOND', '8'),
      createCard('CLUB', '3', true),
      createCard('DIAMOND', '10'),
    ]);
    expect(seriGapBom.isValidSeri).toBe(true);

    const seriGapTooWide = validateMeld([
      createCard('DIAMOND', '8'),
      createCard('CLUB', '3', true),
      createCard('DIAMOND', 'J'), // gap of 2 AND mixes number + face card!
    ]);
    expect(seriGapTooWide.isValid).toBe(false);
  });

  it('strictly separates number SERI (2-10) from face SERI (J-Q-K), including with BOM wildcards', () => {
    // 9-10-J and 10-J-Q are INVALID
    expect(
      validateMeld([
        createCard('DIAMOND', '9'),
        createCard('DIAMOND', '10'),
        createCard('DIAMOND', 'J'),
      ]).isValid
    ).toBe(false);

    expect(
      validateMeld([
        createCard('DIAMOND', '10'),
        createCard('DIAMOND', 'J'),
        createCard('DIAMOND', 'Q'),
      ]).isValid
    ).toBe(false);

    // Exact screenshot scenario: 10♦ + 9♠(BOM) + Q♦ + K♦ MUST BE INVALID!
    expect(
      validateMeld(
        [
          createCard('DIAMOND', '10'),
          createCard('SPADE', '9', true),
          createCard('DIAMOND', 'Q'),
          createCard('DIAMOND', 'K'),
        ],
        true
      ).isValid
    ).toBe(false);

    // J♦ + Q♦ + K♦ + BOM (4 cards in face SERI) MUST BE INVALID (max 3 for J-Q-K)!
    expect(
      validateMeld(
        [
          createCard('DIAMOND', 'J'),
          createCard('DIAMOND', 'Q'),
          createCard('DIAMOND', 'K'),
          createCard('SPADE', '9', true),
        ],
        true
      ).isValid
    ).toBe(false);

    // 9♠(BOM) + Q♦ + K♦ (3-card face SERI representing J♦-Q♦-K♦) IS VALID when BOM wildcard is active!
    const validFaceBom = validateMeld(
      [
        createCard('SPADE', '9', true),
        createCard('DIAMOND', 'Q'),
        createCard('DIAMOND', 'K'),
      ],
      true
    );
    expect(validFaceBom.isValid).toBe(true);
    expect(validFaceBom.isValidSeri).toBe(true);

    // Exact screenshot partition check: CP has 2♦-3♦-4♦, hand has 10♦, 9♠(BOM), Q♦, K♦
    // Solver must form ONLY the 3-card SERI [9♠(BOM), Q♦, K♦] and leave 10♦ as deadwood!
    const cpSeri = [
      createMeld(
        [createCard('DIAMOND', '2'), createCard('DIAMOND', '3'), createCard('DIAMOND', '4')],
        'SERI'
      ),
    ];
    const part = findBestRegularPartition(
      [
        createCard('DIAMOND', '10'),
        createCard('SPADE', '9', true),
        createCard('DIAMOND', 'Q'),
        createCard('DIAMOND', 'K'),
      ],
      cpSeri
    );
    expect(part.melds).toHaveLength(1);
    expect(part.melds[0].cards.map((c) => c.id)).toEqual([
      '9_SPADE',
      'Q_DIAMOND',
      'K_DIAMOND',
    ]);
    expect(part.deadwood.map((c) => c.id)).toEqual(['10_DIAMOND']);
  });

  it('disables BOM wildcard substitution when allowBomWildcard is false (no SERI in CP)', () => {
    // 8D + 3C(BOM) + 10D is INVALID when BOM wildcard is locked
    const lockedWildSeri = validateMeld(
      [
        createCard('DIAMOND', '8'),
        createCard('CLUB', '3', true),
        createCard('DIAMOND', '10'),
      ],
      false
    );
    expect(lockedWildSeri.isValid).toBe(false);

    // 9S + 9H + 3C(BOM) is INVALID when BOM wildcard is locked
    const lockedWildTris = validateMeld(
      [
        createCard('SPADE', '9'),
        createCard('HEART', '9'),
        createCard('CLUB', '3', true),
      ],
      false
    );
    expect(lockedWildTris.isValid).toBe(false);

    // Natural meld containing a BOM card's OWN rank/suit (2C, 3C(BOM), 4C) is still valid!
    const naturalSeriWithBomCard = validateMeld(
      [
        createCard('CLUB', '2'),
        createCard('CLUB', '3', true),
        createCard('CLUB', '4'),
      ],
      false
    );
    expect(naturalSeriWithBomCard.isValid).toBe(true);
    expect(naturalSeriWithBomCard.isValidSeri).toBe(true);
    expect(naturalSeriWithBomCard.usesBom).toBe(false);
  });
});

describe('BOM Wildcard Gate: Requires SERI/ACE_SET in CP', () => {
  it('blocks BOM wildcard on first KOLAM take, hand partition, CEKI, and close until CP has a SERI', () => {
    const base = createMatch(THREE_PLAYERS, 77);
    const bomCard = createCard('CLUB', '2', true);

    // Hand has 8D, 2C(BOM), 9S, 9H, 5H, 6H, K_CLUB; Kolam top has 10D
    // Without SERI in CP, 8D + 2C(BOM) + 10D is NOT allowed to open CP!
    const stateNoCpSeri: GameState = {
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DRAW',
      isBomRevealed: true,
      bomIndicatorCard: createCard('HEART', '2', true),
      kolam: [
        {
          card: createCard('DIAMOND', '10'),
          discardedBy: 'p2',
          isLockedByBom: false,
          turnDiscarded: 3,
        },
      ],
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              cardPointArea: [],
              hand: [
                createCard('DIAMOND', '8'),
                bomCard,
                createCard('SPADE', '9'),
                createCard('HEART', '9'),
                createCard('HEART', '5'),
                createCard('HEART', '6'),
                createCard('CLUB', 'K'),
              ],
            }
          : p
      ),
    };

    // 1. First take from Kolam using BOM wildcard must be REJECTED
    expect(getKolamTakeValidation(stateNoCpSeri, 0, 0).valid).toBe(false);

    // 2. Hand partition without SERI in CP cannot use BOM as wildcard (all deadwood, BOM = -50!)
    const partLocked = findBestRegularPartition(
      [
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('DIAMOND', '10'),
        createCard('CLUB', 'K'),
      ],
      []
    );
    expect(partLocked.hasSeri).toBe(false);
    expect(partLocked.melds).toHaveLength(0);
    expect(partLocked.unusedBomPenalty).toBe(-50);

    // 3. Closing with BOM wildcard without SERI in CP must be REJECTED
    const closeLocked = getClosingOptions(
      [
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('DIAMOND', '10'),
        createCard('CLUB', 'K'),
      ],
      [],
      false
    );
    expect(closeLocked).toHaveLength(0);

    // 4. CEKI using BOM wildcard when player has NO natural SERI anywhere (only TRIS 9S-9H-9D and unrelated 6C, 2C(BOM), KD) must be REJECTED
    const cekiLocked = canDeclareCekiAfterDiscard(
      [
        createCard('SPADE', '9'),
        createCard('HEART', '9'),
        createCard('DIAMOND', '9'),
        createCard('CLUB', '6'),
        bomCard,
        createCard('DIAMOND', 'K'),
        createCard('HEART', '3'),
      ],
      '3_HEART',
      [],
      false,
      '2'
    );
    expect(cekiLocked.canCeki).toBe(false);

    // 4b. CEKI using BOM wildcard when player HAS a natural SERI in hand (4S-5S-6S) IS ALLOWED even without CP!
    const cekiWithHandSeri = canDeclareCekiAfterDiscard(
      [
        createCard('SPADE', '4'),
        createCard('SPADE', '5'),
        createCard('SPADE', '6'),
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('CLUB', 'K'),
        createCard('HEART', '3'),
      ],
      '3_HEART',
      [],
      false,
      '2'
    );
    expect(cekiWithHandSeri.canCeki).toBe(true);
    expect(cekiWithHandSeri.waitingCards.map((c) => c.id)).toContain('10_DIAMOND');

    // 5. Once a SERI is in CP, ALL BOM wildcard powers unlock immediately!
    const cpSeri = [
      createMeld(
        [createCard('HEART', '4'), createCard('HEART', '5'), createCard('HEART', '6')],
        'SERI'
      ),
    ];

    const stateWithCpSeri: GameState = {
      ...stateNoCpSeri,
      players: stateNoCpSeri.players.map((p, idx) =>
        idx === 0 ? { ...p, cardPointArea: cpSeri, hasTakenFromKolam: true } : p
      ),
    };
    expect(getKolamTakeValidation(stateWithCpSeri, 0, 0).valid).toBe(true);

    const partUnlocked = findBestRegularPartition(
      [
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('DIAMOND', '10'),
        createCard('CLUB', 'K'),
      ],
      cpSeri
    );
    expect(partUnlocked.melds).toHaveLength(1);
    expect(partUnlocked.unusedBomPenalty).toBe(0);

    const closeUnlocked = getClosingOptions(
      [
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('DIAMOND', '10'),
        createCard('CLUB', 'K'),
      ],
      cpSeri,
      true
    );
    expect(closeUnlocked.length).toBeGreaterThan(0);

    const cekiUnlocked = canDeclareCekiAfterDiscard(
      [
        createCard('DIAMOND', '8'),
        bomCard,
        createCard('CLUB', 'K'),
        createCard('HEART', '3'),
      ],
      '3_HEART',
      cpSeri,
      true,
      '2'
    );
    expect(cekiUnlocked.canCeki).toBe(true);
    expect(cekiUnlocked.waitingCards.map((c) => c.id)).toContain('10_DIAMOND');
  });

  it('immediately unlocks BOM wildcard in hand on the same turn a natural SERI is dropped to CP via KOLAM', () => {
    const base = createMatch(THREE_PLAYERS, 88);
    // Player has 5S, 6S (needs 7S for natural SERI) + 9H, 9D, 2C(BOM) (will become TRIS once CP has SERI!) + K_CLUB (closing card)
    let state: GameState = {
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DRAW',
      isBomRevealed: true,
      bomIndicatorCard: createCard('HEART', '2', true),
      kolam: [
        {
          card: createCard('SPADE', '7'),
          discardedBy: 'p2',
          isLockedByBom: false,
          turnDiscarded: 3,
        },
      ],
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              cardPointArea: [],
              hand: [
                createCard('SPADE', '5'),
                createCard('SPADE', '6'),
                createCard('HEART', '9'),
                createCard('DIAMOND', '9'),
                createCard('CLUB', '2', true),
                createCard('CLUB', 'K'),
              ],
            }
          : p
      ),
    };

    // Take 7S -> drops natural SERI 5-6-7 SPADE to CP -> BOM wildcard is now UNLOCKED!
    state = applyDrawAction(state, { type: 'TAKE_KOLAM', targetIndex: 0 });
    expect(state.players[0].cardPointArea).toHaveLength(1);

    // Can now close immediately using 9H + 9D + 2C(BOM) and K_CLUB as closing card!
    const closeOpts = getClosingOptions(
      state.players[0].hand,
      state.players[0].cardPointArea,
      true
    );
    expect(closeOpts.some((o) => o.closingCard.id === 'K_CLUB')).toBe(true);

    state = applyDiscardAction(state, { type: 'CLOSE_ROUND', closingCardId: 'K_CLUB' });
    expect(state.phase).toBe('ROUND_END');
    expect(state.lastRoundSummary?.closedByPlayerId).toBe('p0');
  });

  it('allows manually moving SERI and TRIS from hand to CP, unlocking Wildcard BOM without forfeiting pure status', () => {
    const base = createMatch(THREE_PLAYERS, 91);
    let state: GameState = {
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DISCARD',
      isBomRevealed: true,
      bomIndicatorCard: createCard('HEART', '2', true),
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hasTakenFromKolam: false,
              cardPointArea: [],
              hand: [
                createCard('SPADE', '4'),
                createCard('SPADE', '5'),
                createCard('SPADE', '6'),
                createCard('HEART', '9'),
                createCard('DIAMOND', '9'),
                createCard('CLUB', '2', true), // BOM!
                createCard('CLUB', 'K'),
              ],
            }
          : p
      ),
    };

    // Without any natural SERI in hand or CP, cannot lay 9H+9D+2C(BOM) as TRIS!
    const stateNoSeri: GameState = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [
                createCard('SPADE', '3'),
                createCard('DIAMOND', '7'),
                createCard('HEART', '9'),
                createCard('DIAMOND', '9'),
                createCard('CLUB', '2', true),
                createCard('CLUB', 'K'),
              ],
            }
          : p
      ),
    };
    const lockedTrisLay = validateLayMeldFromHand(stateNoSeri, 0, [
      '9_HEART',
      '9_DIAMOND',
      '2_CLUB',
    ]);
    expect(lockedTrisLay.valid).toBe(false);

    // Manually lay natural SERI 4S-5S-6S from hand to CP!
    state = applyLayMeldFromHand(state, ['4_SPADE', '5_SPADE', '6_SPADE']);
    expect(state.players[0].cardPointArea).toHaveLength(1);
    expect(state.players[0].cardPointArea[0].type).toBe('SERI');
    expect(state.players[0].hand).toHaveLength(4);
    expect(state.players[0].hasTakenFromKolam).toBe(false); // Pure status preserved!

    // Now Wildcard BOM IS unlocked -> manually lay 9H+9D+2C(BOM) as TRIS to CP!
    state = applyLayMeldFromHand(state, ['9_HEART', '9_DIAMOND', '2_CLUB']);
    expect(state.players[0].cardPointArea).toHaveLength(2);
    expect(state.players[0].cardPointArea[1].type).toBe('TRIS');
    expect(state.players[0].cardPointArea[1].usesBom).toBe(true);
    expect(state.players[0].hand).toHaveLength(1); // K_CLUB remains for closing!

    // Close with K_CLUB -> Pure Seri+Tris (+250 Flat)!
    state = applyDiscardAction(state, { type: 'CLOSE_ROUND', closingCardId: 'K_CLUB' });
    expect(state.phase).toBe('ROUND_END');
    expect(state.lastRoundSummary?.specialWin?.points).toBe(250);
  });

  it('counts SERI in hand (even when not moved to CP) to unlock BOM wildcard and score all melds (screenshot regression)', () => {
    // Exact screenshot hand: 6H-7H-8H-9H (SERI in hand, empty CP) + QC, QH, JS(BOM)
    const hand = [
      createCard('HEART', '6'),
      createCard('HEART', '7'),
      createCard('HEART', '8'),
      createCard('HEART', '9'),
      createCard('CLUB', 'Q'),
      createCard('HEART', 'Q'),
      createCard('SPADE', 'J', true), // BOM!
    ];

    const part = findBestRegularPartition(hand, []);
    expect(part.hasSeri).toBe(true);
    expect(part.melds).toHaveLength(2);
    expect(part.deadwood).toHaveLength(0);
    expect(part.unusedBomPenalty).toBe(0);
    expect(part.handMeldPoints).toBe(50); // 6+7+8+9 (20) + Q+Q+J (30) = +50
    expect(part.netHandScore).toBe(50);

    // Regular scoring at deck exhaustion when player also holds 1 deadwood card (3S = -5) -> +45, NO BOM penalty!
    const handWithOneDead = [...hand, createCard('SPADE', '3')];
    const partDead = findBestRegularPartition(handWithOneDead, []);
    expect(partDead.hasSeri).toBe(true);
    expect(partDead.melds).toHaveLength(2);
    expect(partDead.unusedBomPenalty).toBe(0);
    expect(partDead.deadwoodPenalty).toBe(-5);
    expect(partDead.netHandScore).toBe(45);
  });

  it('prevents manually laying ALL remaining cards during TURN_DISCARD (must keep 1 card to discard/close)', () => {
    const base = createMatch(THREE_PLAYERS, 92);
    const state: GameState = {
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DISCARD',
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [
                createCard('SPADE', '4'),
                createCard('SPADE', '5'),
                createCard('SPADE', '6'),
              ],
            }
          : p
      ),
    };

    const res = validateLayMeldFromHand(state, 0, ['4_SPADE', '5_SPADE', '6_SPADE']);
    expect(res.valid).toBe(false);
  });
});

describe('Turn 1 BOM Reveal & Retroactive Lock/Penalty (Efek Surut)', () => {
  it('reveals BOM after 1 full cycle, locks cards at/below Turn-1 BOM, and penalizes discarder', () => {
    let state = createMatch(THREE_PLAYERS, 123);
    // Force bomIndicatorCard to be J_CLUB (penalty -100) and put J_HEART in p1's hand
    const bomIndicator = createCard('CLUB', 'J', false);
    const turn1BomCard = createCard('HEART', 'J', false);

    state = {
      ...state,
      bomIndicatorCard: bomIndicator,
      players: state.players.map((p, idx) => {
        if (idx === 0) {
          return {
            ...p,
            hand: [
              createCard('SPADE', '2'),
              createCard('HEART', '4'),
              createCard('DIAMOND', '6'),
              createCard('CLUB', '8'),
              createCard('SPADE', '10'),
              createCard('HEART', 'Q'),
              createCard('DIAMOND', 'K'),
            ],
          };
        }
        if (idx === 1) {
          return {
            ...p,
            hand: [
              turn1BomCard,
              createCard('SPADE', '3'),
              createCard('HEART', '5'),
              createCard('DIAMOND', '7'),
              createCard('CLUB', '9'),
              createCard('SPADE', 'Q'),
              createCard('CLUB', '2'),
            ],
          };
        }
        return {
          ...p,
          hand: [
            createCard('DIAMOND', '2'),
            createCard('CLUB', '4'),
            createCard('SPADE', '6'),
            createCard('HEART', '8'),
            createCard('DIAMOND', '10'),
            createCard('CLUB', 'Q'),
            createCard('SPADE', 'K'),
          ],
        };
      }),
    };

    // Turn 0 (p0): draw kocokan & discard 2_SPADE (non-BOM)
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '2_SPADE',
      declareCeki: false,
    });
    expect(state.isBomRevealed).toBe(false);
    expect(state.kolam).toHaveLength(1);
    expect(state.kolam[0].isLockedByBom).toBe(false);

    // Turn 1 (p1): draw kocokan & unknowingly discard J_HEART (future BOM!)
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: 'J_HEART',
      declareCeki: false,
    });
    expect(state.isBomRevealed).toBe(false);
    expect(state.players[1].bomDiscardPenalty).toBe(0); // Not penalized yet!

    // Turn 2 (p2): draw kocokan & discard 4_CLUB (distinct rank in Putaran 1!) -> completes 1 full cycle!
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '4_CLUB',
      declareCeki: false,
    });

    // BOM is now revealed!
    expect(state.isBomRevealed).toBe(true);
    expect(state.bomIndicatorCard.isBom).toBe(true);

    // Kolam: [0]=2_SPADE (locked!), [1]=J_HEART (BOM & locked!), [2]=2_DIAMOND (unlocked!)
    expect(state.kolam[0].isLockedByBom).toBe(true);
    expect(state.kolam[1].card.isBom).toBe(true);
    expect(state.kolam[1].isLockedByBom).toBe(true);
    expect(state.kolam[2].isLockedByBom).toBe(false);

    // Retroactive penalty of -100 applied to p1!
    expect(state.players[1].bomDiscardPenalty).toBe(-100);
    expect(state.players[0].bomDiscardPenalty).toBe(0);
    expect(state.players[2].bomDiscardPenalty).toBe(0);
  });

  it('forbids discarding duplicate ranks during Putaran 1 (e.g. A, Q, 8 -> player 4 cannot discard A, Q, or 8)', () => {
    let state = createMatch(FOUR_PLAYERS, 105);
    state = {
      ...state,
      players: state.players.map((p, idx) => {
        if (idx === 0) {
          return {
            ...p,
            hand: [
              createCard('SPADE', 'A'),
              createCard('HEART', '2'),
              createCard('DIAMOND', '3'),
              createCard('CLUB', '4'),
              createCard('SPADE', '5'),
              createCard('HEART', '6'),
              createCard('DIAMOND', '7'),
            ],
          };
        }
        if (idx === 1) {
          return {
            ...p,
            hand: [
              createCard('HEART', 'Q'),
              createCard('CLUB', '2'),
              createCard('SPADE', '3'),
              createCard('HEART', '4'),
              createCard('DIAMOND', '5'),
              createCard('CLUB', '6'),
              createCard('SPADE', '7'),
            ],
          };
        }
        if (idx === 2) {
          return {
            ...p,
            hand: [
              createCard('DIAMOND', '8'),
              createCard('SPADE', '2'),
              createCard('HEART', '3'),
              createCard('DIAMOND', '4'),
              createCard('CLUB', '5'),
              createCard('SPADE', '6'),
              createCard('HEART', '7'),
            ],
          };
        }
        return {
          ...p,
          hand: [
            createCard('CLUB', 'A'),
            createCard('SPADE', 'Q'),
            createCard('CLUB', '8'),
            createCard('HEART', '5'),
            createCard('DIAMOND', '9'),
            createCard('CLUB', '10'),
            createCard('SPADE', 'K'),
          ],
        };
      }),
    };

    // P0 discards A_SPADE
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: 'A_SPADE', declareCeki: false });

    // P1 discards Q_HEART
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: 'Q_HEART', declareCeki: false });

    // P2 discards 8_DIAMOND
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: '8_DIAMOND', declareCeki: false });

    // Now P3's turn in Putaran 1: turn1DiscardedRanks = ['A', 'Q', '8']
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    expect(state.turn1DiscardedRanks).toEqual(['A', 'Q', '8']);

    // P3 CANNOT discard A, Q, or 8!
    expect(canDiscardCardInTurn1(state, state.players[3], 'A_CLUB').allowed).toBe(false);
    expect(canDiscardCardInTurn1(state, state.players[3], 'Q_SPADE').allowed).toBe(false);
    expect(canDiscardCardInTurn1(state, state.players[3], '8_CLUB').allowed).toBe(false);
    expect(() =>
      applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: 'A_CLUB', declareCeki: false })
    ).toThrow();
    expect(() =>
      applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: 'Q_SPADE', declareCeki: false })
    ).toThrow();
    expect(() =>
      applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: '8_CLUB', declareCeki: false })
    ).toThrow();

    // P3 CAN discard 5_HEART -> completes Putaran 1 & reveals BOM!
    state = applyDiscardAction(state, { type: 'DISCARD_NORMAL', cardId: '5_HEART', declareCeki: false });
    expect(state.isBomRevealed).toBe(true);

    // Putaran 2: discarding duplicate ranks (e.g. A, Q, 8) is now allowed again!
    expect(canDiscardCardInTurn1(state, state.players[3], 'A_CLUB').allowed).toBe(true);
  });

  it('forbids taking cards from KOLAM during Putaran 1 and unlocks KOLAM in Putaran 2', () => {
    let state = createMatch(THREE_PLAYERS, 606);
    state = {
      ...state,
      bomIndicatorCard: createCard('CLUB', 'A', false),
      players: state.players.map((p, idx) => {
        if (idx === 0) {
          return {
            ...p,
            hand: [
              createCard('SPADE', '4'),
              createCard('HEART', '2'),
              createCard('DIAMOND', '3'),
              createCard('CLUB', '5'),
              createCard('SPADE', '8'),
              createCard('HEART', '10'),
              createCard('DIAMOND', 'K'),
            ],
          };
        }
        if (idx === 1) {
          return {
            ...p,
            hand: [
              createCard('SPADE', '2'),
              createCard('SPADE', '3'), // Would form 2-3-4 SPADE with 4_SPADE from Kolam!
              createCard('HEART', '6'),
              createCard('DIAMOND', '7'),
              createCard('CLUB', '9'),
              createCard('HEART', 'J'),
              createCard('CLUB', 'Q'),
            ],
          };
        }
        return {
          ...p,
          hand: [
            createCard('HEART', '5'),
            createCard('DIAMOND', '6'),
            createCard('CLUB', '7'),
            createCard('SPADE', '9'),
            createCard('DIAMOND', '10'),
            createCard('SPADE', 'J'),
            createCard('HEART', 'K'),
          ],
        };
      }),
    };

    // P0 discards 4_SPADE in Putaran 1
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '4_SPADE',
      declareCeki: false,
    });

    // P1's turn in Putaran 1: even with 2S+3S in hand, CANNOT take 4S from Kolam!
    const turn1Kolam = getKolamTakeValidation(state, 1, 0);
    expect(turn1Kolam.valid).toBe(false);
    expect(turn1Kolam.reason).toContain('Putaran 1');
    expect(() => applyDrawAction(state, { type: 'TAKE_KOLAM', targetIndex: 0 })).toThrow();

    // P1 and P2 draw from Kocokan and finish Putaran 1
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '6_HEART',
      declareCeki: false,
    });
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '5_HEART',
      declareCeki: false,
    });

    // Putaran 2 begins (BOM revealed, P0's turn) -> KOLAM is now unlocked!
    expect(state.isBomRevealed).toBe(true);
    // Advance to P1's turn in Putaran 2 so P1 can legally take 4_SPADE (index 0, depth 4 <= 7)
    state = applyDrawAction(state, { type: 'DRAW_KOCOKAN' });
    state = applyDiscardAction(state, {
      type: 'DISCARD_NORMAL',
      cardId: '2_HEART',
      declareCeki: false,
    });
    expect(getKolamTakeValidation(state, 1, 0).valid).toBe(true);
  });
});

describe('KOLAM Access Rules (Depth 7, BOM Lock, SERI Gate)', () => {
  function makeKolamState(): GameState {
    const base = createMatch(THREE_PLAYERS, 7);
    const kolamCards = [
      createCard('SPADE', '2'), // idx 0 (depth 8)
      createCard('SPADE', '3'), // idx 1 (depth 7)
      createCard('HEART', '9'), // idx 2 (depth 6)
      createCard('DIAMOND', '5'), // idx 3 (depth 5)
      createCard('CLUB', 'K'), // idx 4 (depth 4)
      createCard('HEART', '4'), // idx 5 (depth 3)
      createCard('DIAMOND', '8'), // idx 6 (depth 2)
      createCard('CLUB', '9'), // idx 7 (depth 1, top)
    ];

    return {
      ...base,
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', 'A', true),
      kolam: kolamCards.map((card, i) => ({
        card,
        discardedBy: 'p2',
        isLockedByBom: false,
        turnDiscarded: i,
      })),
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [
                createCard('SPADE', '4'),
                createCard('SPADE', '5'), // pairs with 3_SPADE (idx 1, depth 7) or 2_SPADE (depth 8)
                createCard('SPADE', '9'),
                createCard('DIAMOND', '9'), // would form TRIS with 9_CLUB (idx 7), NOT SERI!
                createCard('HEART', '2'),
                createCard('CLUB', '6'),
                createCard('DIAMOND', 'Q'),
              ],
              cardPointArea: [],
            }
          : p
      ),
    };
  }

  it('rejects depth >= 8 and rejects TRIS-only first take when CP has no SERI', () => {
    const state = makeKolamState();

    // Depth 8 rejected even though 2_SPADE could pair with 3_SPADE+4_SPADE
    const depth8 = getKolamTakeValidation(state, 0, 0);
    expect(depth8.valid).toBe(false);

    // Depth 1 (9_CLUB) only forms TRIS (9S, 9D, 9C) -> rejected because no SERI in CP yet!
    const trisFirst = getKolamTakeValidation(state, 0, 7);
    expect(trisFirst.valid).toBe(false);

    // Depth 7 (3_SPADE) forms SERI 3-4-5 SPADE -> VALID!
    const seriDepth7 = getKolamTakeValidation(state, 0, 1);
    expect(seriDepth7.valid).toBe(true);
    expect(seriDepth7.depth).toBe(7);
  });

  it('allows TRIS take after player already has SERI in CP, and blocks taking across BOM lock', () => {
    let state = makeKolamState();

    // Give p0 an existing SERI in CP
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              cardPointArea: [
                createMeld(
                  [
                    createCard('HEART', '6'),
                    createCard('HEART', '7'),
                    createCard('HEART', '8'),
                  ],
                  'SERI'
                ),
              ],
            }
          : p
      ),
    };

    // Now taking 9_CLUB for TRIS is VALID!
    const trisAfterSeri = getKolamTakeValidation(state, 0, 7);
    expect(trisAfterSeri.valid).toBe(true);

    // Lock index 4 (as if BOM was dropped at idx 4) -> taking idx 1 (depth 7) must fail!
    state = {
      ...state,
      kolam: state.kolam.map((it, idx) =>
        idx <= 4 ? { ...it, isLockedByBom: true } : it
      ),
    };
    const blockedByBom = getKolamTakeValidation(state, 0, 1);
    expect(blockedByBom.valid).toBe(false);
  });

  it('requires at least 2 cards from hand in the formed meld when taking from KOLAM', () => {
    const base = createMatch(THREE_PLAYERS, 505);

    const makeScenario = (hand: ReturnType<typeof createCard>[], kolamCards: ReturnType<typeof createCard>[], withCpSeri = false): GameState => ({
      ...base,
      currentTurnIndex: 0,
      phase: 'TURN_DRAW',
      isBomRevealed: true,
      bomIndicatorCard: createCard('CLUB', 'A', true),
      kolam: kolamCards.map((card, i) => ({
        card,
        discardedBy: 'p2',
        isLockedByBom: false,
        turnDiscarded: i,
      })),
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              cardPointArea: withCpSeri
                ? [
                    createMeld(
                      [createCard('HEART', '6'), createCard('HEART', '7'), createCard('HEART', '8')],
                      'SERI'
                    ),
                  ]
                : [],
              hand,
            }
          : p
      ),
    });

    // Example 1: Hand [2S, 3S, ...] + Kolam [4S] -> 2 cards from hand -> ALLOWED!
    const ex1 = makeScenario(
      [createCard('SPADE', '2'), createCard('SPADE', '3'), createCard('CLUB', 'K')],
      [createCard('SPADE', '4')]
    );
    expect(getKolamTakeValidation(ex1, 0, 0).valid).toBe(true);

    // Example 2: Hand [2S, ...] + Kolam [3S, 4S] -> only 1 card from hand -> REJECTED!
    const ex2 = makeScenario(
      [createCard('SPADE', '2'), createCard('CLUB', 'K'), createCard('HEART', '9')],
      [createCard('SPADE', '3'), createCard('SPADE', '4')]
    );
    const val2 = getKolamTakeValidation(ex2, 0, 0);
    expect(val2.valid).toBe(false);
    expect(val2.reason).toContain('2 kartu dari tangan');

    // Example 3: Hand [2S, 5S, ...] + Kolam [3S, 4S] -> 2 cards from hand (2S, 5S) -> ALLOWED (2-3-4-5 SPADE)!
    const ex3 = makeScenario(
      [createCard('SPADE', '2'), createCard('SPADE', '5'), createCard('CLUB', 'K')],
      [createCard('SPADE', '3'), createCard('SPADE', '4')]
    );
    const val3 = getKolamTakeValidation(ex3, 0, 0);
    expect(val3.valid).toBe(true);
    expect(val3.meldOptions[0].cards.map((c) => c.id)).toEqual([
      '2_SPADE',
      '3_SPADE',
      '4_SPADE',
      '5_SPADE',
    ]);

    // TRIS check (with SERI in CP): Hand [9S] + Kolam [9H, 9D] -> REJECTED; Hand [9S, 9C] + Kolam [9H, 9D] -> ALLOWED!
    const exTris1 = makeScenario(
      [createCard('SPADE', '9'), createCard('CLUB', 'K')],
      [createCard('HEART', '9'), createCard('DIAMOND', '9')],
      true
    );
    expect(getKolamTakeValidation(exTris1, 0, 0).valid).toBe(false);

    const exTris2 = makeScenario(
      [createCard('SPADE', '9'), createCard('CLUB', '9'), createCard('CLUB', 'K')],
      [createCard('HEART', '9'), createCard('DIAMOND', '9')],
      true
    );
    expect(getKolamTakeValidation(exTris2, 0, 0).valid).toBe(true);
  });
});

describe('CEKI Declaration, Suapan Penalty & Closing Edge Cases', () => {
  it('enforces Spec 3E.3: 7 fully-melded cards with 0 leftover cannot close yet', () => {
    const sevenMelded = [
      createCard('SPADE', '3'),
      createCard('SPADE', '4'),
      createCard('SPADE', '5'),
      createCard('SPADE', '6'),
      createCard('HEART', '9'),
      createCard('DIAMOND', '9'),
      createCard('CLUB', '9'),
    ];
    // Cannot close yet because removing any card leaves 6 cards where 3+3 or wait:
    // Removing 3_SPADE leaves 4-5-6 SPADE + 9-9-9 = 6 cards! Wait - that CAN close!
    // Let's test a 7-card hand where removing ANY 1 card breaks a meld:
    // Actually 3+3+1? No, Spec 3E.3 example is 7 cards on a turn where you have 7 cards total
    // after taking or 6 cards = 3+3 (no 7th closing card!).
    const sixExactMelds = [
      createCard('SPADE', '4'),
      createCard('SPADE', '5'),
      createCard('SPADE', '6'),
      createCard('HEART', '9'),
      createCard('DIAMOND', '9'),
      createCard('CLUB', '9'),
    ];
    expect(getClosingOptions(sixExactMelds, [], false)).toHaveLength(0);

    // Once player draws 1 extra card (7 cards = 3 + 3 + 1), closing IS allowed!
    const sevenWithClosingCard = [...sixExactMelds, createCard('CLUB', '2')];
    expect(getClosingOptions(sevenWithClosingCard, [], false).length).toBeGreaterThan(0);

    // Also verify 7-card hand of 4-card SERI + 3-card TRIS CAN close by dropping end of 4-card SERI (3_SPADE or 6_SPADE)
    expect(getClosingOptions(sevenMelded, [], false).length).toBe(2);
  });

  it('fines left neighbor on CEKI suapan ONLY when CEKI was declared beforehand', () => {
    const buildScenario = (declaredCeki: boolean): GameState => {
      const base = createMatch(THREE_PLAYERS, 55);
      // p0 is active; left neighbor of p0 in 3-player game is p2!
      return {
        ...base,
        currentTurnIndex: 0,
        turnCountInRound: 4,
        isBomRevealed: true,
        bomIndicatorCard: createCard('CLUB', '2', true),
        kolam: [
          {
            card: createCard('SPADE', '7'), // p2 just discarded 7_SPADE!
            discardedBy: 'p2',
            isLockedByBom: false,
            turnDiscarded: 3,
          },
        ],
        players: base.players.map((p, idx) =>
          idx === 0
            ? {
                ...p,
                isCeki: declaredCeki,
                hasTakenFromKolam: true,
                initialDealBonus: 0,
                roundBonusPoints: 0,
                cardPointArea: [
                  createMeld(
                    [
                      createCard('HEART', '3'),
                      createCard('HEART', '4'),
                      createCard('HEART', '5'),
                    ],
                    'SERI'
                  ),
                ],
                // Hand has 5S, 6S (waiting for 7S to form SERI 5-6-7S) + K_CLUB (closing card, tier 100!)
                hand: [
                  createCard('SPADE', '5'),
                  createCard('SPADE', '6'),
                  createCard('CLUB', 'K'),
                ],
              }
            : {
                ...p,
                initialDealBonus: 0,
                roundBonusPoints: 0,
              }
        ),
      };
    };

    // Case 1: Declared CEKI -> p2 fined -100 (closing card is K_CLUB)
    let stateDeclared = buildScenario(true);
    stateDeclared = applyDrawAction(stateDeclared, { type: 'TAKE_KOLAM', targetIndex: 0 });
    stateDeclared = applyDiscardAction(stateDeclared, {
      type: 'CLOSE_ROUND',
      closingCardId: 'K_CLUB',
    });

    expect(stateDeclared.phase).toBe('ROUND_END');
    expect(stateDeclared.lastRoundSummary?.cekiFeedEvent).toEqual({
      feederId: 'p2',
      winnerId: 'p0',
      penalty: 100,
    });
    const p2BreakdownDeclared = stateDeclared.lastRoundSummary!.breakdowns.find(
      (b) => b.playerId === 'p2'
    )!;
    expect(p2BreakdownDeclared.cekiFeedPenalty).toBe(-100);

    // Case 2: Forgot to declare CEKI -> p0 still closes & wins, p2 gets 0 feed penalty!
    let stateForgot = buildScenario(false);
    stateForgot = applyDrawAction(stateForgot, { type: 'TAKE_KOLAM', targetIndex: 0 });
    stateForgot = applyDiscardAction(stateForgot, {
      type: 'CLOSE_ROUND',
      closingCardId: 'K_CLUB',
    });

    expect(stateForgot.phase).toBe('ROUND_END');
    expect(stateForgot.lastRoundSummary?.closedByPlayerId).toBe('p0');
    expect(stateForgot.lastRoundSummary?.cekiFeedEvent).toBeNull();
    const p2BreakdownForgot = stateForgot.lastRoundSummary!.breakdowns.find(
      (b) => b.playerId === 'p2'
    )!;
    expect(p2BreakdownForgot.cekiFeedPenalty).toBe(0);
  });

  it('detects ready-hand accurately for CEKI declaration', () => {
    // 4 cards in hand (after drawing) with 1 SERI in CP: 5S, 6S, K_CLUB, 3_DIAMOND
    // Discarding 3_DIAMOND leaves 5S, 6S, K_CLUB -> waiting on 4S or 7S -> CAN CEKI!
    const cp = [
      createMeld(
        [createCard('HEART', '3'), createCard('HEART', '4'), createCard('HEART', '5')],
        'SERI'
      ),
    ];
    const hand = [
      createCard('SPADE', '5'),
      createCard('SPADE', '6'),
      createCard('CLUB', 'K'),
      createCard('DIAMOND', '3'),
    ];
    const res = canDeclareCekiAfterDiscard(hand, '3_DIAMOND', cp, true, null);
    expect(res.canCeki).toBe(true);
    expect(res.waitingCards.map((c) => c.id)).toContain('4_SPADE');
    expect(res.waitingCards.map((c) => c.id)).toContain('7_SPADE');

    // Discarding 5_SPADE leaves 6S, K_CLUB, 3_DIAMOND -> NOT ready!
    const resBad = canDeclareCekiAfterDiscard(hand, '5_SPADE', cp, true, null);
    expect(resBad.canCeki).toBe(false);
  });
});

describe('Scoring, Special Wins (250/300) & Salip Poin Reset', () => {
  function makePlayer(overrides: Partial<Player> & { id: string; name: string }): Player {
    return {
      isBot: false,
      seatIndex: 0,
      hand: [],
      cardPointArea: [],
      hasTakenFromKolam: false,
      isCeki: false,
      roundBonusPoints: 0,
      initialDealBonus: 0,
      bomDiscardPenalty: 0,
      cekiFeedPenalty: 0,
      totalScore: 0,
      ...overrides,
    };
  }

  it('awards +300 Flat for Full Tris Murni and zeros opponents', () => {
    const closerMelds = [
      createMeld(
        [createCard('SPADE', '8'), createCard('HEART', '8'), createCard('DIAMOND', '8')],
        'TRIS',
        '',
        false
      ),
      createMeld(
        [createCard('SPADE', 'A'), createCard('HEART', 'A'), createCard('DIAMOND', 'A')],
        'ACE_SET',
        '',
        false
      ),
    ];

    const p0 = makePlayer({ id: 'p0', name: 'Andi', seatIndex: 0, hasTakenFromKolam: false });
    const p1 = makePlayer({
      id: 'p1',
      name: 'Budi',
      seatIndex: 1,
      hasTakenFromKolam: true,
      cardPointArea: [
        createMeld(
          [createCard('DIAMOND', 'J'), createCard('DIAMOND', 'Q'), createCard('DIAMOND', 'K')],
          'SERI'
        ),
      ],
      initialDealBonus: 100,
    });
    const p2 = makePlayer({ id: 'p2', name: 'Citra', seatIndex: 2 });

    const { summary } = evaluateRoundScores({
      gameNumber: 1,
      players: [p0, p1, p2],
      closedByPlayerId: 'p0',
      closingCard: createCard('CLUB', 'A'), // Should NOT add +150 closing bonus on special win!
      closingMelds: closerMelds,
      specialWinType: 'FULL_TRIS_300',
      cekiFeedEvent: null,
    });

    expect(summary.specialWin).toEqual({
      winnerId: 'p0',
      type: 'FULL_TRIS_300',
      points: 300,
    });
    expect(summary.breakdowns.find((b) => b.playerId === 'p0')!.roundScore).toBe(300);
    expect(summary.breakdowns.find((b) => b.playerId === 'p1')!.roundScore).toBe(0);
    expect(summary.breakdowns.find((b) => b.playerId === 'p2')!.roundScore).toBe(0);
  });

  it('awards +250 Flat for Pure Seri / Seri+Tris Murni and zeros opponents', () => {
    const closerMelds = [
      createMeld(
        [createCard('SPADE', '4'), createCard('SPADE', '5'), createCard('SPADE', '6')],
        'SERI'
      ),
      createMeld(
        [createCard('HEART', 'K'), createCard('DIAMOND', 'K'), createCard('CLUB', 'K')],
        'TRIS'
      ),
    ];

    const p0 = makePlayer({ id: 'p0', name: 'Andi', seatIndex: 0, hasTakenFromKolam: false });
    const p1 = makePlayer({ id: 'p1', name: 'Budi', seatIndex: 1 });
    const p2 = makePlayer({ id: 'p2', name: 'Citra', seatIndex: 2 });

    const { summary } = evaluateRoundScores({
      gameNumber: 1,
      players: [p0, p1, p2],
      closedByPlayerId: 'p0',
      closingCard: createCard('CLUB', '3'),
      closingMelds: closerMelds,
      specialWinType: 'PURE_SERI_250',
      cekiFeedEvent: null,
    });

    expect(summary.specialWin?.points).toBe(250);
    expect(summary.breakdowns.find((b) => b.playerId === 'p0')!.roundScore).toBe(250);
    expect(summary.breakdowns.find((b) => b.playerId === 'p1')!.roundScore).toBe(0);
  });

  it('penalizes ALL cards (even TRIS) when player has no SERI, and penalizes unused BOM', () => {
    const p0 = makePlayer({
      id: 'p0',
      name: 'Closer',
      seatIndex: 0,
      hasTakenFromKolam: true,
      cardPointArea: [
        createMeld(
          [createCard('SPADE', '4'), createCard('SPADE', '5'), createCard('SPADE', '6')],
          'SERI'
        ),
      ],
    });
    // p1 has a TRIS of Queens + 1 unused BOM (Ace = -150), NO SERI!
    const p1 = makePlayer({
      id: 'p1',
      name: 'NoSeri',
      seatIndex: 1,
      hand: [
        createCard('SPADE', 'Q'),
        createCard('HEART', 'Q'),
        createCard('DIAMOND', 'Q'),
        createCard('CLUB', 'A', true), // unused BOM A -> -150
      ],
    });
    const p2 = makePlayer({ id: 'p2', name: 'Other', seatIndex: 2, hand: [createCard('HEART', '3')] });

    const { summary } = evaluateRoundScores({
      gameNumber: 1,
      players: [p0, p1, p2],
      closedByPlayerId: 'p0',
      closingCard: createCard('HEART', 'J'), // +100 closing bonus
      closingMelds: [],
      specialWinType: null,
      cekiFeedEvent: null,
    });

    const b0 = summary.breakdowns.find((b) => b.playerId === 'p0')!;
    expect(b0.meldPoints).toBe(15); // 4, 5, 6 = 5+5+5
    expect(b0.closingBonus).toBe(100);
    expect(b0.roundScore).toBe(115);

    const b1 = summary.breakdowns.find((b) => b.playerId === 'p1')!;
    expect(b1.hasSeri).toBe(false);
    expect(b1.meldPoints).toBe(0);
    expect(b1.deadwoodPenalty).toBe(-30); // Q, Q, Q = -10 * 3
    expect(b1.unusedBomPenalty).toBe(-150); // A BOM = -150
    expect(b1.roundScore).toBe(-180);
  });

  it('triggers Salip Poin (overtake reset to 0) and sets next game starter to highest round scorer', () => {
    const p0 = makePlayer({
      id: 'p0',
      name: 'Andi',
      seatIndex: 0,
      totalScore: 200,
      hasTakenFromKolam: true,
      cardPointArea: [
        createMeld(
          [createCard('SPADE', 'J'), createCard('SPADE', 'Q'), createCard('SPADE', 'K')],
          'SERI'
        ),
      ],
    });
    const p1 = makePlayer({
      id: 'p1',
      name: 'Budi',
      seatIndex: 1,
      totalScore: 250, // Ahead of Andi before this round!
      hand: [createCard('CLUB', '2')], // -5 -> candidate total 245
    });
    const p2 = makePlayer({
      id: 'p2',
      name: 'Citra',
      seatIndex: 2,
      totalScore: 500,
      hand: [createCard('CLUB', '3')], // -5 -> candidate total 495 (not overtaken by Andi's 330)
    });

    const { updatedPlayers, summary } = evaluateRoundScores({
      gameNumber: 2,
      players: [p0, p1, p2],
      closedByPlayerId: 'p0',
      closingCard: createCard('DIAMOND', 'Q'), // +100 -> Andi roundScore = +130, newTotal = 330 > Budi's 245!
      closingMelds: [],
      specialWinType: null,
      cekiFeedEvent: null,
    });

    expect(summary.overtakes).toHaveLength(1);
    expect(summary.overtakes[0].overtakerId).toBe('p0');
    expect(summary.overtakes[0].targetId).toBe('p1');

    // Budi was overtaken -> totalScore reset to 0!
    expect(updatedPlayers.find((p) => p.id === 'p1')!.totalScore).toBe(0);
    // Andi keeps 330, Citra keeps 495
    expect(updatedPlayers.find((p) => p.id === 'p0')!.totalScore).toBe(330);
    expect(updatedPlayers.find((p) => p.id === 'p2')!.totalScore).toBe(495);
    // Next starter is Andi (highest round score)
    expect(summary.nextStarterId).toBe('p0');
  });

  it('enforces Salip Poin only on POSITIVE-score targets (never overtakes minus players, allows minus->plus overtaking a plus player)', () => {
    // Case 1 (User's exact example): Game 1 P1=400, P2=-50 -> Game 2 P1 drops -100 to 300, P2 gains +400 to 350 -> P1 IS overtaken and reset to 0!
    const p1Plus = makePlayer({
      id: 'p1',
      name: 'P1',
      seatIndex: 0,
      totalScore: 400,
      bomDiscardPenalty: -100, // ends at 300 (> 0)
    });
    const p2FromMinus = makePlayer({
      id: 'p2',
      name: 'P2',
      seatIndex: 1,
      totalScore: -50,
      hasTakenFromKolam: true,
      initialDealBonus: 250, // +150 closing bonus = +400 -> new total = 350 > 300!
      cardPointArea: [
        createMeld(
          [createCard('SPADE', '2'), createCard('SPADE', '3'), createCard('SPADE', '4')],
          'SERI'
        ),
      ],
    });
    const p3 = makePlayer({ id: 'p3', name: 'P3', seatIndex: 2, totalScore: 0 });

    const resAllowed = evaluateRoundScores({
      gameNumber: 2,
      players: [p1Plus, p2FromMinus, p3],
      closedByPlayerId: 'p2',
      closingCard: createCard('CLUB', 'A'), // +150 closing + 15 meld + 250 initial = +415 -> total 365 > 300
      closingMelds: [],
      specialWinType: null,
      cekiFeedEvent: null,
    });
    expect(resAllowed.summary.overtakes).toHaveLength(1);
    expect(resAllowed.summary.overtakes[0].targetId).toBe('p1');
    expect(resAllowed.updatedPlayers.find((p) => p.id === 'p1')!.totalScore).toBe(0);

    // Case 2: Target has MINUS score (-20), overtaker starts -100 and becomes PLUS (+80) -> CANNOT overtake a minus player!
    const targetMinus = makePlayer({
      id: 'p1',
      name: 'P1',
      seatIndex: 0,
      totalScore: -20,
      hand: [createCard('CLUB', '2')], // -5 -> -25
    });
    const overtakerPlus = makePlayer({
      id: 'p2',
      name: 'P2',
      seatIndex: 1,
      totalScore: -100,
      hasTakenFromKolam: true,
      cardPointArea: [
        createMeld(
          [createCard('SPADE', 'J'), createCard('SPADE', 'Q'), createCard('SPADE', 'K')],
          'SERI'
        ),
      ],
    });
    const resTargetMinus = evaluateRoundScores({
      gameNumber: 2,
      players: [targetMinus, overtakerPlus, p3],
      closedByPlayerId: 'p2',
      closingCard: createCard('CLUB', 'A'), // +180 -> total +80 > -25, but target was MINUS!
      closingMelds: [],
      specialWinType: null,
      cekiFeedEvent: null,
    });
    expect(resTargetMinus.summary.overtakes).toHaveLength(0);
    expect(resTargetMinus.updatedPlayers.find((p) => p.id === 'p1')!.totalScore).toBe(-25);

    // Case 3: Target previously PLUS (+50) drops to MINUS (-50) while overtaker passes them -> target is now MINUS so NOT reset to 0!
    const targetDropsToMinus = makePlayer({
      id: 'p1',
      name: 'P1',
      seatIndex: 0,
      totalScore: 50,
      bomDiscardPenalty: -100, // ends at -50 (MINUS!)
    });
    const overtaker2 = makePlayer({
      id: 'p2',
      name: 'P2',
      seatIndex: 1,
      totalScore: -20,
      hasTakenFromKolam: true,
      cardPointArea: [
        createMeld(
          [createCard('HEART', '2'), createCard('HEART', '3'), createCard('HEART', '4')],
          'SERI'
        ),
      ],
    });
    const resDroppedMinus = evaluateRoundScores({
      gameNumber: 2,
      players: [targetDropsToMinus, overtaker2, p3],
      closedByPlayerId: 'p2',
      closingCard: createCard('CLUB', '5'), // +65 -> total +45 > -50, but target is now MINUS!
      closingMelds: [],
      specialWinType: null,
      cekiFeedEvent: null,
    });
    expect(resDroppedMinus.summary.overtakes).toHaveLength(0);
    expect(resDroppedMinus.updatedPlayers.find((p) => p.id === 'p1')!.totalScore).toBe(-50);
  });

  it('advances to Game 2 with highest round scorer going first and detects MATCH_END at 1000', () => {
    let state = createMatch(THREE_PLAYERS, 10);
    // Force p1 to win Game 1 by manually finalizing through a legal close
    const p1Seri = createMeld(
      [createCard('HEART', '4'), createCard('HEART', '5'), createCard('HEART', '6')],
      'SERI'
    );
    state = {
      ...state,
      currentTurnIndex: 1,
      phase: 'TURN_DISCARD',
      players: state.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              hasTakenFromKolam: true,
              cardPointArea: [p1Seri],
              hand: [createCard('CLUB', 'A')],
            }
          : p
      ),
    };
    state = applyDiscardAction(state, { type: 'CLOSE_ROUND', closingCardId: 'A_CLUB' });
    expect(state.phase).toBe('ROUND_END');
    expect(state.lastRoundSummary?.nextStarterId).toBe('p1');

    const game2 = advanceToNextRound(state, 20);
    expect(game2.gameNumber).toBe(2);
    expect(game2.currentTurnIndex).toBe(1); // p1 starts Game 2!
    expect(game2.players[1].totalScore).toBe(state.players[1].totalScore);
  });
});
