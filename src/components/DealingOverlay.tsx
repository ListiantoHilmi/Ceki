import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FastForward, Flame, Shuffle, Sparkles } from 'lucide-react';
import { INITIAL_HAND_SIZE } from '../engine';
import { soundFX } from '../utils/sound';

export type TableSeatPosition = 'bottom' | 'right' | 'top' | 'left';

export interface DealTargetSeat {
  id: string;
  name: string;
  position: TableSeatPosition;
  seatIndex: number;
}

interface DealingOverlayProps {
  gameNumber: number;
  seats: DealTargetSeat[];
  startingSeatIndex: number;
  fastMode?: boolean;
  onComplete: () => void;
}

interface FlyingCardSpec {
  key: string;
  targetPos: TableSeatPosition | 'bom';
  targetSeatId: string | null;
  delaySec: number;
  rotateEnd: number;
  roundIdx: number;
}

const TARGET_COORDS: Record<TableSeatPosition | 'bom', { x: number; y: number }> = {
  bottom: { x: 0, y: 215 },
  right: { x: 270, y: 0 },
  top: { x: 0, y: -205 },
  left: { x: -270, y: 0 },
  bom: { x: 88, y: -42 },
};

export const DealingOverlay: React.FC<DealingOverlayProps> = ({
  gameNumber,
  seats,
  startingSeatIndex,
  fastMode = false,
  onComplete,
}) => {
  const [stage, setStage] = useState<'SHUFFLE' | 'DEAL' | 'BOM'>('SHUFFLE');
  const [dealtCounts, setDealtCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(seats.map((s) => [s.id, 0]))
  );

  const shuffleDurationMs = fastMode ? 550 : 1150;
  const dealStepMs = fastMode ? 24 : 52;
  const totalDealCards = seats.length * INITIAL_HAND_SIZE;
  const dealDurationMs = totalDealCards * dealStepMs + (fastMode ? 240 : 420);
  const bomDurationMs = fastMode ? 220 : 480;

  // Build ordered dealing sequence starting from `startingSeatIndex`, rotating right
  const flyingCards = useMemo<FlyingCardSpec[]>(() => {
    const total = seats.length;
    const seatByIndex = new Map(seats.map((s) => [s.seatIndex, s]));
    const order: DealTargetSeat[] = [];
    for (let offset = 0; offset < total; offset++) {
      const idx = (startingSeatIndex + offset) % total;
      const found = seatByIndex.get(idx);
      if (found) order.push(found);
    }

    const list: FlyingCardSpec[] = [];
    let seq = 0;
    for (let r = 0; r < INITIAL_HAND_SIZE; r++) {
      for (const seat of order) {
        list.push({
          key: `deal_${r}_${seat.id}`,
          targetPos: seat.position,
          targetSeatId: seat.id,
          delaySec: (seq * dealStepMs) / 1000,
          rotateEnd:
            seat.position === 'left'
              ? -16 + (r - 3) * 2
              : seat.position === 'right'
                ? 16 + (r - 3) * 2
                : (r - 3) * 4,
          roundIdx: r,
        });
        seq++;
      }
    }
    return list;
  }, [seats, startingSeatIndex, dealStepMs]);

  useEffect(() => {
    const timers: number[] = [];

    // Stage 1: Shuffle riffle sound bursts
    soundFX.playShuffleRiffle();
    if (!fastMode) {
      timers.push(window.setTimeout(() => soundFX.playShuffleRiffle(), 380));
      timers.push(window.setTimeout(() => soundFX.playShuffleRiffle(), 760));
    }

    // Stage 2: Start Dealing
    timers.push(
      window.setTimeout(() => {
        setStage('DEAL');
        flyingCards.forEach((fc, idx) => {
          timers.push(
            window.setTimeout(() => {
              if (idx % 2 === 0 || !fastMode) {
                soundFX.playDealCard(idx);
              }
              if (fc.targetSeatId) {
                const targetId = fc.targetSeatId;
                setDealtCounts((prev) => ({
                  ...prev,
                  [targetId]: Math.min(INITIAL_HAND_SIZE, (prev[targetId] ?? 0) + 1),
                }));
              }
            }, Math.round(fc.delaySec * 1000))
          );
        });
      }, shuffleDurationMs)
    );

    // Stage 3: Set aside hidden BOM indicator card
    timers.push(
      window.setTimeout(() => {
        setStage('BOM');
        soundFX.playCardDraw();
      }, shuffleDurationMs + dealDurationMs)
    );

    // Complete animation
    timers.push(
      window.setTimeout(() => {
        onComplete();
      }, shuffleDurationMs + dealDurationMs + bomDurationMs)
    );

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [
    fastMode,
    flyingCards,
    shuffleDurationMs,
    dealDurationMs,
    bomDurationMs,
    onComplete,
  ]);

  const seatPosStyle: Record<TableSeatPosition, string> = {
    bottom: 'bottom-6 left-1/2 -translate-x-1/2',
    top: 'top-6 left-1/2 -translate-x-1/2',
    left: 'left-4 sm:left-8 top-1/2 -translate-y-1/2',
    right: 'right-4 sm:right-8 top-1/2 -translate-y-1/2',
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.22 }}
      className="absolute inset-0 z-30 rounded-[32px] bg-slate-950/70 backdrop-blur-[3px] flex flex-col items-center justify-center overflow-hidden select-none"
    >
      {/* Seat Dealing Progress Pills */}
      {seats.map((seat) => {
        const count = dealtCounts[seat.id] ?? 0;
        return (
          <div
            key={seat.id}
            className={`absolute ${seatPosStyle[seat.position]} z-20 px-3 py-1.5 rounded-2xl bg-slate-900/90 border border-emerald-400/35 shadow-lg flex items-center gap-2`}
          >
            <span className="text-xs font-bold text-white max-w-[110px] truncate">
              {seat.name}
            </span>
            <span className="text-[11px] font-mono-num font-extrabold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-400/35">
              {count}/{INITIAL_HAND_SIZE}
            </span>
          </div>
        );
      })}

      {/* Center Deck Stage */}
      <div className="relative w-64 h-64 flex items-center justify-center">
        {/* SHUFFLE STAGE: Riffle Shuffle Split & Interleave */}
        <AnimatePresence mode="wait">
          {stage === 'SHUFFLE' && (
            <motion.div
              key="shuffle-deck"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-24 h-32 flex items-center justify-center"
            >
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const isLeft = i % 2 === 0;
                return (
                  <motion.div
                    key={i}
                    animate={{
                      x: isLeft
                        ? [0, -58, -14, -48, 0, -34, 0]
                        : [0, 58, 14, 48, 0, 34, 0],
                      y: [
                        -i * 1.2,
                        -i * 1.2 - 6,
                        -i * 1.2 + 2,
                        -i * 1.2 - 5,
                        -i * 1.2,
                        -i * 1.2 - 3,
                        -i * 1.2,
                      ],
                      rotate: isLeft
                        ? [0, -14, -3, -11, 0, -7, 0]
                        : [0, 14, 3, 11, 0, 7, 0],
                    }}
                    transition={{
                      duration: shuffleDurationMs / 1000,
                      ease: 'easeInOut',
                      delay: i * 0.02,
                    }}
                    className="absolute w-18 h-26 rounded-xl card-back-pattern border border-amber-300/60 shadow-xl flex items-center justify-center"
                  >
                    <div className="w-[82%] h-[84%] rounded-lg border border-amber-400/35 flex items-center justify-center">
                      <span className="font-display font-bold text-amber-300/85 text-xs tracking-widest">
                        CEKI
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {/* DEAL & BOM STAGES */}
          {(stage === 'DEAL' || stage === 'BOM') && (
            <motion.div
              key="deal-deck"
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              className="relative w-20 h-28 flex items-center justify-center"
            >
              {/* Remaining central deck stack */}
              {[0, 1, 2, 3].map((layer) => (
                <div
                  key={layer}
                  style={{
                    transform: `translate(${layer * 1.5}px, ${-layer * 1.5}px)`,
                  }}
                  className="absolute w-18 h-26 rounded-xl card-back-pattern border border-amber-300/50 shadow-xl flex items-center justify-center"
                >
                  <div className="w-[82%] h-[84%] rounded-lg border border-amber-400/30 flex items-center justify-center">
                    <span className="font-display font-bold text-amber-300/80 text-xs tracking-widest">
                      CEKI
                    </span>
                  </div>
                </div>
              ))}

              {/* Flying Dealt Cards */}
              {flyingCards.map((fc) => {
                const dest = TARGET_COORDS[fc.targetPos];
                return (
                  <motion.div
                    key={fc.key}
                    initial={{ x: 0, y: 0, scale: 0.92, rotate: 0, opacity: 0 }}
                    animate={{
                      x: [0, dest.x * 0.55, dest.x],
                      y: [0, dest.y * 0.55 - 16, dest.y],
                      scale: [0.95, 1.02, 0.72],
                      rotate: [0, fc.rotateEnd * 0.6, fc.rotateEnd],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{
                      duration: fastMode ? 0.28 : 0.42,
                      delay: fc.delaySec,
                      ease: 'easeOut',
                    }}
                    className="absolute w-16 h-23 rounded-lg card-back-pattern border border-amber-300/70 shadow-2xl pointer-events-none"
                  />
                );
              })}

              {/* Hidden BOM Indicator Card Flying Aside */}
              {stage === 'BOM' && (
                <motion.div
                  initial={{ x: 0, y: 0, scale: 0.95, rotate: 0, opacity: 1 }}
                  animate={{
                    x: TARGET_COORDS.bom.x,
                    y: TARGET_COORDS.bom.y,
                    scale: 1.06,
                    rotate: 8,
                    opacity: 1,
                  }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  className="absolute w-16 h-23 rounded-lg card-back-pattern border-2 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.7)] flex flex-col items-center justify-center gap-1"
                >
                  <Flame className="w-5 h-5 text-amber-400 animate-pulse" />
                  <span className="text-[9px] font-extrabold text-amber-200 tracking-wider">
                    BOM?
                  </span>
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Status Banner + Skip Button */}
      <div className="mt-2 flex flex-col items-center gap-3 z-20">
        <div className="px-5 py-2 rounded-full bg-slate-900/95 border border-amber-400/50 shadow-xl flex items-center gap-2.5 text-sm font-extrabold text-amber-200">
          {stage === 'SHUFFLE' && (
            <>
              <Shuffle className="w-4 h-4 text-amber-400 animate-spin" />
              Game #{gameNumber} • Mengocok 52 Kartu...
            </>
          )}
          {stage === 'DEAL' && (
            <>
              <Sparkles className="w-4 h-4 text-emerald-400 animate-pulse" />
              Membagikan {INITIAL_HAND_SIZE} Kartu ke Setiap Pemain...
            </>
          )}
          {stage === 'BOM' && (
            <>
              <Flame className="w-4 h-4 text-orange-400 animate-bounce" />
              Menyisihkan 1 Kartu Penentu BOM (Tertutup)...
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="px-3.5 py-1.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
        >
          <FastForward className="w-3.5 h-3.5" />
          Lewati Animasi
        </button>
      </div>
    </motion.div>
  );
};
