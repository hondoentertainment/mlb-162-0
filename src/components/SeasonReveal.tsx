import { useEffect, useRef, useState } from 'react';
import { SEASON_GAMES } from '../config/constants';
import { simulateSeason } from '../game/simulate';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useGame } from '../state/gameStore';
import { StatusBanner } from './StatusBanner';

export function SeasonReveal() {
  const { state, finishReveal } = useGame();
  const reducedMotion = useReducedMotion();
  const preview = simulateSeason(state.roster);
  const [wins, setWins] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const finished = useRef(false);

  useEffect(() => {
    const target = preview.wins;
    const losses = SEASON_GAMES - target;

    if (reducedMotion) {
      setWins(target);
      setAnnouncement(`Simulation complete: ${target} wins and ${losses} losses.`);
      const id = window.setTimeout(finishReveal, window.__E2E__ ? 40 : 600);
      return () => window.clearTimeout(id);
    }

    setAnnouncement(`Simulating ${SEASON_GAMES} games.`);

    const duration = window.__E2E__ ? 80 : 1600;
    const start = performance.now();
    let frame = 0;
    let timeout = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setWins(Math.round(eased * target));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      } else if (!finished.current) {
        finished.current = true;
        setAnnouncement(`Simulation complete: ${target} wins and ${losses} losses.`);
        timeout = window.setTimeout(finishReveal, window.__E2E__ ? 40 : 450);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [finishReveal, preview.wins, reducedMotion]);

  return (
    <section className="reveal-stage panel" data-testid="reveal">
      <h1 className="section-label">Simulating {SEASON_GAMES} games</h1>
      <div className="win-counter">
        {wins}
        <span style={{ opacity: 0.45 }}>-{SEASON_GAMES - wins}</span>
      </div>
      <p className="lede" style={{ margin: '0 auto', textAlign: 'center' }}>
        Counting wins across the diamond…
      </p>
      <StatusBanner tone="status" srOnly message={announcement} />
    </section>
  );
}
