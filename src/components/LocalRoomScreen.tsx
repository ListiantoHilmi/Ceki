import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  PlusCircle,
  RefreshCw,
  User,
  Users,
  Wifi,
} from 'lucide-react';
import { BotDifficulty, BotLevel } from '../engine';
import { PublicRoomSummary } from '../server/localRoomManager';
import { useGameStore } from '../store/useGameStore';
import { listLocalRooms } from '../utils/localRoomApi';

const SEAT_LABELS_4 = ['Kursi 1 (Host)', 'Kursi 2 (Kanan)', 'Kursi 3 (Atas)', 'Kursi 4 (Kiri)'];
const SEAT_LABELS_3 = ['Kursi 1 (Host)', 'Kursi 2 (Kanan)', 'Kursi 3 (Kiri)'];

export const LocalRoomScreen: React.FC = () => {
  const {
    localRoom,
    localClientId,
    localRoomError,
    setScreen,
    clearLocalRoomError,
    createAndEnterLocalRoom,
    joinExistingLocalRoom,
    updateLocalRoomSettings,
    startLocalRoomMatch,
    exitLocalRoom,
  } = useGameStore();

  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('ceki_player_name') || 'Pemain 1';
    } catch {
      return 'Pemain 1';
    }
  });
  const [createPlayerCount, setCreatePlayerCount] = useState<3 | 4>(4);
  const [customRoomId, setCustomRoomId] = useState('');
  const [joinRoomId, setJoinRoomId] = useState('');
  const [openRooms, setOpenRooms] = useState<PublicRoomSummary[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [copiedType, setCopiedType] = useState<'id' | 'url' | null>(null);

  const savePlayerName = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem('ceki_player_name', val);
    } catch {
      // ignore storage errors
    }
  };

  const fetchRooms = async () => {
    setIsLoadingRooms(true);
    try {
      const rooms = await listLocalRooms();
      setOpenRooms(rooms);
    } catch {
      // ignore offline
    } finally {
      setIsLoadingRooms(false);
    }
  };

  useEffect(() => {
    if (!localRoom) {
      fetchRooms();
    }
  }, [localRoom]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    clearLocalRoomError();
    setIsBusy(true);
    try {
      await createAndEnterLocalRoom({
        hostName: playerName.trim() || 'Host',
        playerCount: createPlayerCount,
        customRoomId: customRoomId.trim() || undefined,
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleJoin = async (targetRoomId?: string) => {
    const idToJoin = (targetRoomId ?? joinRoomId).trim();
    if (!idToJoin) return;
    clearLocalRoomError();
    setIsBusy(true);
    try {
      await joinExistingLocalRoom({
        roomId: idToJoin,
        playerName: playerName.trim() || 'Pemain',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopy = async (text: string, type: 'id' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // ignore clipboard fallback
    }
  };

  // ==========================================
  // VIEW 2: INSIDE LOCAL ROOM WAITING LOBBY
  // ==========================================
  if (localRoom && localClientId) {
    const isHost = localRoom.hostId === localClientId;
    const seatLabels =
      localRoom.playerCount === 4 ? SEAT_LABELS_4 : SEAT_LABELS_3;
    const humanCount = localRoom.seats.filter((s) => !s.isBot).length;
    const shareUrl = window.location.origin;

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 flex flex-col items-center justify-center">
        <div className="max-w-4xl w-full bg-slate-900/90 border border-amber-400/35 rounded-3xl p-5 sm:p-7 shadow-2xl">
          {/* Room Header & ID Share Box */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 mb-1">
                <Wifi className="w-3.5 h-3.5" />
                Local Room Aktif • Ruang Tunggu Mabar
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-white">
                Siap Bermain Bersama
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-slate-950 border-2 border-amber-400/60 rounded-2xl px-4 py-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Room ID
                </div>
                <div className="text-xl sm:text-2xl font-mono-num font-extrabold text-amber-300 tracking-wider">
                  {localRoom.roomId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(localRoom.roomId, 'id')}
                className="ml-2 px-3 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                {copiedType === 'id' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin ID
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, 'url')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                title="Salin alamat web untuk teman di Wi-Fi yang sama"
              >
                {copiedType === 'url' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    Link Disalin
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    Salin Link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="mt-4 p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/25 text-xs text-emerald-200/90 flex flex-wrap items-center justify-between gap-2">
            <span>
              Bagikan Room ID <strong className="font-mono-num text-amber-300">{localRoom.roomId}</strong> ke teman Anda (buka di tab browser lain atau perangkat lain di Wi-Fi yang sama melalui <span className="font-mono-num underline">{shareUrl}</span>).
            </span>
            <span className="font-mono-num font-bold text-emerald-300">
              {humanCount} / {localRoom.playerCount} Pemain Bergabung
            </span>
          </div>

          {localRoomError && (
            <div className="mt-4 p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              {localRoomError}
            </div>
          )}

          {/* Host Controls: 3 vs 4 Players */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Daftar Kursi Meja (Kursi kosong otomatis diisi Bot AI)
            </span>
            {isHost && (
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                {([3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => updateLocalRoomSettings({ playerCount: cnt })}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                      localRoom.playerCount === cnt
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cnt} Pemain
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Seats Grid */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {localRoom.seats.map((seat, idx) => {
              const isMe = seat.id === localClientId;
              return (
                <div
                  key={seat.seatIndex}
                  className={`rounded-2xl p-4 border transition ${
                    isMe
                      ? 'bg-emerald-950/35 border-emerald-400/60'
                      : !seat.isBot
                        ? 'bg-slate-950/80 border-amber-400/40'
                        : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center border shrink-0 ${
                          seat.isBot
                            ? 'bg-slate-800 border-slate-700 text-slate-400'
                            : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        }`}
                      >
                        {seat.isBot ? (
                          <Bot className="w-4 h-4" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {seatLabels[idx]}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-extrabold text-white truncate">
                            {seat.name}
                          </span>
                          {isMe && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                              Anda
                            </span>
                          )}
                          {seat.isHost && (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                      </div>
                    </div>

                    {!seat.isBot ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Online
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                        Slot Bot AI
                      </span>
                    )}
                  </div>

                  {/* Host can configure Bot algorithm & level (Low/Medium/High) for empty seats */}
                  {seat.isBot && (
                    <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        Bot AI:
                      </span>
                      {isHost ? (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={seat.botDifficulty}
                            onChange={(e) =>
                              updateLocalRoomSettings({
                                seatBotDifficulty: {
                                  seatIndex: seat.seatIndex,
                                  difficulty: e.target.value as BotDifficulty,
                                },
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-amber-400"
                          >
                            <option value="EASY_FSM">FSM</option>
                            <option value="MEDIUM_BT">BT</option>
                            <option value="HARD_HTN">HTN</option>
                          </select>
                          <select
                            value={seat.botLevel ?? 'MEDIUM'}
                            onChange={(e) =>
                              updateLocalRoomSettings({
                                seatBotLevel: {
                                  seatIndex: seat.seatIndex,
                                  level: e.target.value as BotLevel,
                                },
                              })
                            }
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-amber-200 focus:outline-none focus:border-amber-400"
                          >
                            <option value="LOW">Low</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="HIGH">High</option>
                          </select>
                        </div>
                      ) : (
                        <span className="text-[11px] font-bold text-slate-300">
                          {seat.botDifficulty === 'EASY_FSM'
                            ? 'FSM'
                            : seat.botDifficulty === 'MEDIUM_BT'
                              ? 'BT'
                              : 'HTN'}{' '}
                          ({seat.botLevel === 'LOW' ? 'Low' : seat.botLevel === 'HIGH' ? 'High' : 'Medium'})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="mt-6 pt-5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => exitLocalRoom()}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm flex items-center gap-2 cursor-pointer transition"
            >
              <LogOut className="w-4 h-4" />
              Keluar Room
            </button>

            {isHost ? (
              <button
                type="button"
                onClick={startLocalRoomMatch}
                className="px-7 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-base flex items-center gap-2 shadow-xl shadow-amber-500/25 cursor-pointer transition"
              >
                <Play className="w-5 h-5 fill-current" />
                Mulai Mabar!
              </button>
            ) : (
              <div className="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-bold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                Menunggu Host memulai permainan...
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW 1: CREATE OR JOIN LOCAL ROOM
  // ==========================================
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 flex flex-col items-center justify-center">
      <div className="max-w-4xl w-full">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen('HOME')}
              className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-white flex items-center gap-2">
                <Users className="w-6 h-6 text-amber-400" />
                Local Room (Mabar)
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                Buat Local Room untuk mendapatkan Room ID, atau masukkan ID teman untuk langsung bergabung!
              </p>
            </div>
          </div>
        </div>

        {/* Player Name Input */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-300">Nama Pemain Anda</div>
              <div className="text-[11px] text-slate-500">
                Akan ditampilkan di meja mabar kepada pemain lain
              </div>
            </div>
          </div>
          <input
            type="text"
            value={playerName}
            onChange={(e) => savePlayerName(e.target.value)}
            maxLength={18}
            placeholder="Masukkan nama Anda..."
            className="bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-4 py-2 text-sm font-bold text-white focus:outline-none w-full sm:w-64"
          />
        </div>

        {localRoomError && (
          <div className="mb-5 p-3.5 rounded-2xl bg-rose-950/75 border border-rose-500/50 text-xs sm:text-sm text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            {localRoomError}
          </div>
        )}

        {/* Two Main Cards: Create vs Join */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* CREATE ROOM */}
          <form
            onSubmit={handleCreate}
            className="bg-slate-900/90 border border-amber-400/35 rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xl"
          >
            <div>
              <div className="flex items-center gap-2 text-amber-300 font-extrabold text-sm uppercase tracking-wider mb-1">
                <PlusCircle className="w-4 h-4" />
                Buat Local Room
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Anda akan menjadi Host dan mendapatkan Room ID unik untuk dibagikan ke teman.
              </p>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Jumlah Kursi Meja
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([3, 4] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setCreatePlayerCount(cnt)}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                          createPlayerCount === cnt
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {cnt} Pemain
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Custom Room ID <span className="text-slate-500 font-normal">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={customRoomId}
                    onChange={(e) => setCustomRoomId(e.target.value.toUpperCase())}
                    maxLength={14}
                    placeholder="Kosongkan untuk ID otomatis (misal CEKI-4829)"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-xs font-mono-num text-white uppercase focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition disabled:opacity-60"
            >
              <PlusCircle className="w-4 h-4" />
              {isBusy ? 'Membuat Room...' : 'Buat Local Room'}
            </button>
          </form>

          {/* JOIN ROOM BY ID */}
          <div className="bg-slate-900/90 border border-emerald-400/35 rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xl">
            <div>
              <div className="flex items-center gap-2 text-emerald-300 font-extrabold text-sm uppercase tracking-wider mb-1">
                <Wifi className="w-4 h-4" />
                Gabung Room dengan ID
              </div>
              <p className="text-xs text-slate-400 mb-4">
                Masukkan Room ID yang diberikan oleh Host (contoh: <code className="text-amber-300">CEKI-4829</code> atau cukup <code className="text-amber-300">4829</code>).
              </p>

              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Masukkan Room ID
              </label>
              <input
                type="text"
                value={joinRoomId}
                onChange={(e) => setJoinRoomId(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleJoin();
                }}
                placeholder="Contoh: CEKI-4829"
                className="w-full bg-slate-950 border-2 border-slate-700 focus:border-emerald-400 rounded-2xl px-4 py-3 text-lg font-mono-num font-extrabold text-amber-300 tracking-wider uppercase focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isBusy || !joinRoomId.trim()}
              onClick={() => handleJoin()}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              Gabung Room
            </button>
          </div>
        </div>

        {/* Open Rooms List on Local Network */}
        <div className="mt-5 bg-slate-900/75 border border-slate-800 rounded-3xl p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Room Lokal yang Sedang Terbuka
            </h2>
            <button
              type="button"
              onClick={fetchRooms}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRooms ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>

          {openRooms.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              Belum ada Local Room yang terbuka saat ini. Klik <strong>Buat Local Room</strong> untuk memulai!
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {openRooms.map((rm) => (
                <div
                  key={rm.roomId}
                  className="bg-slate-950/80 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-extrabold text-sm text-amber-300">
                        {rm.roomId}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          rm.status === 'WAITING'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {rm.status === 'WAITING' ? 'Menunggu' : 'Bermain'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Host: <strong className="text-slate-200">{rm.hostName}</strong> • {rm.humanCount}/{rm.playerCount} pemain
                    </div>
                  </div>
                  {rm.status === 'WAITING' && rm.humanCount < rm.playerCount && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleJoin(rm.roomId)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer transition"
                    >
                      Gabung
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
