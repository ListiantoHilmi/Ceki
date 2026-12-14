import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  BookOpen,
  FastForward,
  Home,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  BOT_SPEED_DELAY_MS,
  BotSpeedMode,
  useGameStore,
} from '../store/useGameStore';
import { DealingOverlay, DealTargetSeat } from './DealingOverlay';
import { EventLogPanel } from './EventLogPanel';
import { HumanHandArea } from './HumanHandArea';
import { KolamArea } from './KolamArea';
import { PlayerSeat } from './PlayerSeat';
import { RoundSummaryModal } from './RoundSummaryModal';
import { ScoreboardPanel } from './ScoreboardPanel';

export const GameTable: React.FC = () => {
  const {
    gameState,
    isLocalRoomMode,
    localRoom,
    localClientId,
    botSpeed,
    botBubbles,
    selectedCardIds,
    handSortMode,
    soundEnabled,
    isPaused,
    setBotSpeed,
    toggleSelectCard,
    clearSelectedCards,
    setHandSortMode,
    toggleSound,
    togglePause,
    setShowRulesModal,
    returnToLobby,
    startMatch,
    nextRound,
    humanDrawKocokan,
    humanTakeKolam,
    humanLayMeldFromHand,
    humanDiscard,
    humanCloseRound,
    executeBotStep,
  } = useGameStore();

  const [completedDealKey, setCompletedDealKey] = useState<string | null>(null);

  const roundStartKey = gameState
    ? `${isLocalRoomMode ? localRoom?.roomId : 'solo'}_${gameState.gameNumber}_${gameState.eventLog[0]?.id ?? 'init'}`
    : null;

  const isDealing = Boolean(
    gameState &&
      roundStartKey &&
      completedDealKey !== roundStartKey &&
      gameState.turnCountInRound === 0 &&
      gameState.kolam.length === 0 &&
      gameState.phase === 'TURN_DRAW'
  );

  const handleDealComplete = useCallback(() => {
    if (roundStartKey) {
      setCompletedDealKey(roundStartKey);
    }
  }, [roundStartKey]);

  // Bot Turn Controller (Solo mode only — pauses during shuffle/dealing animation)
  useEffect(() => {
    if (isLocalRoomMode || !gameState || isPaused || isDealing) return;
    if (gameState.phase !== 'TURN_DRAW' && gameState.phase !== 'TURN_DISCARD') {
      return;
    }

    const activePlayer = gameState.players[gameState.currentTurnIndex];
    if (!activePlayer?.isBot) return;

    const timer = window.setTimeout(() => {
      executeBotStep();
    }, BOT_SPEED_DELAY_MS[botSpeed]);

    return () => window.clearTimeout(timer);
  }, [
    isLocalRoomMode,
    gameState,
    botSpeed,
    isPaused,
    isDealing,
    executeBotStep,
  ]);

  const dealSeats = useMemo<DealTargetSeat[]>(() => {
    if (!gameState) return [];
    const pls = gameState.players;
    const total = pls.length;
    const fIdx =
      isLocalRoomMode && localClientId
        ? pls.findIndex((p) => p.id === localClientId)
        : 0;
    const myIdx = fIdx >= 0 ? fIdx : 0;
    const b = pls[myIdx];
    const r = pls[(myIdx + 1) % total];
    const t = total === 4 ? pls[(myIdx + 2) % total] : null;
    const l = pls[(myIdx - 1 + total) % total];

    const arr: DealTargetSeat[] = [
      { id: b.id, name: b.name, position: 'bottom', seatIndex: b.seatIndex },
      { id: r.id, name: r.name, position: 'right', seatIndex: r.seatIndex },
    ];
    if (t) {
      arr.push({ id: t.id, name: t.name, position: 'top', seatIndex: t.seatIndex });
    }
    arr.push({ id: l.id, name: l.name, position: 'left', seatIndex: l.seatIndex });
    return arr;
  }, [gameState, isLocalRoomMode, localClientId]);

  if (!gameState) return null;

  const players = gameState.players;
  const totalPlayers = players.length;

  // Rotate table perspective so the local player always sits at the bottom!
  const foundIdx =
    isLocalRoomMode && localClientId
      ? players.findIndex((p) => p.id === localClientId)
      : 0;
  const mySeatIndex = foundIdx >= 0 ? foundIdx : 0;

  const bottomPlayer = players[mySeatIndex];
  const rightPlayer = players[(mySeatIndex + 1) % totalPlayers]; // (my + 1) % N -> ke kanan!
  const topPlayer =
    totalPlayers === 4 ? players[(mySeatIndex + 2) % totalPlayers] : null;
  const leftPlayer = players[(mySeatIndex - 1 + totalPlayers) % totalPlayers]; // kiri!

  const activePlayer = players[gameState.currentTurnIndex];
  const isHumanDrawTurn =
    !isDealing &&
    !bottomPlayer.isBot &&
    gameState.currentTurnIndex === mySeatIndex &&
    gameState.phase === 'TURN_DRAW';
  const canControlSpeed =
    !isLocalRoomMode || (localRoom !== null && localRoom.hostId === localClientId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Header Toolbar */}
      <header className="sticky top-0 z-30 bg-slate-950/90 border-b border-slate-800/90 backdrop-blur-md px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={returnToLobby}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer transition"
            title="Kembali ke Lobi"
          >
            <Home className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-base text-white">
                CEKI <span className="text-amber-400">52</span>
              </span>
              <span className="text-[11px] font-mono-num font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                Game #{gameState.gameNumber}
              </span>
              {isLocalRoomMode && localRoom && (
                <span className="text-[11px] font-mono-num font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 flex items-center gap-1">
                  <Wifi className="w-3 h-3" />
                  Room: {localRoom.roomId}
                </span>
              )}
              <span className="text-[11px] font-mono-num text-slate-400 hidden sm:inline">
                Putaran {Math.floor(gameState.turnCountInRound / players.length) + 1} • Giliran {activePlayer?.name}
              </span>
            </div>
          </div>
        </div>

        {/* Speed, Pause, Sound, Rules */}
        <div className="flex items-center gap-2 flex-wrap">
          {canControlSpeed && (
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
              <FastForward className="w-3.5 h-3.5 text-slate-400 ml-1" />
              {(
                [
                  { id: 'NORMAL', label: 'Normal' },
                  { id: 'FAST', label: 'Cepat' },
                  { id: 'TURBO', label: 'Turbo' },
                ] as { id: BotSpeedMode; label: string }[]
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setBotSpeed(sp.id)}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    botSpeed === sp.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          )}

          {!isLocalRoomMode && (
            <button
              type="button"
              onClick={togglePause}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                isPaused
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {isPaused ? 'Lanjut' : 'Jeda'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleSound}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            title={soundEnabled ? 'Matikan Suara' : 'Nyalakan Suara'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowRulesModal(true)}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 cursor-pointer"
            title="Panduan Aturan"
          >
            <BookOpen className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Layout: Felt Table + Side Info Column */}
      <main className="flex-1 max-w-[1500px] w-full mx-auto p-3 sm:p-4 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
        {/* Circular Felt Game Table */}
        <section className="relative felt-table rounded-[32px] p-3 sm:p-5 flex flex-col justify-between gap-4 min-h-[680px]">
          <AnimatePresence>
            {isDealing && (
              <DealingOverlay
                key={roundStartKey}
                gameNumber={gameState.gameNumber}
                seats={dealSeats}
                startingSeatIndex={gameState.startingPlayerIndex}
                fastMode={botSpeed === 'TURBO'}
                onComplete={handleDealComplete}
              />
            )}
          </AnimatePresence>

          {/* Top Opponent (4-player mode) or Turn Direction Indicator (3-player mode) */}
          <div className="flex justify-center">
            {topPlayer ? (
              <PlayerSeat
                player={topPlayer}
                isActiveTurn={gameState.currentTurnIndex === topPlayer.seatIndex}
                bubble={botBubbles[topPlayer.id]}
                position="top"
              />
            ) : (
              <div className="px-4 py-1.5 rounded-full bg-slate-950/60 border border-emerald-400/25 text-xs font-semibold text-emerald-200/85 flex items-center gap-2">
                <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                Meja 3 Pemain • Giliran berputar ke kanan (Anda → {rightPlayer.name} → {leftPlayer.name})
              </div>
            )}
          </div>

          {/* Middle Row: Left Opponent — Center Kocokan/BOM/Kolam — Right Opponent */}
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr_240px] gap-4 items-center">
            <div className="flex justify-center lg:justify-start order-2 lg:order-1">
              <PlayerSeat
                player={leftPlayer}
                isActiveTurn={gameState.currentTurnIndex === leftPlayer.seatIndex}
                bubble={botBubbles[leftPlayer.id]}
                position="left"
              />
            </div>

            <div className="order-1 lg:order-2">
              <KolamArea
                state={gameState}
                isHumanDrawTurn={isHumanDrawTurn}
                humanIndex={mySeatIndex}
                onDrawKocokan={humanDrawKocokan}
                onTakeKolam={humanTakeKolam}
              />
            </div>

            <div className="flex justify-center lg:justify-end order-3">
              <PlayerSeat
                player={rightPlayer}
                isActiveTurn={gameState.currentTurnIndex === rightPlayer.seatIndex}
                bubble={botBubbles[rightPlayer.id]}
                position="right"
              />
            </div>
          </div>

          {/* Bottom: Human / Local Player Interactive Hand & Action Bar */}
          <div className={isDealing ? 'opacity-20 pointer-events-none transition-opacity' : 'opacity-100 transition-opacity duration-300'}>
            <HumanHandArea
              state={gameState}
              player={bottomPlayer}
              isMyTurn={!isDealing && gameState.currentTurnIndex === mySeatIndex}
              selectedCardIds={selectedCardIds}
              sortMode={handSortMode}
              bubble={botBubbles[bottomPlayer.id]}
              onToggleSelectCard={toggleSelectCard}
              onClearSelection={clearSelectedCards}
              onChangeSortMode={setHandSortMode}
              onDrawKocokan={humanDrawKocokan}
              onLayMeldFromHand={humanLayMeldFromHand}
              onDiscard={humanDiscard}
              onCloseRound={humanCloseRound}
            />
          </div>
        </section>

        {/* Right Side Column: Scoreboard + Event Log */}
        <aside className="flex flex-col gap-4">
          <ScoreboardPanel state={gameState} />
          <EventLogPanel events={gameState.eventLog} />
        </aside>
      </main>

      {/* End of Round / End of Match Modal */}
      {(gameState.phase === 'ROUND_END' || gameState.phase === 'MATCH_END') && (
        <RoundSummaryModal
          state={gameState}
          onNextRound={nextRound}
          onPlayAgain={startMatch}
          onReturnLobby={returnToLobby}
        />
      )}
    </div>
  );
};
