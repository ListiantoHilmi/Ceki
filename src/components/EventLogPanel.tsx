import React, { useEffect, useRef } from 'react';
import { ScrollText } from 'lucide-react';
import { GameEvent, GameEventType } from '../engine';

interface EventLogPanelProps {
  events: GameEvent[];
}

const EVENT_COLOR: Partial<Record<GameEventType, string>> = {
  ROUND_START: 'text-emerald-300 font-semibold',
  INITIAL_BONUS: 'text-sky-300',
  TAKE_KOLAM: 'text-teal-300',
  LAY_MELD: 'text-sky-300 font-semibold',
  BOM_REVEAL: 'text-amber-300 font-bold bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-400/30',
  BOM_PENALTY: 'text-orange-300 font-semibold bg-orange-500/10 px-2 py-1 rounded-lg border border-orange-400/30',
  CEKI_DECLARE: 'text-rose-300 font-bold bg-rose-500/10 px-2 py-1 rounded-lg border border-rose-400/30',
  CEKI_CANCEL: 'text-amber-200 italic',
  CEKI_FEED: 'text-rose-300 font-extrabold bg-rose-600/20 px-2 py-1 rounded-lg border border-rose-400/50',
  CLOSE_ROUND: 'text-yellow-300 font-bold',
  SPECIAL_WIN: 'text-amber-200 font-extrabold bg-amber-500/20 px-2 py-1 rounded-lg border border-amber-300/60',
  OVERTAKE_RESET: 'text-fuchsia-200 font-extrabold bg-fuchsia-600/20 px-2 py-1 rounded-lg border border-fuchsia-400/50',
  MATCH_END: 'text-yellow-200 font-extrabold',
};

export const EventLogPanel: React.FC<EventLogPanelProps> = ({ events }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events.length]);

  return (
    <div className="bg-slate-900/85 border border-slate-700/70 rounded-2xl p-3.5 backdrop-blur-md flex flex-col h-72 lg:h-[340px]">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
          <ScrollText className="w-3.5 h-3.5" />
          Log Aktivitas
        </h3>
        <span className="text-[10px] font-mono-num text-slate-500">
          {events.length} aksi
        </span>
      </div>

      <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-1.5 text-[11px] leading-snug">
        {events.map((ev) => (
          <div
            key={ev.id}
            className={EVENT_COLOR[ev.type] ?? 'text-slate-300'}
          >
            <span className="text-[9px] font-mono-num text-slate-500 mr-1.5">
              [T{ev.turn}]
            </span>
            {ev.message}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};
