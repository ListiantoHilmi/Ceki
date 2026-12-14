import React from 'react';
import { GameTable } from './components/GameTable';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { LocalRoomScreen } from './components/LocalRoomScreen';
import { RulesModal } from './components/RulesModal';
import { SimulationDashboard } from './components/SimulationDashboard';
import { useGameStore } from './store/useGameStore';

export const App: React.FC = () => {
  const {
    screen,
    showRulesModal,
    setScreen,
    setShowRulesModal,
    startWatchAIVsAI,
  } = useGameStore();

  return (
    <>
      {screen === 'HOME' && <HomeScreen />}
      {screen === 'LOBBY' && <LobbyScreen />}
      {screen === 'LOCAL_ROOM' && <LocalRoomScreen />}
      {screen === 'TABLE' && <GameTable />}
      {screen === 'SIMULATION' && (
        <SimulationDashboard
          onBack={() => setScreen('LOBBY')}
          onWatchLiveTable={startWatchAIVsAI}
        />
      )}
      {showRulesModal && (
        <RulesModal onClose={() => setShowRulesModal(false)} />
      )}
    </>
  );
};

export default App;
