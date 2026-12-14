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
} from '../engine';
import { CekiBotAI, getBotLevelLabel } from './types';
import {
  evaluateDiscardCandidates,
  getLegalKolamOptions,
  pickBestClosingOption,
} from './utils';

type BTStatus = 'SUCCESS' | 'FAILURE';

interface BTContext<TResult> {
  state: GameState;
  bot: Player;
  result?: TResult;
  thought?: string;
}

interface BTNode<TResult> {
  tick(ctx: BTContext<TResult>): BTStatus;
}

class Selector<TResult> implements BTNode<TResult> {
  constructor(private readonly children: BTNode<TResult>[]) {}
  tick(ctx: BTContext<TResult>): BTStatus {
    for (const child of this.children) {
      if (child.tick(ctx) === 'SUCCESS') return 'SUCCESS';
    }
    return 'FAILURE';
  }
}

class Sequence<TResult> implements BTNode<TResult> {
  constructor(private readonly children: BTNode<TResult>[]) {}
  tick(ctx: BTContext<TResult>): BTStatus {
    for (const child of this.children) {
      if (child.tick(ctx) === 'FAILURE') return 'FAILURE';
    }
    return 'SUCCESS';
  }
}

class Condition<TResult> implements BTNode<TResult> {
  constructor(private readonly predicate: (ctx: BTContext<TResult>) => boolean) {}
  tick(ctx: BTContext<TResult>): BTStatus {
    return this.predicate(ctx) ? 'SUCCESS' : 'FAILURE';
  }
}

class Action<TResult> implements BTNode<TResult> {
  constructor(private readonly fn: (ctx: BTContext<TResult>) => BTStatus) {}
  tick(ctx: BTContext<TResult>): BTStatus {
    return this.fn(ctx);
  }
}

/**
 * Behavior Tree (BT) Bot AI with configurable skill level:
 * - LOW: Basic Selector/Sequence tree (instant close, loose kolam depth <= 5, basic deadwood discard without anti-feed).
 * - MEDIUM: Tactical defensive tree (strict anti-BOM, depth <= 2-3, anti-feed when right neighbor is CEKI).
 * - HIGH: Advanced tactical tree (+ net-utility kolam filter, BOM-unlock priority, Turn-1 pre-BOM risk guard, max unseen outs).
 */
export class BTBot implements CekiBotAI {
  readonly difficulty = 'MEDIUM_BT' as const;
  readonly level: BotLevel;
  readonly label: string;
  lastThought = '';

  private readonly drawTree: BTNode<DrawAction>;
  private readonly discardTree: BTNode<DiscardAction>;

  constructor(level: BotLevel = 'MEDIUM') {
    this.level = level;
    this.label = `BT (${getBotLevelLabel(level)})`;

    // Draw Behavior Tree
    this.drawTree = new Selector<DrawAction>([
      // Branch 1: Take Kolam for Instant Close
      new Sequence<DrawAction>([
        new Condition((ctx) => {
          const opts = getLegalKolamOptions(ctx.state, ctx.bot);
          return opts.some((o) => o.allowsInstantClose);
        }),
        new Action((ctx) => {
          const opts = getLegalKolamOptions(ctx.state, ctx.bot);
          const instant = opts.find((o) => o.allowsInstantClose);
          if (!instant) return 'FAILURE';
          ctx.result = {
            type: 'TAKE_KOLAM',
            targetIndex: instant.targetIndex,
            meldCardIds: instant.bestMeld.cards.map((c) => c.id),
          };
          ctx.thought = `[BT-${this.level}:InstantClose] Mengambil ${instant.depth} kartu Kolam untuk menutup instan!`;
          return 'SUCCESS';
        }),
      ]),

      // Branch 2: Take Kolam to Open CP / Add Meld
      new Sequence<DrawAction>([
        new Condition((ctx) => {
          const opts = getLegalKolamOptions(ctx.state, ctx.bot);
          return opts.some((o) => this.isTacticallyGoodKolamTake(ctx.state, ctx.bot, o));
        }),
        new Action((ctx) => {
          const opts = getLegalKolamOptions(ctx.state, ctx.bot).filter((o) =>
            this.isTacticallyGoodKolamTake(ctx.state, ctx.bot, o)
          );
          if (opts.length === 0) return 'FAILURE';
          opts.sort((a, b) => {
            if (a.depth !== b.depth) return a.depth - b.depth;
            return (a.bestMeld.usesBom ? 1 : 0) - (b.bestMeld.usesBom ? 1 : 0);
          });
          const pick = opts[0];
          ctx.result = {
            type: 'TAKE_KOLAM',
            targetIndex: pick.targetIndex,
            meldCardIds: pick.bestMeld.cards.map((c) => c.id),
          };
          ctx.thought = `[BT-${this.level}:OpenCP] Mengambil ${pick.depth} kartu Kolam untuk ${pick.bestMeld.type}.`;
          return 'SUCCESS';
        }),
      ]),

      // Branch 3: Fallback Draw from Kocokan
      new Action((ctx) => {
        ctx.result = { type: 'DRAW_KOCOKAN' };
        ctx.thought = `[BT-${this.level}:Fallback] Menarik kartu dari Kocokan.`;
        return 'SUCCESS';
      }),
    ]);

    // Discard Behavior Tree
    this.discardTree = new Selector<DiscardAction>([
      // Branch 1: Close Round if possible
      new Sequence<DiscardAction>([
        new Condition(
          (ctx) =>
            getClosingOptions(
              ctx.bot.hand,
              ctx.bot.cardPointArea,
              ctx.bot.hasTakenFromKolam
            ).length > 0
        ),
        new Action((ctx) => {
          const opts = getClosingOptions(
            ctx.bot.hand,
            ctx.bot.cardPointArea,
            ctx.bot.hasTakenFromKolam
          );
          const best = this.level === 'LOW' ? opts[0] : pickBestClosingOption(opts);
          ctx.result = {
            type: 'CLOSE_ROUND',
            closingCardId: best.closingCard.id,
          };
          ctx.thought = `[BT-${this.level}:CloseRound] Menutup permainan dengan ${formatCardShort(best.closingCard)}!`;
          return 'SUCCESS';
        }),
      ]),

      // Branch 2: Safe Discard & CEKI Declaration
      new Action((ctx) => {
        const evals = evaluateDiscardCandidates(ctx.state, ctx.bot);
        const partition = findBestRegularPartition(ctx.bot.hand, ctx.bot.cardPointArea);
        const meldedIds = new Set(partition.melds.flatMap((m) => m.cards.map((c) => c.id)));

        const botIdx = ctx.state.players.findIndex((p) => p.id === ctx.bot.id);
        const nextPlayer =
          ctx.state.players[getRightPlayerIndex(botIdx, ctx.state.players.length)];

        // Always protect BOM on MEDIUM & HIGH; on LOW still mostly avoid BOM unless only high-synergy alternatives
        const nonBomEvals = evals.filter((e) => !e.card.isBom);
        const candidatePool = nonBomEvals.length > 0 ? nonBomEvals : evals;

        // Check CEKI candidates
        const cekiPool = candidatePool.filter((e) => e.canCeki);
        if (cekiPool.length > 0) {
          cekiPool.sort((a, b) => {
            if (this.level === 'LOW') {
              return getCardPointValue(a.card.rank) - getCardPointValue(b.card.rank);
            }
            if (this.level === 'HIGH') {
              const scoreA = a.unseenOuts * 16 - a.danger * (nextPlayer.isCeki ? 2.4 : 0.6);
              const scoreB = b.unseenOuts * 16 - b.danger * (nextPlayer.isCeki ? 2.4 : 0.6);
              return scoreB - scoreA;
            }
            if (nextPlayer.isCeki && Math.abs(a.danger - b.danger) >= 15) {
              return a.danger - b.danger;
            }
            if (b.unseenOuts !== a.unseenOuts) return b.unseenOuts - a.unseenOuts;
            return a.danger - b.danger;
          });
          const bestCeki = cekiPool[0];
          ctx.result = {
            type: 'DISCARD_NORMAL',
            cardId: bestCeki.card.id,
            declareCeki: true,
          };
          ctx.thought = `[BT-${this.level}:SafeCeki] CEKI! Membuang ${formatCardShort(bestCeki.card)}.`;
          return 'SUCCESS';
        }

        const scored = candidatePool.map((e) => {
          const inMeldPenalty = meldedIds.has(e.card.id) ? 80 : 0;
          const dangerWeight =
            this.level === 'LOW'
              ? 0.05
              : this.level === 'HIGH'
                ? nextPlayer.isCeki
                  ? 3.2
                  : 0.7
                : nextPlayer.isCeki
                  ? 2.5
                  : 0.6;
          const deadwoodTrim = e.synergy === 0 ? -getCardPointValue(e.card.rank) * 0.4 : 0;
          const preBomRisk =
            this.level === 'HIGH' && !ctx.state.isBomRevealed
              ? getBigCardValue(e.card.rank) * 0.3
              : 0;
          const discardCost =
            inMeldPenalty +
            e.synergy * (this.level === 'LOW' ? 0.9 : 1.7) +
            e.danger * dangerWeight +
            preBomRisk +
            deadwoodTrim -
            e.regularHandScore * (this.level === 'HIGH' ? 0.4 : 0.25);
          return { eval: e, discardCost };
        });

        scored.sort((a, b) => a.discardCost - b.discardCost);
        const pick = scored[0].eval;

        ctx.result = {
          type: 'DISCARD_NORMAL',
          cardId: pick.card.id,
          declareCeki: false,
        };
        ctx.thought =
          this.level !== 'LOW' && nextPlayer.isCeki
            ? `[BT-${this.level}:AntiFeed] ${nextPlayer.name} CEKI → buang kartu aman ${formatCardShort(pick.card)}.`
            : `[BT-${this.level}:SafeDiscard] Membuang ${formatCardShort(pick.card)}.`;
        return 'SUCCESS';
      }),
    ]);
  }

  private isTacticallyGoodKolamTake(
    state: GameState,
    bot: Player,
    opt: ReturnType<typeof getLegalKolamOptions>[number]
  ): boolean {
    const depth = opt.depth;
    if (this.level === 'LOW') {
      return depth <= 5;
    }

    if (this.level === 'HIGH') {
      const curScore = findBestRegularPartition(bot.hand, bot.cardPointArea).netHandScore;
      const meldIds = new Set(opt.bestMeld.cards.map((c) => c.id));
      const remHand = [...bot.hand, ...opt.takenCards].filter((c) => !meldIds.has(c.id));
      const nextScore = findBestRegularPartition(
        remHand,
        [...bot.cardPointArea, opt.bestMeld]
      ).netHandScore;
      const unlocksBom =
        !hasSeriOrAceSet(bot.cardPointArea) && remHand.some((c) => c.isBom) ? 25 : 0;
      const netGain = nextScore - curScore + unlocksBom - (depth - 1) * 10;
      return depth <= 4 && netGain > 4;
    }

    // MEDIUM
    if (depth <= 2) return true;
    if (depth === 3 && (bot.cardPointArea.length === 0 || state.kocokan.length <= 16)) {
      return true;
    }
    if (depth <= 4 && bot.cardPointArea.length === 0 && state.kocokan.length <= 10) {
      return true;
    }
    return false;
  }

  decideDraw(state: GameState, bot: Player): DrawAction {
    const ctx: BTContext<DrawAction> = { state, bot };
    this.drawTree.tick(ctx);
    this.lastThought = ctx.thought ?? '';
    return ctx.result ?? { type: 'DRAW_KOCOKAN' };
  }

  decideDiscard(state: GameState, bot: Player): DiscardAction {
    const ctx: BTContext<DiscardAction> = { state, bot };
    this.discardTree.tick(ctx);
    this.lastThought = ctx.thought ?? '';
    return (
      ctx.result ?? {
        type: 'DISCARD_NORMAL',
        cardId: bot.hand[0].id,
        declareCeki: false,
      }
    );
  }
}
