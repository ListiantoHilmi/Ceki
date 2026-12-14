import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Play,
  Sparkles,
  Users,
  Wifi,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const HomeScreen: React.FC = () => {
  const { setScreen, setShowRulesModal } = useGameStore();
  const [showModeSelect, setShowModeSelect] = useState(false);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Ambient Felt & Gold Glow */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[520px] rounded-full bg-emerald-600/18 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-[420px] h-[320px] rounded-full bg-amber-500/12 blur-3xl" />

      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center text-center">
        {/* Decorative Fanned Mini Cards */}
        <div className="flex items-center justify-center mb-6 select-none">
          {[
            { rank: 'A', suit: '♠', color: 'text-slate-900', rot: -16, y: 8 },
            { rank: 'K', suit: '♥', color: 'text-rose-600', rot: -6, y: 0 },
            { rank: 'Q', suit: '♦', color: 'text-rose-600', rot: 6, y: 0 },
            { rank: 'J', suit: '♣', color: 'text-slate-900', rot: 16, y: 8 },
          ].map((c, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 20, rotate: 0 }}
              animate={{ opacity: 1, y: c.y, rotate: c.rot }}
              transition={{ delay: idx * 0.08, type: 'spring', stiffness: 260, damping: 20 }}
              className={`w-14 h-20 sm:w-16 sm:h-23 -mx-2 rounded-xl bg-gradient-to-br from-white via-slate-50 to-slate-200 border border-amber-300/70 shadow-xl flex flex-col justify-between p-1.5 font-bold ${c.color}`}
            >
              <div className="text-left leading-none text-xs font-mono-num">
                {c.rank}
                <div className="text-[10px]">{c.suit}</div>
              </div>
              <div className="text-xl sm:text-2xl leading-none">{c.suit}</div>
              <div className="text-right leading-none text-xs font-mono-num rotate-180">
                {c.rank}
              </div>
            </motion.div>
          ))}
        </div>

        {/* Brand Badge & Title */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-bold tracking-wider uppercase mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          Dek Remi 52 Kartu Tanpa Joker
        </div>

        <h1 className="text-5xl sm:text-6xl font-display font-extrabold text-white tracking-tight">
          CEKI <span className="text-amber-400">52</span>
        </h1>
        <p className="text-sm sm:text-base text-slate-400 mt-2.5 max-w-lg">
          Mainkan permainan kartu CEKI klasik secara solo melawan Bot AI cerdas atau buat Local Room untuk mabar bersama teman!
        </p>

        {/* Interactive Stage: PLAY Button -> SOLO / LOCAL Mode Selection */}
        <div className="mt-8 w-full min-h-[210px] flex flex-col items-center justify-center">
          <AnimatePresence mode="wait">
            {!showModeSelect ? (
              <motion.div
                key="play-stage"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92, y: -12 }}
                transition={{ duration: 0.22 }}
                className="flex flex-col items-center gap-5"
              >
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setShowModeSelect(true)}
                  className="group relative px-14 py-5 rounded-3xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-2xl tracking-widest uppercase shadow-[0_0_45px_rgba(251,191,36,0.45)] flex items-center gap-3.5 cursor-pointer transition"
                >
                  <Play className="w-7 h-7 fill-current transition-transform group-hover:translate-x-0.5" />
                  PLAY
                </motion.button>

                <button
                  type="button"
                  onClick={() => setShowRulesModal(true)}
                  className="px-4 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <BookOpen className="w-4 h-4" />
                  Panduan Aturan Main
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="mode-stage"
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.24 }}
                className="w-full"
              >
                <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300/90 mb-4">
                  Pilih Mode Permainan
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* SOLO Mode Card */}
                  <motion.button
                    type="button"
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setScreen('LOBBY')}
                    className="text-left p-6 rounded-3xl bg-slate-900/90 hover:bg-slate-800/95 border-2 border-emerald-500/40 hover:border-emerald-400 shadow-xl transition cursor-pointer flex flex-col justify-between gap-4 group"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                        <Bot className="w-6 h-6" />
                      </div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                        Single Player
                      </span>
                    </div>
                    <div>
                      <h2 className="text-2xl font-display font-extrabold text-white group-hover:text-emerald-300 transition">
                        SOLO
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                        Bermain sendiri melawan Bot AI (FSM, BT, HTN dengan level Low, Medium, atau High) atau jalankan simulasi benchmark AI vs AI.
                      </p>
                    </div>
                  </motion.button>

                  {/* LOCAL Mode Card */}
                  <motion.button
                    type="button"
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setScreen('LOCAL_ROOM')}
                    className="text-left p-6 rounded-3xl bg-slate-900/90 hover:bg-slate-800/95 border-2 border-amber-400/45 hover:border-amber-300 shadow-xl transition cursor-pointer flex flex-col justify-between gap-4 group"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                        <Users className="w-6 h-6" />
                      </div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 flex items-center gap-1">
                        <Wifi className="w-3 h-3" /> Mabar ID
                      </span>
                    </div>
                    <div>
                      <h2 className="text-2xl font-display font-extrabold text-white group-hover:text-amber-300 transition">
                        LOCAL
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                        Buat <strong>Local Room</strong> dengan Room ID unik untuk mabar bersama teman (Wi-Fi lokal / tab lain), kursi kosong diisi Bot AI.
                      </p>
                    </div>
                  </motion.button>
                </div>

                <div className="mt-5 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowModeSelect(false)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Kembali
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRulesModal(true)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Aturan Main
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
