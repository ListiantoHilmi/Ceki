import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Bot, Sparkles, User } from 'lucide-react';
import { BotDifficulty, BotLevel, Player, TARGET_MATCH_SCORE } from '../engine';
import { BotBubble } from '../store/useGameStore';
import { PlayingCard } from './PlayingCard';

interface PlayerSeatProps {
  player: Player;
  isActiveTurn: boolean;
  bubble?: BotBubble;
  position: 'top' | 'left' | 'right';
}

const BOT_BADGE_STYLE: Record<BotDifficulty, { label: string; cls: string }> = {
  EASY_FSM: {
    label: 'BOT · FSM',
    cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  },
  MEDIUM_BT: {
    label: 'BOT · BT',
    cls: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  },
  HARD_HTN: {
    label: 'BOT · HTN',
    cls: 'bg-violet-500/20 text-violet-300 border-violet-400/40',
  },
};

const LEVEL_SHORT: Record<BotLevel, string> = {
  LOW: 'LOW',
  MEDIUM: 'MED',
  HIGH: 'HIGH',
};

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  isActiveTurn,
  bubble,
  position,
}) => {
  const badge = player.botDifficulty
    ? BOT_BADGE_STYLE[player.botDifficulty]
    : null;
  const progressPct = Math.max(
    0,
    Math.min(100, (player.totalScore / TARGET_MATCH_SCORE) * 100)
  );

  const visibleHiddenCards = Math.min(player.hand.length, 9);

  return (
    <div
      className={`relative flex flex-col gap-2 rounded-2xl p-3 backdrop-blur-md transition-all ${
        isActiveTurn
          ? 'bg-slate-900/90 border-2 border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
          : 'bg-slate-950/75 border border-slate-700/70'
      } ${position === 'top' ? 'w-full max-w-md mx-auto' : 'w-full max-w-[260px]'}`}
    >
      {/* Bot Action Speech Bubble */}
      <AnimatePresence>
        {bubble && bubble.text && (
          <motion.div
            key={bubble.timestamp}
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            className={`absolute -top-9 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-bold shadow-lg border ${
              bubble.tone === 'ceki'
                ? 'bg-rose-600 text-white border-rose-300 animate-bounce'
                : bubble.tone === 'win'
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : bubble.tone === 'bom'
                    ? 'bg-orange-600 text-white border-orange-300'
                    : 'bg-slate-900/95 text-emerald-200 border-emerald-400/40'
            }`}
          >
            {bubble.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header Row: Avatar, Name, Badges, Score */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
              isActiveTurn
                ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                : 'bg-slate-800 border-slate-600 text-slate-300'
            }`}
          >
            {player.isBot ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white truncate">
                {player.name}
              </span>
              {player.isCeki && (
                <span className="inline-flex items-center gap-0.5 bg-rose-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full animate-pulse shadow">
                  <AlertTriangle className="w-2.5 h-2.5" />
                  CEKI!
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              {badge && (
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${badge.cls}`}
                >
                  {badge.label} · {LEVEL_SHORT[player.botLevel ?? 'MEDIUM']}
                </span>
              )}
              {!player.hasTakenFromKolam && (
                <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-400/30 flex items-center gap-0.5">
                  <Sparkles className="w-2.5 h-2.5" /> Murni
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-mono-num font-extrabold text-amber-300 leading-none">
            {player.totalScore}
          </div>
          <div className="text-[9px] text-slate-400 font-mono-num">/ 1000</div>
        </div>
      </div>

      {/* Mini Score Progress Bar */}
      <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-emerald-400 to-amber-400 transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Hidden Hand Fan */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center -space-x-4 pl-1">
          {Array.from({ length: visibleHiddenCards }).map((_, idx) => (
            <PlayingCard key={idx} faceDown size="xs" />
          ))}
          {player.hand.length > visibleHiddenCards && (
            <span className="pl-5 text-[10px] font-mono-num text-slate-300">
              +{player.hand.length - visibleHiddenCards}
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono-num text-slate-300 shrink-0">
          {player.hand.length} kartu
        </span>
      </div>

      {/* Card Point (CP) Open Melds */}
      {player.cardPointArea.length > 0 && (
        <div className="pt-1.5 border-t border-slate-700/60">
          <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300/80 mb-1">
            Area CP ({player.cardPointArea.length} set)
          </div>
          <div className="flex flex-wrap gap-2">
            {player.cardPointArea.map((meld) => (
              <div
                key={meld.id}
                className="flex items-center -space-x-2 bg-emerald-950/60 border border-emerald-400/25 rounded-lg p-1"
              >
                {meld.cards.map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
