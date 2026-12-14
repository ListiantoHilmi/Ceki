import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowUpToLine,
  Bot,
  CheckCircle2,
  Flame,
  Hand,
  Megaphone,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  canDeclareCekiAfterDiscard,
  canDiscardCardInTurn1,
  Card,
  findBestRegularPartition,
  formatCardShort,
  GameState,
  getBigCardValue,
  getClosingOptions,
  getKolamTakeValidation,
  getTurn1ForbiddenRanks,
  hasNaturalSeriInCards,
  hasSeriOrAceSet,
  MAX_KOLAM_DEPTH,
  Meld,
  MeldType,
  Player,
  Suit,
  validateLayMeldFromHand,
} from '../engine';
import { BotBubble, HandSortMode } from '../store/useGameStore';
import { PlayingCard } from './PlayingCard';

interface HumanHandAreaProps {
  state: GameState;
  player: Player;
  isMyTurn: boolean;
  selectedCardIds: string[];
  sortMode: HandSortMode;
  bubble?: BotBubble;
  onToggleSelectCard: (cardId: string) => void;
  onClearSelection: () => void;
  onChangeSortMode: (mode: HandSortMode) => void;
  onDrawKocokan: () => void;
  onLayMeldFromHand: (cardIds: string[]) => void;
  onDiscard: (cardId: string, declareCeki: boolean, cancelCeki?: boolean) => void;
  onCloseRound: (closingCardId: string) => void;
}

const SUIT_ORDER: Record<Suit, number> = {
  SPADE: 0,
  HEART: 1,
  DIAMOND: 2,
  CLUB: 3,
};

export const HumanHandArea: React.FC<HumanHandAreaProps> = ({
  state,
  player,
  isMyTurn,
  selectedCardIds,
  sortMode,
  bubble,
  onToggleSelectCard,
  onClearSelection,
  onChangeSortMode,
  onDrawKocokan,
  onLayMeldFromHand,
  onDiscard,
  onCloseRound,
}) => {
  const isHumanTurn = isMyTurn && !player.isBot;
  const isDrawPhase = isHumanTurn && state.phase === 'TURN_DRAW';
  const isDiscardPhase = isHumanTurn && state.phase === 'TURN_DISCARD';
  const canInteractWithCards = isDrawPhase || isDiscardPhase;

  // Compute meld hints, detected hand melds, and sorted cards
  const { sortedHand, cardMeldTagMap, detectedHandMelds } = useMemo(() => {
    const part = findBestRegularPartition(player.hand, player.cardPointArea);
    const tagMap = new Map<string, MeldType>();
    for (const m of part.melds) {
      for (const c of m.cards) {
        tagMap.set(c.id, m.type);
      }
    }

    let ordered: Card[];
    if (sortMode === 'AUTO_MELD') {
      const meldCards = part.melds.flatMap((m) => m.cards);
      const deadwoodSorted = [...part.deadwood].sort((a, b) => {
        if (a.isBom !== b.isBom) return a.isBom ? -1 : 1;
        if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
          return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
        }
        return a.numericValue - b.numericValue;
      });
      ordered = [...meldCards, ...deadwoodSorted];
    } else if (sortMode === 'SUIT') {
      ordered = [...player.hand].sort((a, b) => {
        if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
          return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
        }
        return a.numericValue - b.numericValue;
      });
    } else {
      ordered = [...player.hand].sort((a, b) => {
        if (a.numericValue !== b.numericValue) return a.numericValue - b.numericValue;
        return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
      });
    }

    return {
      sortedHand: ordered,
      cardMeldTagMap: tagMap,
      detectedHandMelds: part.melds,
    };
  }, [player.hand, player.cardPointArea, sortMode]);

  // Quick-drop melds from hand that are legally layable right now
  const quickLayableMelds = useMemo(() => {
    if (!canInteractWithCards) return [] as Meld[];
    return detectedHandMelds.filter(
      (m) =>
        validateLayMeldFromHand(
          state,
          player.seatIndex,
          m.cards.map((c) => c.id)
        ).valid
    );
  }, [canInteractWithCards, detectedHandMelds, state, player.seatIndex]);

  // Live validation for manual multi-card selection (3+ cards -> move to CP)
  const manualLayValidation = useMemo(() => {
    if (!canInteractWithCards || selectedCardIds.length < 3) return null;
    return validateLayMeldFromHand(state, player.seatIndex, selectedCardIds);
  }, [canInteractWithCards, selectedCardIds, state, player.seatIndex]);

  // Count takeable Kolam cards during draw phase
  const takeableKolamCount = useMemo(() => {
    if (!isDrawPhase) return 0;
    let count = 0;
    const minIdx = Math.max(0, state.kolam.length - MAX_KOLAM_DEPTH);
    for (let i = minIdx; i < state.kolam.length; i++) {
      if (getKolamTakeValidation(state, player.seatIndex, i).valid) count++;
    }
    return count;
  }, [state, isDrawPhase, player.seatIndex]);

  // Closing options & CEKI availability during discard phase
  const closingOptions = useMemo(() => {
    if (!isDiscardPhase) return [];
    return getClosingOptions(
      player.hand,
      player.cardPointArea,
      player.hasTakenFromKolam
    );
  }, [isDiscardPhase, player.hand, player.cardPointArea, player.hasTakenFromKolam]);

  const singleSelectedCard =
    selectedCardIds.length === 1
      ? player.hand.find((c) => c.id === selectedCardIds[0]) ?? null
      : null;

  const selectedCloseOption = useMemo(() => {
    if (!singleSelectedCard) return null;
    return (
      closingOptions.find((o) => o.closingCard.id === singleSelectedCard.id) ?? null
    );
  }, [closingOptions, singleSelectedCard]);

  const selectedCekiCheck = useMemo(() => {
    if (!isDiscardPhase || !singleSelectedCard) {
      return { canCeki: false, waitingCards: [] as Card[] };
    }
    const bomRank = state.isBomRevealed ? state.bomIndicatorCard.rank : null;
    return canDeclareCekiAfterDiscard(
      player.hand,
      singleSelectedCard.id,
      player.cardPointArea,
      player.hasTakenFromKolam,
      bomRank
    );
  }, [
    isDiscardPhase,
    singleSelectedCard,
    state.isBomRevealed,
    state.bomIndicatorCard.rank,
    player.hand,
    player.cardPointArea,
    player.hasTakenFromKolam,
  ]);

  const anyCloseOption = closingOptions[0] ?? null;
  const hasSeriAnywhere =
    hasSeriOrAceSet(player.cardPointArea) || hasNaturalSeriInCards(player.hand);
  const holdsActiveBom = state.isBomRevealed && player.hand.some((c) => c.isBom);
  const turn1ForbiddenRanks = getTurn1ForbiddenRanks(state);
  const singleCardTurn1Check =
    isDiscardPhase && singleSelectedCard
      ? canDiscardCardInTurn1(state, player, singleSelectedCard.id)
      : { allowed: true };
  const canNormalDiscardSelected = Boolean(
    singleSelectedCard && singleCardTurn1Check.allowed
  );

  return (
    <div
      className={`w-full max-w-4xl mx-auto rounded-2xl p-3 sm:p-4 backdrop-blur-md transition-all ${
        isMyTurn
          ? 'bg-slate-900/92 border-2 border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.3)]'
          : 'bg-slate-950/82 border border-slate-700/70'
      }`}
    >
      {/* Top Info Bar: Player name, status badges, Sort buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {player.isBot && <Bot className="w-4 h-4 text-violet-300" />}
            <span className="text-sm font-bold text-white">{player.name}</span>
          </div>

          <span className="text-xs font-mono-num font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 rounded-full">
            {player.totalScore} / 1000 pts
          </span>

          {!player.hasTakenFromKolam && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Murni (250/300)
            </span>
          )}

          {holdsActiveBom && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                hasSeriAnywhere
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  : 'bg-slate-800/90 text-orange-300 border-orange-400/40'
              }`}
              title={
                hasSeriAnywhere
                  ? 'Anda sudah memiliki SERI murni (di tangan/CP) — fungsi Wildcard BOM aktif!'
                  : 'Bentuk 1 SERI / AS SET murni (di tangan atau CP) untuk mengaktifkan fungsi Wildcard BOM.'
              }
            >
              <Flame className="w-3 h-3" />
              {hasSeriAnywhere
                ? 'Wildcard BOM Aktif'
                : 'Wildcard BOM Terkunci (Butuh SERI Murni)'}
            </span>
          )}

          {player.isCeki && (
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-rose-600 text-white animate-pulse flex items-center gap-1 shadow">
              <AlertTriangle className="w-3 h-3" /> STATUS: CEKI!
            </span>
          )}

          {turn1ForbiddenRanks.length > 0 && (
            <span
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-950/90 text-rose-200 border border-rose-400/50 flex items-center gap-1"
              title="Di Putaran 1, tidak boleh membuang angka yang sudah dikeluarkan pemain sebelumnya."
            >
              <AlertTriangle className="w-3 h-3 text-rose-400" />
              Putaran 1 — Dilarang buang: {turn1ForbiddenRanks.join(', ')}
            </span>
          )}

          {bubble && player.isBot && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-emerald-300 border border-emerald-400/30">
              {bubble.text}
            </span>
          )}
        </div>

        {/* Sort Controls */}
        <div className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-xl border border-slate-700/60">
          <ArrowDownUp className="w-3.5 h-3.5 text-slate-400 ml-1" />
          {(
            [
              { id: 'AUTO_MELD', label: 'Auto-Meld' },
              { id: 'SUIT', label: 'Suit' },
              { id: 'RANK', label: 'Angka' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeSortMode(opt.id)}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                sortMode === opt.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Player's Card Point (CP) Open Melds */}
      {player.cardPointArea.length > 0 && (
        <div className="mb-3 pb-2.5 border-b border-slate-800 flex flex-wrap items-center gap-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Area CP Anda:
          </span>
          {player.cardPointArea.map((meld) => (
            <div
              key={meld.id}
              className="flex items-center gap-1 bg-emerald-950/70 border border-emerald-400/30 rounded-xl px-2 py-1"
            >
              <span className="text-[9px] font-bold text-emerald-300 mr-1">
                {meld.type === 'ACE_SET' ? 'AS' : meld.type}
              </span>
              <div className="flex -space-x-2">
                {meld.cards.map((c) => (
                  <PlayingCard key={c.id} card={c} size="sm" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick-Drop Chips for Ready SERI/TRIS/AS Melds in Hand */}
      {quickLayableMelds.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 bg-sky-950/40 border border-sky-400/30 rounded-xl px-3 py-1.5">
          <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1">
            <ArrowUpToLine className="w-3.5 h-3.5" />
            Pindah Cepat ke CP:
          </span>
          {quickLayableMelds.map((meld) => (
            <button
              key={meld.id}
              type="button"
              onClick={() => onLayMeldFromHand(meld.cards.map((c) => c.id))}
              className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-100 text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <span className="text-sky-300">
                {meld.type === 'ACE_SET' ? 'AS' : meld.type}
              </span>
              <span className="font-mono-num">
                [{meld.cards.map(formatCardShort).join(' ')}]
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Hand Cards */}
      <div className="flex items-end justify-center flex-wrap gap-1.5 sm:gap-2 py-2 min-h-[124px]">
        {sortedHand.map((card) => {
          const isSelected = selectedCardIds.includes(card.id);
          const isCloseableCard =
            isDiscardPhase &&
            closingOptions.some((o) => o.closingCard.id === card.id);
          return (
            <PlayingCard
              key={card.id}
              card={card}
              size="lg"
              selected={isSelected}
              highlighted={!isSelected && isCloseableCard}
              meldTag={cardMeldTagMap.get(card.id) ?? null}
              interactive={canInteractWithCards}
              onClick={
                canInteractWithCards
                  ? () => onToggleSelectCard(card.id)
                  : undefined
              }
            />
          );
        })}
      </div>

      {/* Contextual Action Bar */}
      <div className="mt-3 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        {isDrawPhase ? (
          <>
            <div className="text-xs text-emerald-200/90 flex items-center gap-2 flex-wrap">
              <Hand className="w-4 h-4 text-amber-300 shrink-0" />
              {selectedCardIds.length >= 3 && manualLayValidation ? (
                manualLayValidation.valid && manualLayValidation.meld ? (
                  <span className="text-sky-300 font-semibold">
                    {selectedCardIds.length} kartu dipilih → Kombinasi{' '}
                    <strong>{manualLayValidation.meld.type}</strong> sah untuk dipindah ke CP!
                  </span>
                ) : (
                  <span className="text-rose-300">
                    {manualLayValidation.reason}
                  </span>
                )
              ) : selectedCardIds.length > 0 ? (
                <span className="text-slate-300">
                  {selectedCardIds.length} kartu dipilih (pilih minimal 3 kartu SERI/TRIS/AS untuk dipindah manual ke CP).
                </span>
              ) : (
                <span>
                  <strong>Fase Tarik:</strong> Ambil Kocokan
                  {takeableKolamCount > 0
                    ? `, klik salah satu dari ${takeableKolamCount} kartu sah di Kolam,`
                    : ''}
                  {' '}atau pilih 3+ kartu SERI/TRIS di tangan untuk dipindah ke CP.
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCardIds.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Batal Pilih
                </button>
              )}

              {manualLayValidation?.valid && manualLayValidation.meld && (
                <button
                  type="button"
                  onClick={() => onLayMeldFromHand(selectedCardIds)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:from-sky-400 hover:to-cyan-300 text-slate-950 font-extrabold text-sm shadow-lg shadow-sky-500/25 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowUpToLine className="w-4 h-4" />
                  Pindah ke CP (
                  {manualLayValidation.meld.type === 'ACE_SET'
                    ? 'AS SET'
                    : manualLayValidation.meld.type}
                  )
                </button>
              )}

              <button
                type="button"
                onClick={onDrawKocokan}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/25 transition cursor-pointer"
              >
                Ambil Kocokan ({state.kocokan.length})
              </button>
            </div>
          </>
        ) : isDiscardPhase ? (
          <>
            <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
              {selectedCardIds.length >= 3 && manualLayValidation ? (
                manualLayValidation.valid && manualLayValidation.meld ? (
                  <span className="text-sky-300 font-semibold">
                    {selectedCardIds.length} kartu dipilih → Kombinasi{' '}
                    <strong>{manualLayValidation.meld.type}</strong> siap dipindah ke CP!
                  </span>
                ) : (
                  <span className="text-rose-300">
                    {manualLayValidation.reason}
                  </span>
                )
              ) : selectedCardIds.length === 2 ? (
                <span className="text-sky-200">
                  2 kartu dipilih — pilih 1+ kartu lagi untuk pindah SERI/TRIS ke CP, atau batalkan pilihan untuk membuang 1 kartu.
                </span>
              ) : singleSelectedCard ? (
                <>
                  <span>
                    Kartu dipilih:{' '}
                    <strong className="text-amber-300 font-mono-num">
                      {formatCardShort(singleSelectedCard)}
                    </strong>
                  </span>
                  {!singleCardTurn1Check.allowed && (
                    <span className="inline-flex items-center gap-1 text-rose-200 bg-rose-950/90 border border-rose-400/60 px-2 py-0.5 rounded-full text-[11px] font-bold">
                      <AlertTriangle className="w-3 h-3 text-rose-400" />
                      {singleCardTurn1Check.reason}
                    </span>
                  )}
                  {singleCardTurn1Check.allowed &&
                    singleSelectedCard.isBom &&
                    !selectedCloseOption && (
                      <span className="inline-flex items-center gap-1 text-amber-300 bg-amber-950/90 border border-amber-500/50 px-2 py-0.5 rounded-full text-[11px] font-bold">
                        <Flame className="w-3 h-3" /> Peringatan: Buang BOM denda -
                        {getBigCardValue(singleSelectedCard.rank)}!
                      </span>
                    )}
                  {singleCardTurn1Check.allowed &&
                    selectedCekiCheck.canCeki &&
                    !selectedCloseOption && (
                      <span className="inline-flex items-center gap-1 text-rose-200 bg-rose-950/90 border border-rose-400/50 px-2 py-0.5 rounded-full text-[11px] font-bold">
                        Siap CEKI! (Tunggu {selectedCekiCheck.waitingCards.length}{' '}
                        kartu)
                      </span>
                    )}
                </>
              ) : anyCloseOption ? (
                <span className="text-emerald-300 font-semibold flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-300" />
                  Tangan Anda LENGKAP! Klik kartu bercahaya hijau atau tekan Tutup Permainan!
                </span>
              ) : (
                <span>
                  <strong>Fase Buang:</strong> Pilih <strong>1 kartu</strong> untuk dibuang, atau pilih <strong>3+ kartu SERI/TRIS</strong> untuk dipindah manual ke CP.
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCardIds.length > 1 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Batal Pilih
                </button>
              )}

              {/* Manual Move Selected SERI / TRIS / AS to CP */}
              {manualLayValidation?.valid && manualLayValidation.meld && (
                <button
                  type="button"
                  onClick={() => onLayMeldFromHand(selectedCardIds)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:from-sky-400 hover:to-cyan-300 text-slate-950 font-extrabold text-sm shadow-lg shadow-sky-500/25 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ArrowUpToLine className="w-4 h-4" />
                  Pindah ke CP (
                  {manualLayValidation.meld.type === 'ACE_SET'
                    ? 'AS SET'
                    : manualLayValidation.meld.type}
                  )
                </button>
              )}

              {/* Close Round Button */}
              {anyCloseOption && selectedCardIds.length <= 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onCloseRound(
                      (selectedCloseOption ?? anyCloseOption).closingCard.id
                    )
                  }
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/30 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Trophy className="w-4 h-4" />
                  Tutup Permainan (
                  {(selectedCloseOption ?? anyCloseOption).specialWinType ===
                  'FULL_TRIS_300'
                    ? '+300 TRIS'
                    : (selectedCloseOption ?? anyCloseOption).specialWinType ===
                        'PURE_SERI_250'
                      ? '+250 MURNI'
                      : `+${getBigCardValue(
                          (selectedCloseOption ?? anyCloseOption).closingCard.rank
                        )}`}
                  )
                </button>
              )}

              {/* Discard & Declare CEKI */}
              {canNormalDiscardSelected &&
                singleSelectedCard &&
                selectedCekiCheck.canCeki && (
                  <button
                    type="button"
                    onClick={() => onDiscard(singleSelectedCard.id, true, false)}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-400 hover:to-red-500 text-white font-extrabold text-sm shadow-lg shadow-rose-500/30 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Megaphone className="w-4 h-4" />
                    Buang &amp; Teriak CEKI!
                  </button>
                )}

              {/* Explicit Cancel CEKI */}
              {canNormalDiscardSelected && singleSelectedCard && player.isCeki && (
                <button
                  type="button"
                  onClick={() => onDiscard(singleSelectedCard.id, false, true)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-rose-400/50 text-rose-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Buang &amp; Batalkan CEKI
                </button>
              )}

              {/* Standard Discard Button (enabled only when 1 legal card is selected) */}
              <button
                type="button"
                disabled={!canNormalDiscardSelected}
                onClick={() =>
                  canNormalDiscardSelected &&
                  singleSelectedCard &&
                  onDiscard(singleSelectedCard.id, false, false)
                }
                className={`px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-1.5 transition ${
                  canNormalDiscardSelected
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                Buang Kartu
              </button>
            </div>
          </>
        ) : (
          <div className="w-full flex items-center justify-between text-xs text-slate-400">
            <span>
              {state.phase === 'ROUND_END' || state.phase === 'MATCH_END'
                ? 'Ronde selesai.'
                : `Menunggu giliran ${state.players[state.currentTurnIndex]?.name ?? ''}...`}
            </span>
            <span className="font-mono-num text-[11px] text-slate-500">
              {player.hand.length} kartu di tangan
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
