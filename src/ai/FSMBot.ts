import {
  BotLevel,
  canDeclareCekiAfterDiscard,
  DiscardAction,
  DrawAction,
  findBestRegularPartition,
  formatCardShort,
  GameState,
  getCardPointValue,
  getClosingOptions,
  getRightPlayerIndex,
  Player,
} from '../engine';
import { CekiBotAI, getBotLevelLabel } from './types';
import {
  computeCardSynergy,
  evaluateDiscardCandidates,
  getLegalKolamOptions,
  getLegalNormalDiscardCards,
  pickBestClosingOption,
} from './utils';

type FSMState =
  | 'STATE_CHECK_KOLAM'
  | 'STATE_DRAW_KOCOKAN'
  | 'STATE_EVALUATE_HAND'
  | 'STATE_CLOSE_OR_CEKI'
  | 'STATE_ANTI_FEED'
  | 'STATE_DISCARD_DEADWOOD';

/**
 * Finite State Machine (FSM) Bot AI with configurable skill level:
 * - LOW: Purely reactive greedy transitions (any depth kolam, ignores BOM & opponent CEKI).
 * - MEDIUM: Depth-bounded kolam (<= 3), protects BOM cards, sheds lowest-synergy deadwood.
 * - HIGH: Adds instant-close priority, unseen-out CEKI selection, BOM protection, and anti-feed state.
 */
export class FSMBot implements CekiBotAI {
  readonly difficulty = 'EASY_FSM' as const;
  readonly level: BotLevel;
  readonly label: string;
  lastThought = '';
  private currentState: FSMState = 'STATE_CHECK_KOLAM';

  constructor(level: BotLevel = 'MEDIUM') {
    this.level = level;
    this.label = `FSM (${getBotLevelLabel(level)})`;
  }

  decideDraw(state: GameState, bot: Player): DrawAction {
    this.currentState = 'STATE_CHECK_KOLAM';
    const kolamOptions = getLegalKolamOptions(state, bot);

    if (kolamOptions.length > 0) {
      // MEDIUM & HIGH check instant close first
      if (this.level !== 'LOW') {
        const instant = kolamOptions.find((o) => o.allowsInstantClose);
        if (instant) {
          this.lastThought = `[FSM-${this.level}:INSTANT_CLOSE] Mengambil ${instant.depth} kartu dari Kolam untuk menutup!`;
          return {
            type: 'TAKE_KOLAM',
            targetIndex: instant.targetIndex,
            meldCardIds: instant.bestMeld.cards.map((c) => c.id),
          };
        }
      }

      if (this.level === 'LOW') {
        const pick = kolamOptions[0];
        this.lastThought = `[FSM-LOW:${this.currentState}] Mengambil ${pick.depth} kartu dari Kolam.`;
        return {
          type: 'TAKE_KOLAM',
          targetIndex: pick.targetIndex,
          meldCardIds: pick.bestMeld.cards.map((c) => c.id),
        };
      }

      // MEDIUM: depth <= 3; HIGH: depth <= 2 (or 3 if CP empty) and positive net score gain
      const maxDepth = this.level === 'HIGH' ? (bot.cardPointArea.length === 0 ? 3 : 2) : 3;
      const filtered = kolamOptions.filter((o) => o.depth <= maxDepth);
      if (filtered.length > 0) {
        if (this.level === 'HIGH') {
          const curScore = findBestRegularPartition(bot.hand, bot.cardPointArea).netHandScore;
          const good = filtered.find((opt) => {
            const meldIds = new Set(opt.bestMeld.cards.map((c) => c.id));
            const rem = [...bot.hand, ...opt.takenCards].filter((c) => !meldIds.has(c.id));
            const nextScore = findBestRegularPartition(rem, [...bot.cardPointArea, opt.bestMeld]).netHandScore;
            return nextScore > curScore;
          });
          if (good) {
            this.lastThought = `[FSM-HIGH:${this.currentState}] Mengambil ${good.depth} kartu Kolam bernilai positif.`;
            return {
              type: 'TAKE_KOLAM',
              targetIndex: good.targetIndex,
              meldCardIds: good.bestMeld.cards.map((c) => c.id),
            };
          }
        } else {
          const pick = filtered[0];
          this.lastThought = `[FSM-MED:${this.currentState}] Mengambil ${pick.depth} kartu dari Kolam.`;
          return {
            type: 'TAKE_KOLAM',
            targetIndex: pick.targetIndex,
            meldCardIds: pick.bestMeld.cards.map((c) => c.id),
          };
        }
      }
    }

    this.currentState = 'STATE_DRAW_KOCOKAN';
    this.lastThought = `[FSM-${this.level}:${this.currentState}] Menarik 1 kartu dari Kocokan.`;
    return { type: 'DRAW_KOCOKAN' };
  }

  decideDiscard(state: GameState, bot: Player): DiscardAction {
    this.currentState = 'STATE_EVALUATE_HAND';
    const closingOptions = getClosingOptions(
      bot.hand,
      bot.cardPointArea,
      bot.hasTakenFromKolam
    );

    this.currentState = 'STATE_CLOSE_OR_CEKI';
    if (closingOptions.length > 0) {
      const chosenClose =
        this.level === 'LOW'
          ? closingOptions[0]
          : pickBestClosingOption(closingOptions);
      this.lastThought = `[FSM-${this.level}:${this.currentState}] Menutup permainan dengan ${formatCardShort(chosenClose.closingCard)}!`;
      return {
        type: 'CLOSE_ROUND',
        closingCardId: chosenClose.closingCard.id,
      };
    }

    const bomRank = state.isBomRevealed ? state.bomIndicatorCard.rank : null;
    const legalDiscards = getLegalNormalDiscardCards(state, bot);
    const legalIdSet = new Set(legalDiscards.map((c) => c.id));

    // HIGH level: evaluate full candidates (anti-BOM, unseen outs, anti-feed)
    if (this.level === 'HIGH') {
      const evals = evaluateDiscardCandidates(state, bot);
      const nonBom = evals.filter((e) => !e.card.isBom);
      const pool = nonBom.length > 0 ? nonBom : evals;

      const cekiPool = pool.filter((e) => e.canCeki);
      if (cekiPool.length > 0) {
        cekiPool.sort((a, b) => b.unseenOuts * 10 - a.danger - (a.unseenOuts * 10 - b.danger));
        const best = cekiPool[0];
        this.lastThought = `[FSM-HIGH:CEKI] CEKI! Buang aman ${formatCardShort(best.card)}.`;
        return { type: 'DISCARD_NORMAL', cardId: best.card.id, declareCeki: true };
      }

      const botIdx = state.players.findIndex((p) => p.id === bot.id);
      const nextPlayer = state.players[getRightPlayerIndex(botIdx, state.players.length)];
      this.currentState = nextPlayer.isCeki ? 'STATE_ANTI_FEED' : 'STATE_DISCARD_DEADWOOD';

      const partition = findBestRegularPartition(bot.hand, bot.cardPointArea);
      const meldedIds = new Set(partition.melds.flatMap((m) => m.cards.map((c) => c.id)));
      pool.sort((a, b) => {
        const costA =
          (meldedIds.has(a.card.id) ? 75 : 0) +
          a.synergy * 1.5 +
          a.danger * (nextPlayer.isCeki ? 2.4 : 0.4);
        const costB =
          (meldedIds.has(b.card.id) ? 75 : 0) +
          b.synergy * 1.5 +
          b.danger * (nextPlayer.isCeki ? 2.4 : 0.4);
        return costA - costB;
      });
      const drop = pool[0].card;
      this.lastThought = `[FSM-HIGH:${this.currentState}] Buang ${formatCardShort(drop)}.`;
      return { type: 'DISCARD_NORMAL', cardId: drop.id, declareCeki: false };
    }

    // LOW & MEDIUM CEKI check
    const cekiSource =
      this.level === 'MEDIUM'
        ? legalDiscards.filter((c) => !c.isBom).length > 0
          ? legalDiscards.filter((c) => !c.isBom)
          : legalDiscards
        : legalDiscards;

    const cekiCandidates = cekiSource
      .filter(
        (c) =>
          canDeclareCekiAfterDiscard(
            bot.hand,
            c.id,
            bot.cardPointArea,
            bot.hasTakenFromKolam,
            bomRank
          ).canCeki
      )
      .sort((a, b) => getCardPointValue(a.rank) - getCardPointValue(b.rank));

    if (cekiCandidates.length > 0) {
      const drop = cekiCandidates[0];
      this.lastThought = `[FSM-${this.level}:${this.currentState}] CEKI! Membuang ${formatCardShort(drop)}.`;
      return {
        type: 'DISCARD_NORMAL',
        cardId: drop.id,
        declareCeki: true,
      };
    }

    this.currentState = 'STATE_DISCARD_DEADWOOD';
    const partition = findBestRegularPartition(bot.hand, bot.cardPointArea);
    const legalDeadwood = partition.deadwood.filter((c) => legalIdSet.has(c.id));
    let pool = legalDeadwood.length > 0 ? legalDeadwood : legalDiscards;

    if (this.level === 'MEDIUM') {
      const nonBom = pool.filter((c) => !c.isBom);
      if (nonBom.length > 0) pool = nonBom;
      pool = [...pool].sort(
        (a, b) => computeCardSynergy(a, bot.hand) - computeCardSynergy(b, bot.hand)
      );
    }

    const drop = pool[0];
    this.lastThought = `[FSM-${this.level}:${this.currentState}] Membuang ${formatCardShort(drop)}.`;
    return {
      type: 'DISCARD_NORMAL',
      cardId: drop.id,
      declareCeki: false,
    };
  }
}
