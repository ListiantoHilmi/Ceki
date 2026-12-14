import {
  BotLevel,
  DiscardAction,
  DrawAction,
  findBestRegularPartition,
  formatCardShort,
  GameState,
  getBigCardValue,
  getCardPointValue,
  getClosingOptions,
  getRightPlayerIndex,
  hasSeriOrAceSet,
  Player,
  TARGET_MATCH_SCORE,
} from '../engine';
import { CekiBotAI, getBotLevelLabel } from './types';
import {
  analyzePureSpecialPotential,
  evaluateDiscardCandidates,
  getLegalKolamOptions,
  getObservableCardIds,
  pickBestClosingOption,
} from './utils';

type HTNMethodName =
  | 'PursuePureSpecialWin'
  | 'ExecuteOvertakeReset'
  | 'DefensiveControlAndTrap'
  | 'StandardOptimalPlay';

interface HTNWorldState {
  state: GameState;
  bot: Player;
  nextPlayer: Player;
  kocokanRemaining: number;
  isBomRevealed: boolean;
  hasTakenFromKolam: boolean;
  purePotential: ReturnType<typeof analyzePureSpecialPotential>;
  overtakeTarget: Player | null;
  anyOpponentNearWin: boolean;
}

interface HTNPlan {
  method: HTNMethodName;
  forbidKolam: boolean;
  prioritizeTris300: boolean;
  maximizeSpeed: boolean;
  holdUnrevealedBomRisk: boolean;
  antiFeedMode: boolean;
}

/**
 * Hierarchical Task Network (HTN) Strategic Planner Bot AI with configurable skill level:
 * - LOW: Shallow planner (StandardOptimalPlay & basic defense only; no 250/300 pure pursuit, no Salip Poin planning, no CEKI cancel).
 * - MEDIUM: Strategic planner (enables ExecuteOvertakeReset, DefensiveControlAndTrap, and conservative 250/300 pursuit).
 * - HIGH: Full Grandmaster HTN Planner (full 4-method decomposition, 250/300 pursuit with CancelCekiFor300 pivot, Salip Poin, full card-counting).
 */
export class HTNBot implements CekiBotAI {
  readonly difficulty = 'HARD_HTN' as const;
  readonly level: BotLevel;
  readonly label: string;
  lastThought = '';
  lastPlan: HTNMethodName = 'StandardOptimalPlay';

  constructor(level: BotLevel = 'HIGH') {
    this.level = level;
    this.label = `HTN (${getBotLevelLabel(level)})`;
  }

  private buildWorldState(state: GameState, bot: Player): HTNWorldState {
    const botIdx = state.players.findIndex((p) => p.id === bot.id);
    const nextPlayer =
      state.players[getRightPlayerIndex(botIdx, state.players.length)];

    // Find closest opponent with POSITIVE score ahead of bot within striking distance
    const overtakeCandidates =
      this.level === 'LOW'
        ? []
        : state.players
            .filter(
              (p) =>
                p.id !== bot.id && p.totalScore > 0 && p.totalScore > bot.totalScore
            )
            .filter((p) => {
              const gap = p.totalScore - bot.totalScore;
              return gap <= 100 || (p.totalScore >= 600 && gap <= 160);
            })
            .sort((a, b) => b.totalScore - a.totalScore);

    const anyOpponentNearWin = state.players.some(
      (p) => p.id !== bot.id && p.totalScore >= TARGET_MATCH_SCORE - 180
    );

    return {
      state,
      bot,
      nextPlayer,
      kocokanRemaining: state.kocokan.length,
      isBomRevealed: state.isBomRevealed,
      hasTakenFromKolam: bot.hasTakenFromKolam,
      purePotential: analyzePureSpecialPotential(bot.hand),
      overtakeTarget: overtakeCandidates[0] ?? null,
      anyOpponentNearWin,
    };
  }

  /**
   * Decomposes Compound Task: WinMatchStrategically into an executable HTNPlan.
   */
  private decomposeWinMatchStrategically(ws: HTNWorldState): HTNPlan {
    // Method 1: PursuePureSpecialWin (250 / 300 Flat) — active on MEDIUM (strict) & HIGH (full)
    if (this.level !== 'LOW') {
      const distLimit = this.level === 'HIGH' ? 2 : 1;
      const minDeck = this.level === 'HIGH' ? 10 : 14;
      const canPursuePure =
        !ws.hasTakenFromKolam &&
        ws.kocokanRemaining > minDeck &&
        !ws.anyOpponentNearWin &&
        (ws.purePotential.estimatedCardsTo300 <= distLimit ||
          ws.purePotential.estimatedCardsTo250 <= distLimit);

      if (canPursuePure) {
        const prioritizeTris300 =
          ws.purePotential.estimatedCardsTo300 <= distLimit &&
          ws.purePotential.estimatedCardsTo300 <= ws.purePotential.estimatedCardsTo250;
        return {
          method: 'PursuePureSpecialWin',
          forbidKolam: true,
          prioritizeTris300,
          maximizeSpeed: false,
          holdUnrevealedBomRisk: !ws.isBomRevealed,
          antiFeedMode: ws.nextPlayer.isCeki,
        };
      }
    }

    // Method 2: ExecuteOvertakeReset (Salip Poin) — active on MEDIUM & HIGH
    if (this.level !== 'LOW' && ws.overtakeTarget !== null) {
      return {
        method: 'ExecuteOvertakeReset',
        forbidKolam: false,
        prioritizeTris300: false,
        maximizeSpeed: true,
        holdUnrevealedBomRisk: !ws.isBomRevealed,
        antiFeedMode: ws.nextPlayer.isCeki,
      };
    }

    // Method 3: DefensiveControlAndTrap
    if (ws.nextPlayer.isCeki || (this.level !== 'LOW' && !ws.isBomRevealed)) {
      return {
        method: 'DefensiveControlAndTrap',
        forbidKolam: false,
        prioritizeTris300: false,
        maximizeSpeed: false,
        holdUnrevealedBomRisk: this.level !== 'LOW' && !ws.isBomRevealed,
        antiFeedMode: ws.nextPlayer.isCeki,
      };
    }

    // Method 4: StandardOptimalPlay
    return {
      method: 'StandardOptimalPlay',
      forbidKolam: false,
      prioritizeTris300: false,
      maximizeSpeed: false,
      holdUnrevealedBomRisk: false,
      antiFeedMode: false,
    };
  }

  decideDraw(state: GameState, bot: Player): DrawAction {
    const ws = this.buildWorldState(state, bot);
    const plan = this.decomposeWinMatchStrategically(ws);
    this.lastPlan = plan.method;

    const kolamOptions = getLegalKolamOptions(state, bot);

    // Subtask: Instant close from Kolam
    const instantClose = kolamOptions.find((o) => o.allowsInstantClose);
    if (instantClose) {
      const shouldOverridePureForInstantWin =
        !plan.forbidKolam ||
        ws.nextPlayer.isCeki ||
        ws.anyOpponentNearWin ||
        ws.kocokanRemaining <= 14 ||
        ws.overtakeTarget !== null;

      if (shouldOverridePureForInstantWin) {
        this.lastThought = `[HTN-${this.level}:${plan.method}] Menutup instan dari Kolam (kedalaman ${instantClose.depth})!`;
        return {
          type: 'TAKE_KOLAM',
          targetIndex: instantClose.targetIndex,
          meldCardIds: instantClose.bestMeld.cards.map((c) => c.id),
        };
      }
    }

    if (plan.forbidKolam) {
      this.lastThought = plan.prioritizeTris300
        ? `[HTN-${this.level}:PursuePureSpecialWin] Menjaga status MURNI demi Full Tris +300 → tarik Kocokan.`
        : `[HTN-${this.level}:PursuePureSpecialWin] Menjaga status MURNI demi +250 → tarik Kocokan.`;
      return { type: 'DRAW_KOCOKAN' };
    }

    if (kolamOptions.length > 0) {
      const currentPart = findBestRegularPartition(bot.hand, bot.cardPointArea);
      let bestTake: { option: (typeof kolamOptions)[number]; utility: number } | null = null;

      for (const opt of kolamOptions) {
        const meldIds = new Set(opt.bestMeld.cards.map((c) => c.id));
        const remHand = [...bot.hand, ...opt.takenCards].filter(
          (c) => !meldIds.has(c.id)
        );
        const afterPart = findBestRegularPartition(
          remHand,
          [...bot.cardPointArea, opt.bestMeld]
        );

        const scoreGain = afterPart.netHandScore - currentPart.netHandScore;
        const extraJunkCards = opt.depth - 1;
        const speedBonus = plan.maximizeSpeed ? 28 : 0;
        const unlocksBomWildcard =
          this.level !== 'LOW' &&
          !hasSeriOrAceSet(bot.cardPointArea) &&
          remHand.some((c) => c.isBom)
            ? 30
            : 0;
        const bomUsePenalty =
          opt.bestMeld.usesBom && !plan.maximizeSpeed ? 14 : 0;
        const depthPenalty =
          extraJunkCards *
          (this.level === 'LOW' ? 5 : plan.maximizeSpeed ? 6 : 12);

        const utility =
          scoreGain + speedBonus + unlocksBomWildcard - depthPenalty - bomUsePenalty;

        const minUtility = this.level === 'LOW' ? 0 : 6;
        if (utility > minUtility && (!bestTake || utility > bestTake.utility)) {
          bestTake = { option: opt, utility };
        }
      }

      if (bestTake) {
        this.lastThought =
          plan.maximizeSpeed && ws.overtakeTarget
            ? `[HTN-${this.level}:ExecuteOvertakeReset] Kejar Salip Poin ${ws.overtakeTarget.name}! Ambil ${bestTake.option.depth} kartu Kolam.`
            : `[HTN-${this.level}:${plan.method}] Ambil ${bestTake.option.depth} kartu Kolam (nilai taktis +${Math.round(bestTake.utility)}).`;
        return {
          type: 'TAKE_KOLAM',
          targetIndex: bestTake.option.targetIndex,
          meldCardIds: bestTake.option.bestMeld.cards.map((c) => c.id),
        };
      }
    }

    this.lastThought = `[HTN-${this.level}:${plan.method}] Menarik dari Kocokan.`;
    return { type: 'DRAW_KOCOKAN' };
  }

  decideDiscard(state: GameState, bot: Player): DiscardAction {
    const ws = this.buildWorldState(state, bot);
    const plan = this.decomposeWinMatchStrategically(ws);
    this.lastPlan = plan.method;

    const closingOptions = getClosingOptions(
      bot.hand,
      bot.cardPointArea,
      bot.hasTakenFromKolam
    );
    if (closingOptions.length > 0) {
      const bestClose =
        this.level === 'LOW'
          ? closingOptions[0]
          : pickBestClosingOption(closingOptions);
      const tag =
        bestClose.specialWinType === 'FULL_TRIS_300'
          ? 'FULL TRIS +300!'
          : bestClose.specialWinType === 'PURE_SERI_250'
            ? 'MURNI +250!'
            : `Tutup +${getBigCardValue(bestClose.closingCard.rank)}`;
      this.lastThought = `[HTN-${this.level}:${plan.method}] ${tag} Kartu penutup: ${formatCardShort(bestClose.closingCard)}.`;
      return {
        type: 'CLOSE_ROUND',
        closingCardId: bestClose.closingCard.id,
      };
    }

    const evals = evaluateDiscardCandidates(state, bot);
    const seenIds = getObservableCardIds(state, bot);
    const nonBomEvals = evals.filter((e) => !e.card.isBom);
    const pool = nonBomEvals.length > 0 ? nonBomEvals : evals;

    // Subtask: CancelCekiIfHigherComboFound() — HIGH HTN only
    if (
      this.level === 'HIGH' &&
      bot.isCeki &&
      plan.method === 'PursuePureSpecialWin' &&
      plan.prioritizeTris300 &&
      ws.kocokanRemaining >= 12
    ) {
      const trisUpgradeDiscard = this.findTris300PivotDiscard(bot, pool);
      if (trisUpgradeDiscard && !trisUpgradeDiscard.canCeki) {
        this.lastThought = `[HTN-HIGH:CancelCekiFor300] Membatalkan CEKI demi kombo Full Tris +300! Buang ${formatCardShort(trisUpgradeDiscard.card)}.`;
        return {
          type: 'DISCARD_NORMAL',
          cardId: trisUpgradeDiscard.card.id,
          declareCeki: false,
          cancelCeki: true,
        };
      }
    }

    // CEKI discard selection
    const cekiPool = pool.filter((e) => e.canCeki);
    if (cekiPool.length > 0) {
      cekiPool.sort((a, b) => {
        if (this.level === 'LOW') {
          return getCardPointValue(a.card.rank) - getCardPointValue(b.card.rank);
        }
        const scoreA =
          a.unseenOuts * 18 -
          a.danger * (plan.antiFeedMode ? 2.2 : 0.6) -
          (plan.holdUnrevealedBomRisk ? this.unrevealedBomRisk(state, a.card) : 0);
        const scoreB =
          b.unseenOuts * 18 -
          b.danger * (plan.antiFeedMode ? 2.2 : 0.6) -
          (plan.holdUnrevealedBomRisk ? this.unrevealedBomRisk(state, b.card) : 0);
        return scoreB - scoreA;
      });
      const pick = cekiPool[0];
      this.lastThought = `[HTN-${this.level}:${plan.method}] CEKI! (${pick.unseenOuts} kartu tunggu tersisa) → buang ${formatCardShort(pick.card)}.`;
      return {
        type: 'DISCARD_NORMAL',
        cardId: pick.card.id,
        declareCeki: true,
      };
    }

    // General strategic discard scoring
    const currentPart = findBestRegularPartition(bot.hand, bot.cardPointArea);
    const meldedIds = new Set(currentPart.melds.flatMap((m) => m.cards.map((c) => c.id)));

    const rankCountsInHand = new Map<string, number>();
    for (const c of bot.hand) {
      rankCountsInHand.set(c.rank, (rankCountsInHand.get(c.rank) ?? 0) + 1);
    }

    const scored = pool.map((e) => {
      let cost = 0;
      if (meldedIds.has(e.card.id)) cost += 95;
      cost += e.synergy * (this.level === 'LOW' ? 1.0 : 1.8);

      if (plan.prioritizeTris300) {
        const sameRankCount = rankCountsInHand.get(e.card.rank) ?? 1;
        if (sameRankCount >= 2) cost += 45;
      }

      cost -= e.regularHandScore * (this.level === 'LOW' ? 0.2 : 0.45);

      if (this.level !== 'LOW') {
        const liveConnections = this.countLiveConnections(e.card, seenIds);
        cost += liveConnections * (this.level === 'HIGH' ? 3.5 : 2.0);
      }

      const antiFeedWeight =
        this.level === 'LOW'
          ? plan.antiFeedMode
            ? 1.0
            : 0.2
          : plan.antiFeedMode
            ? 3.2
            : 0.5;
      cost += e.danger * antiFeedWeight;

      if (plan.holdUnrevealedBomRisk) {
        cost += this.unrevealedBomRisk(state, e.card);
      }

      if (ws.isBomRevealed && e.synergy === 0 && !e.card.isBom) {
        cost -= getCardPointValue(e.card.rank) * 0.6;
      }

      return { eval: e, cost };
    });

    scored.sort((a, b) => a.cost - b.cost);
    const chosen = scored[0].eval;

    this.lastThought = plan.antiFeedMode
      ? `[HTN-${this.level}:DefensiveControl] ${ws.nextPlayer.name} CEKI → buang kartu aman ${formatCardShort(chosen.card)}.`
      : plan.holdUnrevealedBomRisk
        ? `[HTN-${this.level}:PreBomGuard] Putaran 1 → buang risiko rendah ${formatCardShort(chosen.card)}.`
        : `[HTN-${this.level}:${plan.method}] Buang optimal ${formatCardShort(chosen.card)}.`;

    return {
      type: 'DISCARD_NORMAL',
      cardId: chosen.card.id,
      declareCeki: false,
      cancelCeki: bot.isCeki ? true : undefined,
    };
  }

  private unrevealedBomRisk(state: GameState, card: Player['hand'][number]): number {
    const tierRisk = getBigCardValue(card.rank) * 0.35;
    const seenRankInKolam = state.kolam.filter((it) => it.card.rank === card.rank).length;
    return tierRisk - seenRankInKolam * 6;
  }

  private countLiveConnections(
    card: Player['hand'][number],
    seenIds: Set<string>
  ): number {
    let live = 0;
    for (const s of ['SPADE', 'HEART', 'DIAMOND', 'CLUB'] as const) {
      const id = `${card.rank}_${s}`;
      if (!seenIds.has(id)) live++;
    }
    if (card.rank !== 'A') {
      const isFace = card.numericValue >= 11;
      const minBound = isFace ? 11 : 2;
      const maxBound = isFace ? 13 : 10;
      for (const delta of [-1, 1]) {
        const v = card.numericValue + delta;
        if (v >= minBound && v <= maxBound) {
          const rank = v === 11 ? 'J' : v === 12 ? 'Q' : v === 13 ? 'K' : String(v);
          if (!seenIds.has(`${rank}_${card.suit}`)) live++;
        }
      }
    }
    return live;
  }

  private findTris300PivotDiscard(
    bot: Player,
    pool: ReturnType<typeof evaluateDiscardCandidates>
  ): ReturnType<typeof evaluateDiscardCandidates>[number] | null {
    const rankCounts = new Map<string, number>();
    for (const c of bot.hand) {
      if (!c.isBom) {
        rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
      }
    }
    let strongGroups = 0;
    for (const count of rankCounts.values()) {
      if (count >= 2) strongGroups++;
    }
    if (strongGroups < 2) return null;

    const singletons = pool.filter(
      (e) => !e.card.isBom && (rankCounts.get(e.card.rank) ?? 0) === 1
    );
    if (singletons.length === 0) return null;
    singletons.sort((a, b) => a.danger - b.danger);
    return singletons[0];
  }
}
