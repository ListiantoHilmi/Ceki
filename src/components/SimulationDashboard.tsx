import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  Clock,
  Download,
  Eye,
  Play,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { BotDifficulty, BotLevel } from '../engine';
import {
  getBotLevelLabel,
  runAISimulation,
  SeatBenchmarkStats,
  SimulationResult,
  SimulationSeatConfig,
} from '../ai';

interface SimulationDashboardProps {
  onBack: () => void;
  onWatchLiveTable: () => void;
}

const ALGO_META: Record<
  BotDifficulty,
  { label: string; short: string; barColor: string; badgeCls: string }
> = {
  EASY_FSM: {
    label: 'FSM',
    short: 'FSM',
    barColor: 'from-emerald-500 to-teal-400',
    badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  },
  MEDIUM_BT: {
    label: 'BT',
    short: 'BT',
    barColor: 'from-sky-500 to-cyan-400',
    badgeCls: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  },
  HARD_HTN: {
    label: 'HTN',
    short: 'HTN',
    barColor: 'from-violet-500 to-fuchsia-400',
    badgeCls: 'bg-violet-500/20 text-violet-300 border-violet-400/40',
  },
};

export const SimulationDashboard: React.FC<SimulationDashboardProps> = ({
  onBack,
  onWatchLiveTable,
}) => {
  const [seatCount, setSeatCount] = useState<3 | 4>(3);
  const [seats, setSeats] = useState<SimulationSeatConfig[]>([
    { id: 'sim_0', name: 'Agen 1 (FSM · High)', difficulty: 'EASY_FSM', level: 'HIGH' },
    { id: 'sim_1', name: 'Agen 2 (BT · High)', difficulty: 'MEDIUM_BT', level: 'HIGH' },
    { id: 'sim_2', name: 'Agen 3 (HTN · High)', difficulty: 'HARD_HTN', level: 'HIGH' },
    { id: 'sim_3', name: 'Agen 4 (BT · Medium)', difficulty: 'MEDIUM_BT', level: 'MEDIUM' },
  ]);
  const [matchCount, setMatchCount] = useState<number>(20);
  const [seedInput, setSeedInput] = useState<string>('2026');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const activeSeats = seats.slice(0, seatCount);

  const updateSeat = (
    idx: number,
    patch: { difficulty?: BotDifficulty; level?: BotLevel }
  ) => {
    setSeats((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextDiff = patch.difficulty ?? s.difficulty;
        const nextLevel = patch.level ?? s.level ?? 'MEDIUM';
        return {
          ...s,
          difficulty: nextDiff,
          level: nextLevel,
          name: `Agen ${i + 1} (${ALGO_META[nextDiff].short} · ${getBotLevelLabel(nextLevel)})`,
        };
      })
    );
  };

  const handleRunBenchmark = () => {
    setIsRunning(true);
    setProgress(0);
    setResult(null);

    const parsedSeed =
      seedInput.trim() === '' ? undefined : Number(seedInput.trim()) || 2026;
    const chunkSize = Math.max(1, Math.min(4, Math.ceil(matchCount / 8)));

    let completed = 0;
    let totalRounds = 0;
    let totalElapsed = 0;

    const aggMap = new Map<string, SeatBenchmarkStats>();
    for (const s of activeSeats) {
      aggMap.set(s.id, {
        playerId: s.id,
        name: s.name,
        difficulty: s.difficulty,
        level: s.level ?? 'MEDIUM',
        matchesWon: 0,
        winRate: 0,
        roundsPlayed: 0,
        roundsClosed: 0,
        totalRoundScore: 0,
        avgRoundScore: 0,
        specialWins250: 0,
        specialWins300: 0,
        overtakesTriggered: 0,
        timesOvertaken: 0,
        cekiFeedsCaused: 0,
        bomPenaltiesCount: 0,
        totalDecisions: 0,
        totalDecisionTimeMs: 0,
        avgDecisionTimeMs: 0,
      });
    }

    const runChunk = () => {
      const batch = Math.min(chunkSize, matchCount - completed);
      const chunkRes = runAISimulation({
        seats: activeSeats,
        matchCount: batch,
        baseSeed:
          parsedSeed !== undefined ? parsedSeed + completed * 1009 : undefined,
      });

      completed += chunkRes.matchesCompleted;
      totalRounds += chunkRes.totalRoundsPlayed;
      totalElapsed += chunkRes.totalElapsedMs;

      for (const st of chunkRes.seatStats) {
        const acc = aggMap.get(st.playerId)!;
        acc.matchesWon += st.matchesWon;
        acc.roundsPlayed += st.roundsPlayed;
        acc.roundsClosed += st.roundsClosed;
        acc.totalRoundScore += st.totalRoundScore;
        acc.specialWins250 += st.specialWins250;
        acc.specialWins300 += st.specialWins300;
        acc.overtakesTriggered += st.overtakesTriggered;
        acc.timesOvertaken += st.timesOvertaken;
        acc.cekiFeedsCaused += st.cekiFeedsCaused;
        acc.bomPenaltiesCount += st.bomPenaltiesCount;
        acc.totalDecisions += st.totalDecisions;
        acc.totalDecisionTimeMs += st.totalDecisionTimeMs;
      }

      const snapshotSeats = Array.from(aggMap.values()).map((acc) => ({
        ...acc,
        winRate: completed > 0 ? (acc.matchesWon / completed) * 100 : 0,
        avgRoundScore:
          acc.roundsPlayed > 0 ? acc.totalRoundScore / acc.roundsPlayed : 0,
        avgDecisionTimeMs:
          acc.totalDecisions > 0
            ? acc.totalDecisionTimeMs / acc.totalDecisions
            : 0,
      }));

      setProgress(Math.round((completed / matchCount) * 100));
      setResult({
        matchesCompleted: completed,
        totalRoundsPlayed: totalRounds,
        totalElapsedMs: totalElapsed,
        seatStats: snapshotSeats,
      });

      if (completed < matchCount) {
        window.setTimeout(runChunk, 12);
      } else {
        setIsRunning(false);
      }
    };

    window.setTimeout(runChunk, 20);
  };

  const handleExportCSV = () => {
    if (!result) return;
    const headers = [
      'Name',
      'Algorithm',
      'Level',
      'MatchesWon',
      'WinRatePct',
      'RoundsPlayed',
      'RoundsClosed',
      'AvgRoundScore',
      'Special250',
      'Special300',
      'OvertakesTriggered',
      'TimesOvertaken',
      'CekiFeedsCaused',
      'BomPenalties',
      'AvgDecisionTimeMs',
    ];
    const rows = result.seatStats.map((s) => [
      s.name,
      ALGO_META[s.difficulty].short,
      s.level,
      s.matchesWon,
      s.winRate.toFixed(2),
      s.roundsPlayed,
      s.roundsClosed,
      s.avgRoundScore.toFixed(2),
      s.specialWins250,
      s.specialWins300,
      s.overtakesTriggered,
      s.timesOvertaken,
      s.cekiFeedsCaused,
      s.bomPenaltiesCount,
      s.avgDecisionTimeMs.toFixed(4),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ceki-ai-benchmark-${result.matchesCompleted}matches.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-white flex items-center gap-2">
                <BarChart3 className="w-6 h-6 text-amber-400" />
                Mode Simulasi &amp; Fair Benchmark AI
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                Uji perbandingan performa FSM vs Behavior Tree vs HTN Planner pada mesin aturan CEKI 52-kartu (target 1.000 poin).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onWatchLiveTable}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-emerald-400/40 text-emerald-300 font-bold text-sm flex items-center gap-2 cursor-pointer transition"
          >
            <Eye className="w-4 h-4" />
            Tonton Live Meja AI vs AI
          </button>
        </div>

        {/* Config Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 mb-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Seats Setup */}
            <div className="lg:col-span-2">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Konfigurasi Kursi Bot AI
                </span>
                <div className="flex gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  {([3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setSeatCount(cnt)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition ${
                        seatCount === cnt
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {cnt} Pemain
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeSeats.map((seat, idx) => (
                  <div
                    key={seat.id}
                    className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-emerald-400" />
                      <span className="text-sm font-bold text-white">
                        Kursi {idx + 1}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={seat.difficulty}
                        onChange={(e) =>
                          updateSeat(idx, {
                            difficulty: e.target.value as BotDifficulty,
                          })
                        }
                        className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-100 focus:outline-none focus:border-amber-400"
                      >
                        <option value="EASY_FSM">FSM</option>
                        <option value="MEDIUM_BT">BT</option>
                        <option value="HARD_HTN">HTN</option>
                      </select>
                      <select
                        value={seat.level ?? 'MEDIUM'}
                        onChange={(e) =>
                          updateSeat(idx, {
                            level: e.target.value as BotLevel,
                          })
                        }
                        className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-200 focus:outline-none focus:border-amber-400"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Batch Settings & Launch */}
            <div className="flex flex-col justify-between gap-4 bg-slate-950/70 border border-slate-800 rounded-2xl p-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Jumlah Match (Target 1.000 Poin / Match)
                  </label>
                  <div className="flex gap-1.5">
                    {[10, 20, 40, 80].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMatchCount(n)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-mono-num font-bold cursor-pointer transition ${
                          matchCount === n
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Seed RNG (Opsional, untuk Reproducibility)
                  </label>
                  <input
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    placeholder="Kosongkan untuk acak"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono-num text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={isRunning}
                onClick={handleRunBenchmark}
                className={`w-full py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition ${
                  isRunning
                    ? 'bg-slate-700 text-slate-400 cursor-wait'
                    : 'bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 cursor-pointer'
                }`}
              >
                <Play className="w-4 h-4 fill-current" />
                {isRunning
                  ? `Menjalankan Simulasi (${progress}%)...`
                  : `Mulai Benchmark (${matchCount} Match)`}
              </button>
            </div>
          </div>

          {isRunning && (
            <div className="mt-4 w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-amber-400 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </div>

        {/* Benchmark Results */}
        {result && (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase font-bold">
                  Total Match
                </div>
                <div className="text-2xl font-mono-num font-extrabold text-white mt-1">
                  {result.matchesCompleted}
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase font-bold">
                  Total Ronde
                </div>
                <div className="text-2xl font-mono-num font-extrabold text-emerald-300 mt-1">
                  {result.totalRoundsPlayed}
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase font-bold">
                  Total Waktu Simulasi
                </div>
                <div className="text-2xl font-mono-num font-extrabold text-amber-300 mt-1">
                  {(result.totalElapsedMs / 1000).toFixed(2)}s
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-400 uppercase font-bold">
                    Ekspor Data
                  </div>
                  <div className="text-xs text-slate-300 mt-1">Format CSV</div>
                </div>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="p-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 cursor-pointer"
                  title="Unduh CSV"
                >
                  <Download className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Win Rate Visual Bar Chart */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-300 mb-4 flex items-center gap-2">
                <Trophy className="w-4 h-4" />
                Perbandingan Win Rate &amp; Rata-Rata Skor Ronde
              </h2>
              <div className="space-y-4">
                {[...result.seatStats]
                  .sort((a, b) => b.winRate - a.winRate)
                  .map((st) => {
                    const meta = ALGO_META[st.difficulty];
                    return (
                      <div key={st.playerId} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">
                              {st.name}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeCls}`}
                            >
                              {meta.label} · {getBotLevelLabel(st.level)}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 font-mono-num">
                            <span className="text-emerald-300 font-bold">
                              Win Rate: {st.winRate.toFixed(1)}% ({st.matchesWon}
                              /{result.matchesCompleted})
                            </span>
                            <span className="text-amber-300">
                              Avg/Ronde: {st.avgRoundScore >= 0 ? '+' : ''}
                              {st.avgRoundScore.toFixed(1)}
                            </span>
                            <span className="text-slate-400 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {st.avgDecisionTimeMs.toFixed(2)} ms
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-3.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                          <div
                            className={`h-full bg-gradient-to-r ${meta.barColor} transition-all duration-500`}
                            style={{ width: `${Math.max(2, st.winRate)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Detailed Research Table */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 overflow-x-auto">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-300 mb-3">
                Tabel Metrik Penelitian Lengkap
              </h2>
              <table className="w-full text-left text-xs border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                    <th className="py-2.5 pr-3">Agen</th>
                    <th className="py-2.5 px-2">Win Rate</th>
                    <th className="py-2.5 px-2">Avg Skor/Ronde</th>
                    <th className="py-2.5 px-2">Tutup Ronde</th>
                    <th className="py-2.5 px-2">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-300" />
                        250 / 300
                      </span>
                    </th>
                    <th className="py-2.5 px-2">
                      <span className="inline-flex items-center gap-1">
                        <Zap className="w-3 h-3 text-fuchsia-300" />
                        Salip / Disalip
                      </span>
                    </th>
                    <th className="py-2.5 px-2">Denda BOM</th>
                    <th className="py-2.5 px-2">Suap CEKI</th>
                    <th className="py-2.5 pl-2 text-right">Avg Waktu/Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono-num">
                  {result.seatStats.map((st) => (
                    <tr key={st.playerId} className="hover:bg-slate-800/35">
                      <td className="py-3 pr-3 font-sans font-bold text-white">
                        {st.name}
                      </td>
                      <td className="py-3 px-2 font-bold text-emerald-300">
                        {st.winRate.toFixed(1)}%
                      </td>
                      <td
                        className={`py-3 px-2 font-bold ${
                          st.avgRoundScore >= 0
                            ? 'text-amber-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {st.avgRoundScore >= 0 ? '+' : ''}
                        {st.avgRoundScore.toFixed(1)}
                      </td>
                      <td className="py-3 px-2 text-slate-200">
                        {st.roundsClosed} / {st.roundsPlayed}
                      </td>
                      <td className="py-3 px-2 text-amber-200">
                        {st.specialWins250} / {st.specialWins300}
                      </td>
                      <td className="py-3 px-2 text-fuchsia-300">
                        {st.overtakesTriggered} / {st.timesOvertaken}
                      </td>
                      <td className="py-3 px-2 text-orange-300">
                        {st.bomPenaltiesCount}
                      </td>
                      <td className="py-3 px-2 text-rose-300">
                        {st.cekiFeedsCaused}
                      </td>
                      <td className="py-3 pl-2 text-right text-sky-300">
                        {st.avgDecisionTimeMs.toFixed(3)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
