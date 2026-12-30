import { type RefObject, useEffect, useRef, useState } from 'react';
import type { Screen } from '../state/gameReducer';

export interface ScreenMeta {
  title: string;
  label: string;
}

export const SCREEN_META: Record<Screen, ScreenMeta> = {
  home: {
    title: '162-0 — Chase a Perfect MLB Season',
    label: 'Home',
  },
  'franchise-select': {
    title: 'Pick Your Franchise — 162-0',
    label: 'Pick your franchise',
  },
  'decade-select': {
    title: 'Lock an Era — 162-0',
    label: 'Lock an era',
  },
  draft: {
    title: 'Draft — 162-0',
    label: 'Draft',
  },
  reveal: {
    title: 'Simulating Season — 162-0',
    label: 'Simulating 162 games',
  },
  result: {
    title: 'Final Record — 162-0',
    label: 'Final record',
  },
  how: {
    title: 'How to Play — 162-0',
    label: 'How to play 162-0',
  },
  leaderboard: {
    title: 'Leaderboards — 162-0',
    label: 'Leaderboards',
  },
  career: {
    title: 'Career — 162-0',
    label: 'Career',
  },
  encyclopedia: {
    title: 'Encyclopedia — 162-0',
    label: 'Encyclopedia',
  },
};

/**
 * Synchronizes document.title, scroll position, focus handoff to `<main>`,
 * and polite screen-change announcements across SPA screen transitions.
 * Does not move focus on initial page load so landing/deep-link users keep
 * natural tab order.
 */
export function useScreenAnnouncement(
  screen: Screen,
  mainRef: RefObject<HTMLElement | null>,
  options?: { titleOverride?: string; labelOverride?: string },
): string {
  const meta = SCREEN_META[screen];
  const title = options?.titleOverride ?? meta.title;
  const label = options?.labelOverride ?? meta.label;
  const hasMountedRef = useRef(false);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    document.title = title;

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    window.scrollTo(0, 0);
    setAnnouncement(label);

    const frame = window.requestAnimationFrame(() => {
      mainRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [screen, title, label, mainRef]);

  return announcement;
}
