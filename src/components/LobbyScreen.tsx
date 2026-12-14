import React from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  Cpu,
  Eye,
  Gauge,
  Play,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { BotDifficulty, BotLevel, PlayerConfig } from '../engine';
import { useGameStore } from '../store/useGameStore';

const ALGO_INFO: Record<
  BotDifficulty,
  { name: string; desc: string; badge: string }
> = {
  EASY_FSM: {
    name: 'FSM',
    desc: 'Finite State Machine berbasis transisi status reaktif',
    badge: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15',
  },
  MEDIUM_BT: {
    name: 'BT',
    desc: 'Behavior Tree berbasis Selector/Sequence taktis',
    badge: 'text-sky-300 border-sky-400/50 bg-sky-500/15',
  },
  HARD_HTN: {
    name: 'HTN',
    desc: 'Hierarchical Task Network Planner strategis (World State)',
    badge: 'text-violet-300 border-violet-400/50 bg-violet-500/15',
  },
};

const LEVEL_INFO: Record<
  BotLevel,
  { label: string; shortDesc: string; activeCls: string }
> = {
  LOW: {
    label: 'Low',
    shortDesc: 'Dasar (agresif ambil kolam, minim defensif)',
    activeCls: 'text-slate-100 border-slate-400/60 bg-slate-600/40',
  },
  MEDIUM: {
    label: 'Medium',
    shortDesc: 'Seimbang (anti-BOM, kontrol kedalaman & defensif)',
    activeCls: 'text-amber-200 border-amber-400/60 bg-amber-500/20',
  },
  HIGH: {
    label: 'High',
    shortDesc: 'Optimal (card counting, anti-suapan penuh & taktis)',
    activeCls: 'text-rose-200 border-rose-400/60 bg-rose-500/20',
  },
};

const SEAT_LABELS_4 = ['Kursi Bawah (Anda)', 'Kursi Kanan', 'Kursi Atas', 'Kursi Kiri'];
const SEAT_LABELS_3 = ['Kursi Bawah (Anda)', 'Kursi Kanan', 'Kursi Kiri'];

export const LobbyScreen: React.FC = () => {
  const {
    playerCount,
    seatConfigs,
    setPlayerCount,
    updateSeatConfig,
    startMatch,
    startWatchAIVsAI,
    setScreen,
    setShowRulesModal,
  } = useGameStore();

  const activeSeats = seatConfigs.slice(0, playerCount);
  const seatLabels = playerCount === 4 ? SEAT_LABELS_4 : SEAT_LABELS_3;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 relative overflow-hidden flex flex-col">
      {/* Ambient Emerald & Gold Glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full bg-emerald-600/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[460px] h-[360px] rounded-full bg-amber-500/10 blur-3xl" />

      <div className="relative z-10 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex-1 flex flex-col justify-center">
        {/* Back to Mode Selection */}
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setScreen('HOME')}
            className="px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Menu Mode
          </button>
          <span className="text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
            Mode SOLO vs Bot AI
          </span>
        </div>

        {/* Hero Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-bold tracking-wider uppercase mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Dek Remi 52 Kartu Tanpa Joker • Fair AI Benchmark
          </div>
          <h1 className="text-4xl sm:text-5xl font-display font-extrabold text-white tracking-tight">
            CEKI <span className="text-amber-400">52</span> Web Arena
          </h1>
          <p className="text-sm sm:text-base text-slate-400 mt-2 max-w-2xl mx-auto">
            Atur algoritma Bot AI (<strong>FSM</strong>, <strong>Behavior Tree</strong>, &amp; <strong>HTN Planner</strong>) beserta tingkat kecerdasannya masing-masing (<strong>Low</strong>, <strong>Medium</strong>, atau <strong>High</strong>).
          </p>
        </div>

        {/* Main Configuration Card */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl backdrop-blur-md">
          {/* Top Bar: Player Count + Rules Button */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-amber-400" />
              <div>
                <div className="text-sm font-bold text-white">Jumlah Pemain</div>
                <div className="text-xs text-slate-400">
                  Urutan giliran berputar ke kanan (3 atau 4 kursi)
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                {([3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPlayerCount(cnt)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                      playerCount === cnt
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cnt} Pemain
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowRulesModal(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer transition"
              >
                <BookOpen className="w-4 h-4" />
                Aturan Main
              </button>
            </div>
          </div>

          {/* Seat Configuration Grid */}
          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {activeSeats.map((seat: PlayerConfig, idx: number) => {
              const algo = seat.botDifficulty ?? 'MEDIUM_BT';
              const level = seat.botLevel ?? 'MEDIUM';
              const algoInfo = ALGO_INFO[algo];
              const levelInfo = LEVEL_INFO[level];

              return (
                <div
                  key={seat.id}
                  className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                          seat.isBot
                            ? 'bg-violet-500/15 border-violet-400/40 text-violet-300'
                            : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        }`}
                      >
                        {seat.isBot ? (
                          <Bot className="w-4 h-4" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          {seatLabels[idx]}
                        </div>
                        <input
                          type="text"
                          value={seat.name}
                          onChange={(e) =>
                            updateSeatConfig(idx, { name: e.target.value })
                          }
                          className="bg-transparent text-sm font-bold text-white focus:outline-none border-b border-transparent focus:border-amber-400 w-36"
                        />
                      </div>
                    </div>

                    {idx === 0 ? (
                      <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-700 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => updateSeatConfig(0, { isBot: false })}
                          className={`px-2.5 py-1 rounded-md cursor-pointer ${
                            !seat.isBot
                              ? 'bg-emerald-500 text-slate-950'
                              : 'text-slate-400'
                          }`}
                        >
                          Human
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSeatConfig(0, {
                              isBot: true,
                              botDifficulty: seat.botDifficulty ?? 'HARD_HTN',
                              botLevel: seat.botLevel ?? 'HIGH',
                            })
                          }
                          className={`px-2.5 py-1 rounded-md cursor-pointer ${
                            seat.isBot
                              ? 'bg-violet-500 text-white'
                              : 'text-slate-400'
                          }`}
                        >
                          Bot AI
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                        Lawan AI
                      </span>
                    )}
                  </div>

                  {seat.isBot ? (
                    <div className="space-y-2.5">
                      {/* Row 1: Algorithm (FSM / BT / HTN) */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                          <Cpu className="w-3 h-3" /> Algoritma AI
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['EASY_FSM', 'MEDIUM_BT', 'HARD_HTN'] as BotDifficulty[]).map(
                            (diff) => (
                              <button
                                key={diff}
                                type="button"
                                onClick={() =>
                                  updateSeatConfig(idx, { botDifficulty: diff })
                                }
                                className={`py-1.5 px-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                  algo === diff
                                    ? ALGO_INFO[diff].badge
                                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600'
                                }`}
                              >
                                {ALGO_INFO[diff].name}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Row 2: Level (Low / Medium / High) */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                          <Gauge className="w-3 h-3" /> Level Kecerdasan
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['LOW', 'MEDIUM', 'HIGH'] as BotLevel[]).map((lv) => (
                            <button
                              key={lv}
                              type="button"
                              onClick={() => updateSeatConfig(idx, { botLevel: lv })}
                              className={`py-1 px-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                level === lv
                                  ? LEVEL_INFO[lv].activeCls
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600'
                              }`}
                            >
                              {LEVEL_INFO[lv].label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-snug">
                        <strong className="text-slate-200">
                          {algoInfo.name} · {levelInfo.label}:
                        </strong>{' '}
                        {algoInfo.desc} — {levelInfo.shortDesc}.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-300/80">
                      Anda mengendalikan kursi ini secara langsung di meja permainan.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Primary Action Buttons */}
          <div className="mt-6 pt-5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setScreen('SIMULATION')}
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-violet-400/40 text-violet-200 font-bold text-sm flex items-center gap-2 cursor-pointer transition"
              >
                <BarChart3 className="w-4 h-4 text-violet-400" />
                Simulasi Benchmark AI vs AI
              </button>

              <button
                type="button"
                onClick={startWatchAIVsAI}
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-emerald-400/35 text-emerald-200 font-bold text-sm flex items-center gap-2 cursor-pointer transition"
              >
                <Eye className="w-4 h-4 text-emerald-400" />
                Tonton Meja AI vs AI
              </button>
            </div>

            <button
              type="button"
              onClick={startMatch}
              className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-base flex items-center gap-2 shadow-xl shadow-amber-500/25 cursor-pointer transition"
            >
              <Play className="w-5 h-5 fill-current" />
              Mulai Permainan
            </button>
          </div>
        </div>

        {/* Footer Architecture Note */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center text-[11px] text-slate-400">
          <div className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-3">
            <strong className="text-emerald-300 block mb-0.5">
              src/engine/ — Pure Rule Engine
            </strong>
            52 kartu, Efek Surut BOM Putaran 1, validasi AS/SERI/TRIS, denda CEKI, &amp; Salip Poin.
          </div>
          <div className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-3">
            <strong className="text-sky-300 block mb-0.5">
              src/ai/ — FSM · BT · HTN (Low/Med/High)
            </strong>
            Ketiga algoritma dapat diatur secara independen pada level Low, Medium, atau High.
          </div>
          <div className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-3">
            <strong className="text-amber-300 block mb-0.5">
              Fair Research Benchmark
            </strong>
            Uji 10–80 match berurutan, ukur Win Rate, Avg Score, 250/300, Salip Poin, &amp; Latensi (ms).
          </div>
        </div>
      </div>
    </div>
  );
};
