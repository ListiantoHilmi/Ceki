import React from 'react';
import { motion } from 'framer-motion';
import { Flame, Lock } from 'lucide-react';
import { Card, Suit } from '../engine';

export interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  highlighted?: boolean;
  meldTag?: 'SERI' | 'TRIS' | 'ACE_SET' | null;
  dimmed?: boolean;
  locked?: boolean;
  rotatedBom?: boolean;
  positionBadge?: string;
  interactive?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
}

const SUIT_SYMBOL: Record<Suit, string> = {
  SPADE: '♠',
  HEART: '♥',
  DIAMOND: '♦',
  CLUB: '♣',
};

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  xs: 'w-9 h-13 text-[10px] rounded',
  sm: 'w-12 h-17 text-xs rounded-md',
  md: 'w-16 h-23 text-sm rounded-lg',
  lg: 'w-[74px] h-[106px] sm:w-[82px] sm:h-[118px] text-base rounded-xl',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  selected = false,
  highlighted = false,
  meldTag = null,
  dimmed = false,
  locked = false,
  rotatedBom = false,
  positionBadge,
  interactive = false,
  onClick,
  onMouseEnter,
  onMouseLeave,
  className = '',
}) => {
  const isRed = card?.suit === 'HEART' || card?.suit === 'DIAMOND';
  const isBom = Boolean(card?.isBom && !faceDown);

  const ringClass = selected
    ? 'ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.55)] -translate-y-3'
    : highlighted
      ? 'ring-2 ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.55)] -translate-y-2'
      : isBom
        ? 'ring-2 ring-amber-400/90 shadow-[0_0_14px_rgba(245,158,11,0.5)]'
        : meldTag
          ? 'ring-2 ring-sky-400/70'
          : 'ring-1 ring-slate-300/80';

  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{
        opacity: dimmed ? 0.55 : 1,
        scale: 1,
        rotate: rotatedBom ? 90 : 0,
      }}
      whileHover={interactive && !locked ? { y: selected ? -14 : -8 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      disabled={!interactive && !onClick}
      className={`relative select-none shrink-0 flex flex-col justify-between overflow-hidden transition-shadow ${
        SIZE_CLASSES[size]
      } ${
        faceDown
          ? 'card-back-pattern border border-amber-300/40 shadow-md'
          : 'bg-gradient-to-br from-white via-slate-50 to-slate-100 shadow-lg'
      } ${ringClass} ${
        interactive && !locked ? 'cursor-pointer' : 'cursor-default'
      } ${className}`}
    >
      {faceDown ? (
        <div className="w-full h-full flex items-center justify-center p-1">
          <div className="w-full h-full rounded border border-amber-400/35 flex items-center justify-center">
            <span className="font-display font-bold text-amber-300/80 text-[10px] tracking-widest">
              {size === 'xs' ? 'C' : 'CEKI'}
            </span>
          </div>
        </div>
      ) : card ? (
        <>
          {/* Top-left corner */}
          <div
            className={`flex flex-col items-start leading-none px-1.5 pt-1 font-bold ${
              isRed ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            <span className="font-mono-num tracking-tighter">{card.rank}</span>
            <span className={size === 'xs' ? 'text-[9px]' : 'text-xs'}>
              {SUIT_SYMBOL[card.suit]}
            </span>
          </div>

          {/* Center watermark suit */}
          <div
            className={`flex items-center justify-center leading-none ${
              size === 'xs'
                ? 'text-sm'
                : size === 'sm'
                  ? 'text-xl'
                  : size === 'md'
                    ? 'text-2xl'
                    : 'text-3xl'
            } ${isRed ? 'text-rose-600/90' : 'text-slate-900/90'}`}
          >
            {SUIT_SYMBOL[card.suit]}
          </div>

          {/* Bottom-right corner */}
          <div
            className={`flex flex-col items-end leading-none px-1.5 pb-1 font-bold rotate-180 ${
              isRed ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            <span className="font-mono-num tracking-tighter">{card.rank}</span>
          </div>

          {/* BOM Glow Badge */}
          {isBom && (
            <div className="absolute top-0.5 right-0.5 bg-gradient-to-r from-amber-500 to-orange-600 text-white text-[8px] font-extrabold px-1 py-0.5 rounded flex items-center gap-0.5 shadow">
              <Flame className="w-2.5 h-2.5" />
              {size !== 'xs' && 'BOM'}
            </div>
          )}

          {/* Auto-meld indicator pill */}
          {meldTag && !isBom && size === 'lg' && (
            <div
              className={`absolute bottom-1 left-1 text-[8px] font-bold px-1 py-0.5 rounded shadow-sm ${
                meldTag === 'SERI'
                  ? 'bg-emerald-600 text-white'
                  : meldTag === 'ACE_SET'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-sky-600 text-white'
              }`}
            >
              {meldTag === 'ACE_SET' ? 'AS' : meldTag}
            </div>
          )}
        </>
      ) : null}

      {/* Top position badge (e.g. #1..#7 in Kolam) */}
      {positionBadge && (
        <span className="absolute top-0.5 left-1/2 -translate-x-1/2 bg-slate-900/85 text-amber-300 text-[9px] font-mono-num font-bold px-1.5 py-0.2 rounded-full border border-amber-400/40">
          {positionBadge}
        </span>
      )}

      {/* Lock overlay (BOM lock or depth >= 8) */}
      {locked && (
        <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center backdrop-blur-[0.5px]">
          <div className="bg-slate-900/90 border border-slate-600/80 rounded-full p-1 text-slate-300 shadow">
            <Lock className="w-3 h-3" />
          </div>
        </div>
      )}
    </motion.button>
  );
};
