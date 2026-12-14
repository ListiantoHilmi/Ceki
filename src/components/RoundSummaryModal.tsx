import React from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  Flame,
  Home,
  RotateCcw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { formatCardShort, GameState } from '../engine';
import { PlayingCard } from './PlayingCard';

interface RoundSummaryModalProps {
  state: GameState;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
}

export const RoundSummaryModal: React.FC<RoundSummaryModalProps> = ({
  state,
  onNextRound,
  onPlayAgain,
  onReturnLobby,
}) => {
  const summary = state.lastRoundSummary;
  if (!summary) return null;

  const isMatchEnd = state.phase === 'MATCH_END';
  const matchWinner = summary.matchWinnerId
    ? state.players.find((p) => p.id === summary.matchWinnerId)
    : null;
  const closer = summary.closedByPlayerId
    ? state.players.find((p) => p.id === summary.closedByPlayerId)
    : null;
  const nextStarter = state.players.find((p) => p.id === summary.nextStarterId);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <motion.div
        initial={{ scale: 0.94, y: 18, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="bg-slate-900 border border-amber-400/40 rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6"
      >
        {/* Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold uppercase tracking-widest">
              {isMatchEnd ? (
                <>
                  <Crown className="w-4 h-4" /> Pertandingan Selesai — Juara 1.000 Poin!
                </>
              ) : (
                <>
                  <Trophy className="w-4 h-4" /> Ringkasan Skor Game #{summary.gameNumber}
                </>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-white mt-1">
              {isMatchEnd && matchWinner
                ? `${matchWinner.name} Memenangkan Match!`
                : summary.specialWin
                  ? summary.specialWin.type === 'FULL_TRIS_300'
                    ? 'KEMENANGAN SPESIAL: FULL TRIS (+300)!'
                    : 'KEMENANGAN SPESIAL: MURNI (+250)!'
                  : closer
                    ? `${closer.name} Menutup Permainan!`
                    : 'Tumpukan Kocokan Habis!'}
            </h2>
          </div>

          {summary.closingCard && (
            <div className="flex items-center gap-3 bg-slate-950/80 border border-amber-400/30 rounded-2xl px-3.5 py-2">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Kartu Penutup
                </div>
                <div className="text-sm font-mono-num font-bold text-amber-300">
                  {formatCardShort(summary.closingCard)}
                </div>
              </div>
              <PlayingCard card={summary.closingCard} size="sm" />
            </div>
          )}
        </div>

        {/* Special Win Banner */}
        {summary.specialWin && (
          <div className="mt-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-amber-500/20 border border-amber-400/50 flex items-center gap-3">
            <Sparkles className="w-6 h-6 text-amber-300 shrink-0" />
            <div className="text-sm text-amber-100">
              <strong className="text-amber-300">
                +{summary.specialWin.points} Poin Flat Murni dari KOCOKAN!
              </strong>{' '}
              Bonus penutup tidak ditambahkan dan seluruh perolehan poin lawan pada ronde ini hangus (0).
            </div>
          </div>
        )}

        {/* CEKI Feed Penalty Alert */}
        {summary.cekiFeedEvent && (
          <div className="mt-3 p-3.5 rounded-2xl bg-rose-600/20 border border-rose-400/50 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0" />
            <div className="text-xs sm:text-sm text-rose-100">
              <strong className="text-rose-300">DENDA SUAPAN CEKI!</strong>{' '}
              {state.players.find((p) => p.id === summary.cekiFeedEvent!.feederId)?.name}{' '}
              menyuapi{' '}
              {state.players.find((p) => p.id === summary.cekiFeedEvent!.winnerId)?.name}{' '}
              dan terkena denda{' '}
              <span className="font-mono-num font-extrabold text-rose-300">
                -{summary.cekiFeedEvent.penalty} poin
              </span>
              .
            </div>
          </div>
        )}

        {/* Salip Poin (Overtake Reset) Alert */}
        {summary.overtakes.length > 0 && (
          <div className="mt-3 p-4 rounded-2xl bg-gradient-to-r from-fuchsia-600/25 to-purple-600/25 border-2 border-fuchsia-400/70 flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-fuchsia-300 font-extrabold text-sm uppercase tracking-wider">
              <Zap className="w-5 h-5 fill-fuchsia-400 text-fuchsia-300" />
              SALIP POIN TERJADI! SKOR LAWAN DI-RESET KE 0!
            </div>
            {summary.overtakes.map((ov, idx) => (
              <p key={idx} className="text-xs sm:text-sm text-fuchsia-100">
                <strong>{ov.overtakerName}</strong> ({ov.overtakerNewScore} pts) menyalip{' '}
                <strong>{ov.targetName}</strong> (sebelumnya {ov.targetPreviousScore} pts) → Total skor{' '}
                <strong>{ov.targetName}</strong> langsung menjadi{' '}
                <span className="font-mono-num font-extrabold text-rose-300">0</span>!
              </p>
            ))}
          </div>
        )}

        {/* Detailed Per-Player Breakdown */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {summary.breakdowns.map((bd) => {
            const isRoundWinner =
              bd.isSpecialWinner || summary.closedByPlayerId === bd.playerId;

            return (
              <div
                key={bd.playerId}
                className={`rounded-2xl p-4 border ${
                  bd.wasResetByOvertake
                    ? 'bg-fuchsia-950/35 border-fuchsia-400/60'
                    : isRoundWinner
                      ? 'bg-emerald-950/40 border-emerald-400/50'
                      : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-white">
                      {bd.playerName}
                    </span>
                    {!bd.hasSeri && !summary.specialWin && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/40">
                        Tanpa SERI (Semua Minus)
                      </span>
                    )}
                    {bd.wasResetByOvertake && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-fuchsia-600 text-white">
                        DISALIP → 0!
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-base font-mono-num font-extrabold ${
                      bd.roundScore >= 0 ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {bd.roundScore >= 0 ? `+${bd.roundScore}` : bd.roundScore}
                  </span>
                </div>

                {/* Cards Visualization */}
                <div className="flex flex-wrap gap-2 mb-3">
                  {[...bd.cpMelds, ...bd.handMelds].map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center -space-x-2 bg-emerald-950/60 border border-emerald-500/30 rounded-lg p-1"
                    >
                      {m.cards.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" />
                      ))}
                    </div>
                  ))}
                  {bd.deadwood.length > 0 && (
                    <div className="flex items-center -space-x-2 bg-rose-950/40 border border-rose-500/30 rounded-lg p-1">
                      {bd.deadwood.map((c) => (
                        <PlayingCard key={c.id} card={c} size="xs" dimmed />
                      ))}
                    </div>
                  )}
                </div>

                {/* Numeric Audit Rows */}
                {!summary.specialWin ? (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300 border-t border-slate-800/80 pt-2">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kartu Jadi:</span>
                      <span className="font-mono-num text-emerald-300">
                        +{bd.meldPoints}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kartu Mati:</span>
                      <span className="font-mono-num text-rose-300">
                        {bd.deadwoodPenalty}
                      </span>
                    </div>
                    {bd.unusedBomPenalty < 0 && (
                      <div className="flex justify-between">
                        <span className="text-orange-300 flex items-center gap-0.5">
                          <Flame className="w-3 h-3" /> BOM Mati:
                        </span>
                        <span className="font-mono-num text-orange-300">
                          {bd.unusedBomPenalty}
                        </span>
                      </div>
                    )}
                    {bd.bomDiscardPenalty < 0 && (
                      <div className="flex justify-between">
                        <span className="text-orange-300">Buang BOM:</span>
                        <span className="font-mono-num text-orange-300">
                          {bd.bomDiscardPenalty}
                        </span>
                      </div>
                    )}
                    {bd.initialDealBonus > 0 && (
                      <div className="flex justify-between">
                        <span className="text-sky-300">Bonus Awal:</span>
                        <span className="font-mono-num text-sky-300">
                          +{bd.initialDealBonus}
                        </span>
                      </div>
                    )}
                    {bd.closingBonus > 0 && (
                      <div className="flex justify-between">
                        <span className="text-amber-300">Bonus Tutup:</span>
                        <span className="font-mono-num text-amber-300">
                          +{bd.closingBonus}
                        </span>
                      </div>
                    )}
                    {bd.cekiFeedPenalty < 0 && (
                      <div className="flex justify-between">
                        <span className="text-rose-300">Suapan CEKI:</span>
                        <span className="font-mono-num text-rose-300">
                          {bd.cekiFeedPenalty}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 border-t border-slate-800/80 pt-2">
                    {bd.isSpecialWinner
                      ? `Pemenang Spesial Flat (+${bd.roundScore} poin)`
                      : 'Poin ronde hangus (0) akibat kemenangan spesial lawan'}
                  </div>
                )}

                {/* Total Score Transition */}
                <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Akumulasi Skor:</span>
                  <div className="flex items-center gap-1.5 font-mono-num font-bold">
                    <span className="text-slate-400">{bd.previousTotalScore}</span>
                    <ArrowRight className="w-3 h-3 text-slate-500" />
                    {bd.wasResetByOvertake ? (
                      <>
                        <span className="line-through text-slate-500">
                          {bd.previousTotalScore + bd.roundScore}
                        </span>
                        <span className="text-fuchsia-300 text-sm">0</span>
                      </>
                    ) : (
                      <span className="text-amber-300 text-sm">
                        {bd.newTotalScore}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Action Buttons */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {!isMatchEnd && nextStarter ? (
            <div className="text-xs text-slate-300">
              Pemain pertama di Game #{summary.gameNumber + 1}:{' '}
              <strong className="text-emerald-300">{nextStarter.name}</strong>{' '}
              (peraih poin tertinggi ronde ini)
            </div>
          ) : (
            <div className="text-xs text-amber-300 font-semibold">
              Selamat kepada juara match!
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onReturnLobby}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <Home className="w-4 h-4" />
              Lobi
            </button>
            {isMatchEnd ? (
              <button
                type="button"
                onClick={onPlayAgain}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-sm flex items-center gap-1.5 shadow-lg transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Main Match Baru
              </button>
            ) : (
              <button
                type="button"
                onClick={onNextRound}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-sm flex items-center gap-1.5 shadow-lg transition cursor-pointer"
              >
                Lanjut Game #{summary.gameNumber + 1}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
