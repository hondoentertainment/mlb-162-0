import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { useRef } from 'react';
import { AppHeader } from './components/AppHeader';
import { Career } from './components/Career';
import { Encyclopedia } from './components/Encyclopedia';
import { DecadeSelect } from './components/DecadeSelect';
import { Draft } from './components/Draft';
import { FranchiseSelect } from './components/FranchiseSelect';
import { Home } from './components/Home';
import { HowToPlay } from './components/HowToPlay';
import { Leaderboard } from './components/Leaderboard';
import { ResultCard } from './components/ResultCard';
import { SeasonReveal } from './components/SeasonReveal';
import { useScreenAnnouncement } from './hooks/useScreenAnnouncement';
import { GameProvider, useGame } from './state/gameStore';

function ScreenRouter() {
  const { state } = useGame();

  switch (state.screen) {
    case 'franchise-select':
      return <FranchiseSelect />;
    case 'decade-select':
      return <DecadeSelect />;
    case 'draft':
      return <Draft />;
    case 'reveal':
      return <SeasonReveal />;
    case 'result':
      return <ResultCard />;
    case 'how':
      return <HowToPlay />;
    case 'leaderboard':
      return <Leaderboard />;
    case 'career':
      return <Career />;
    case 'encyclopedia':
      return <Encyclopedia />;
    default:
      return <Home />;
  }
}

function AppShell() {
  const { state, modeLabel } = useGame();
  const mainRef = useRef<HTMLElement | null>(null);
  const titleOverride =
    state.screen === 'draft' && modeLabel ? `${modeLabel} Draft — 162-0` : undefined;
  const labelOverride =
    state.screen === 'draft' && modeLabel ? `${modeLabel} draft` : undefined;
  const announcement = useScreenAnnouncement(state.screen, mainRef, {
    titleOverride,
    labelOverride,
  });

  return (
    <div className="app-shell">
      <div className="ballpark-bg" aria-hidden="true" />
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="screen-announcer"
      >
        {announcement}
      </div>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <AppHeader />
      <main className="app-content" id="main" tabIndex={-1} ref={mainRef}>
        <ScreenRouter />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <GameProvider>
      <AppShell />
      <Analytics />
      <SpeedInsights />
    </GameProvider>
  );
}
