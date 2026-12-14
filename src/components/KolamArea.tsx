import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flame, Layers, Lock, Sparkles } from 'lucide-react';
import {
  formatCardShort,
  GameState,
  getKolamTakeValidation,
  MAX_KOLAM_DEPTH,
  Meld,
} from '../engine';
import { PlayingCard } from './PlayingCard';

interface KolamAreaProps {
  state: GameState;
  isHumanDrawTurn: boolean;
  humanIndex: number;
  onDrawKocokan: () => void;
  onTakeKolam: (targetIndex: number, meldCardIds?: string[]) => void;
}

export const KolamArea: React.FC<KolamAreaProps> = ({
  state,
  isHumanDrawTurn,
  humanIndex,
  onDrawKocokan,
  onTakeKolam,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [meldChoiceModal, setMeldChoiceModal] = useState<{
    targetIndex: number;
    melds: Meld[];
  } | null>(null);

  const topIdx = state.kolam.length - 1;

  // Precompute validations for top 7 kolam cards during human's draw phase
  const validations = useMemo(() => {
    const map = new Map<number, ReturnType<typeof getKolamTakeValidation>>();
    if (!isHumanDrawTurn) return map;
    for (let i = Math.max(0, state.kolam.length - MAX_KOLAM_DEPTH); i < state.kolam.length; i++) {
      map.set(i, getKolamTakeValidation(state, humanIndex, i));
    }
    return map;
  }, [state, isHumanDrawTurn, humanIndex]);

  // Display up to the last 11 cards in kolam so older buried cards don't overflow
  const visibleStart = Math.max(0, state.kolam.length - 11);
  const visibleItems = state.kolam.slice(visibleStart);

  const hoveredValidation = hoveredIdx !== null ? validations.get(hoveredIdx) : null;

  const handleCardClick = (actualIndex: number) => {
    if (!isHumanDrawTurn) return;
    const val = validations.get(actualIndex);
    if (!val || !val.valid) return;

    if (val.meldOptions.length === 1) {
      onTakeKolam(actualIndex, val.meldOptions[0].cards.map((c) => c.id));
    } else {
      setMeldChoiceModal({ targetIndex: actualIndex, melds: val.meldOptions });
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-3xl mx-auto">
      {/* Top Row: Kocokan Deck + BOM Indicator Card */}
      <div className="flex flex-wrap items-center justify-center gap-5 sm:gap-8">
        {/* KOCOKAN */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="relative">
            {/* Stacked deck illusion */}
            {state.kocokan.length > 4 && (
              <div className="absolute top-1 left-1 w-16 h-23 rounded-lg bg-slate-800 border border-amber-300/20" />
            )}
            {state.kocokan.length > 1 && (
              <div className="absolute top-0.5 left-0.5 w-16 h-23 rounded-lg bg-slate-900 border border-amber-300/25" />
            )}
            <PlayingCard
              faceDown
              size="md"
              interactive={isHumanDrawTurn && state.kocokan.length > 0}
              highlighted={isHumanDrawTurn && state.kocokan.length > 0}
              onClick={isHumanDrawTurn ? onDrawKocokan : undefined}
            />
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-slate-950/95 border border-emerald-400/50 text-emerald-300 text-[11px] font-mono-num font-bold px-2 py-0.5 rounded-full shadow flex items-center gap-1 whitespace-nowrap">
              <Layers className="w-3 h-3" />
              {state.kocokan.length}
            </div>
          </div>
          <span className="text-[11px] font-semibold tracking-wider uppercase text-emerald-200/80 mt-1">
            Kocokan
          </span>
        </div>

        {/* BOM INDICATOR CARD */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="relative">
            <PlayingCard
              card={state.bomIndicatorCard}
              faceDown={!state.isBomRevealed}
              size="md"
            />
            {state.isBomRevealed ? (
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-orange-600 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-lg flex items-center gap-1 whitespace-nowrap"
              >
                <Flame className="w-3 h-3" />
                BOM: {state.bomIndicatorCard.rank}
              </motion.div>
            ) : (
              <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-slate-600 text-slate-300 text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap">
                Buka Putaran 2
              </div>
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-wider uppercase text-amber-200/80 mt-1">
            Kartu BOM
          </span>
        </div>
      </div>

      {/* KOLAM (Discard Ribbon with top-7 indicator & BOM sideways lock) */}
      <div className="w-full bg-slate-950/45 border border-emerald-400/20 rounded-2xl px-3 py-3 backdrop-blur-sm">
        <div className="flex items-center justify-between mb-2 px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">
              KOLAM ({state.kolam.length} kartu)
            </span>
            {!state.isBomRevealed ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/40">
                Putaran 1: Tidak boleh ambil Kolam (wajib Kocokan)
              </span>
            ) : (
              <span className="text-[11px] text-emerald-200/65 hidden sm:inline">
                • Maks. 7 kartu teratas (#1–#7) • Kanan = terbaru
              </span>
            )}
          </div>
          {visibleStart > 0 && (
            <span className="text-[10px] text-slate-400 font-mono-num">
              +{visibleStart} kartu terkubur
            </span>
          )}
        </div>

        {state.kolam.length === 0 ? (
          <div className="h-24 flex items-center justify-center text-xs text-emerald-200/45 border border-dashed border-emerald-400/20 rounded-xl">
            Kolam masih kosong — kartu buangan akan muncul di sini
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 overflow-x-auto py-3 px-2 min-h-[112px]">
            {visibleItems.map((item, relIdx) => {
              const actualIdx = visibleStart + relIdx;
              const depth = topIdx - actualIdx + 1;
              const isWithinSeven = depth <= MAX_KOLAM_DEPTH;
              const isBomCardInKolam = state.isBomRevealed && item.card.isBom;
              const isLocked = item.isLockedByBom || !isWithinSeven;
              const val = validations.get(actualIdx);
              const isTakeable = Boolean(isHumanDrawTurn && val?.valid);
              const isInHoverSlice =
                hoveredIdx !== null &&
                hoveredValidation?.valid &&
                actualIdx >= hoveredIdx;

              return (
                <div
                  key={`${item.card.id}_${actualIdx}`}
                  className={`relative flex flex-col items-center ${
                    isBomCardInKolam ? 'mx-3' : ''
                  }`}
                >
                  <PlayingCard
                    card={item.card}
                    faceDown={Boolean(item.isFaceDown)}
                    size="md"
                    rotatedBom={isBomCardInKolam}
                    dimmed={isLocked && !isBomCardInKolam}
                    locked={isLocked && !isBomCardInKolam}
                    highlighted={Boolean(isInHoverSlice)}
                    interactive={isTakeable}
                    positionBadge={
                      isWithinSeven && !item.isFaceDown ? `#${depth}` : undefined
                    }
                    onClick={() => handleCardClick(actualIdx)}
                    onMouseEnter={() => setHoveredIdx(actualIdx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                  {isTakeable && (
                    <span className="mt-1 text-[9px] font-bold text-emerald-300 bg-emerald-950/90 border border-emerald-400/50 px-1.5 rounded-full">
                      Ambil
                    </span>
                  )}
                  {isBomCardInKolam && (
                    <span className="mt-1 text-[9px] font-bold text-amber-300 bg-amber-950/90 border border-amber-400/60 px-1.5 rounded-full flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> KUNCI
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Contextual Hover Feedback Bar */}
        <div className="min-h-[22px] flex items-center justify-center mt-1">
          {isHumanDrawTurn && hoveredIdx !== null && hoveredValidation ? (
            hoveredValidation.valid ? (
              <p className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Klik untuk ambil {hoveredValidation.depth} kartu → Turunkan{' '}
                <span className="font-bold">
                  {hoveredValidation.meldOptions[0].type}
                </span>{' '}
                (
                {hoveredValidation.meldOptions[0].cards
                  .map(formatCardShort)
                  .join(' ')}
                ) ke CP
              </p>
            ) : (
              <p className="text-xs text-rose-300/90">
                Tidak bisa diambil: {hoveredValidation.reason}
              </p>
            )
          ) : isHumanDrawTurn ? (
            <p className="text-[11px] text-emerald-100/70">
              Giliran Anda menarik: klik tumpukan <strong>Kocokan</strong> atau pilih kartu berlabel <strong>Ambil</strong> di Kolam.
            </p>
          ) : null}
        </div>
      </div>

      {/* Meld Choice Modal if multiple valid melds exist for a Kolam click */}
      <AnimatePresence>
        {meldChoiceModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setMeldChoiceModal(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-emerald-400/40 rounded-2xl p-5 max-w-md w-full shadow-2xl"
            >
              <h3 className="text-base font-bold text-white mb-1">
                Pilih Kombinasi yang Diturunkan ke CP
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                Kartu target dapat membentuk lebih dari satu kombinasi sah:
              </p>
              <div className="flex flex-col gap-2.5 max-h-72 overflow-y-auto">
                {meldChoiceModal.melds.map((meld) => (
                  <button
                    key={meld.id}
                    type="button"
                    onClick={() => {
                      onTakeKolam(
                        meldChoiceModal.targetIndex,
                        meld.cards.map((c) => c.id)
                      );
                      setMeldChoiceModal(null);
                    }}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-800/80 hover:bg-emerald-900/50 border border-slate-700 hover:border-emerald-400/60 transition cursor-pointer"
                  >
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      {meld.type === 'ACE_SET' ? 'AS SET' : meld.type}
                    </span>
                    <div className="flex gap-1">
                      {meld.cards.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMeldChoiceModal(null)}
                className="mt-4 w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Batal
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
