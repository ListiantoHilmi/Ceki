import React from 'react';
import { AlertTriangle, Crown, Flame, Sparkles, Trophy } from 'lucide-react';
import { GameState, TARGET_MATCH_SCORE } from '../engine';

interface ScoreboardPanelProps {
  state: GameState;
}

export const ScoreboardPanel: React.FC<ScoreboardPanelProps> = ({ state }) => {
  const ranked = [...state.players].sort((a, b) => b.totalScore - a.totalScore);

  return (
    <div className="bg-slate-900/85 border border-slate-700/70 rounded-2xl p-3.5 backdrop-blur-md">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5" />
          Klasemen (Target {TARGET_MATCH_SCORE})
        </h3>
        <span className="text-[11px] font-mono-num text-slate-400">
          Game #{state.gameNumber}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {ranked.map((p, rankIdx) => {
          const pct = Math.max(
            0,
            Math.min(100, (p.totalScore / TARGET_MATCH_SCORE) * 100)
          );
          const isActive = state.players[state.currentTurnIndex]?.id === p.id;

          return (
            <div
              key={p.id}
              className={`rounded-xl p-2.5 border transition ${
                isActive
                  ? 'bg-slate-800/90 border-amber-400/60'
                  : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-mono-num font-bold text-slate-400 w-4">
                    #{rankIdx + 1}
                  </span>
                  {rankIdx === 0 && p.totalScore > 0 && (
                    <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-white truncate">
                    {p.name}
                  </span>
                  {p.isCeki && (
                    <span className="text-[9px] font-extrabold bg-rose-600 text-white px-1.5 rounded-full">
                      CEKI
                    </span>
                  )}
                </div>
                <span className="text-sm font-mono-num font-extrabold text-amber-300">
                  {p.totalScore}
                </span>
              </div>

              <div className="mt-1.5 w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    rankIdx === 0
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                      : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                <div className="flex items-center gap-2">
                  {!p.hasTakenFromKolam && (
                    <span className="text-emerald-300 flex items-center gap-0.5">
                      <Sparkles className="w-2.5 h-2.5" /> Murni
                    </span>
                  )}
                  {p.initialDealBonus > 0 && (
                    <span className="text-sky-300">
                      Awal +{p.initialDealBonus}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {p.bomDiscardPenalty < 0 && (
                    <span className="text-orange-400 flex items-center gap-0.5 font-mono-num">
                      <Flame className="w-2.5 h-2.5" />
                      {p.bomDiscardPenalty}
                    </span>
                  )}
                  {p.cekiFeedPenalty < 0 && (
                    <span className="text-rose-400 flex items-center gap-0.5 font-mono-num">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {p.cekiFeedPenalty}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
