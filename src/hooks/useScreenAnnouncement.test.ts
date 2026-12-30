import { act, createElement, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../state/gameReducer';
import { SCREEN_META, useScreenAnnouncement } from './useScreenAnnouncement';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ALL_SCREENS: Screen[] = [
  'home',
  'franchise-select',
  'decade-select',
  'draft',
  'reveal',
  'result',
  'how',
  'leaderboard',
  'career',
  'encyclopedia',
];

function Harness({
  screen,
  titleOverride,
  labelOverride,
}: {
  screen: Screen;
  titleOverride?: string;
  labelOverride?: string;
}) {
  const mainRef = useRef<HTMLElement | null>(null);
  const announcement = useScreenAnnouncement(screen, mainRef, {
    titleOverride,
    labelOverride,
  });

  return createElement(
    'div',
    null,
    createElement('div', { 'data-testid': 'announcer' }, announcement),
    createElement('main', { id: 'main', tabIndex: -1, ref: mainRef }, screen),
  );
}

describe('useScreenAnnouncement', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  it('defines unique descriptive titles and labels for all 10 screens', () => {
    const titles = new Set<string>();
    for (const screen of ALL_SCREENS) {
      const meta = SCREEN_META[screen];
      expect(meta.title.length).toBeGreaterThan(5);
      expect(meta.label.length).toBeGreaterThan(2);
      titles.add(meta.title);
    }
    expect(titles.size).toBe(ALL_SCREENS.length);
  });

  it('sets document.title on initial mount without moving focus or announcing', () => {
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Harness, { screen: 'home' }));
    });

    const main = container.querySelector('#main');
    const announcer = container.querySelector('[data-testid="announcer"]');

    expect(document.title).toBe(SCREEN_META.home.title);
    expect(document.activeElement).not.toBe(main);
    expect(announcer?.textContent).toBe('');
    expect(window.scrollTo).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
  });

  it('updates title, scrolls to top, focuses main, and announces on screen transitions', () => {
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Harness, { screen: 'home' }));
    });

    act(() => {
      root.render(
        createElement(Harness, {
          screen: 'draft',
          titleOverride: 'Classic Draft — 162-0',
          labelOverride: 'Classic draft',
        }),
      );
    });

    const main = container.querySelector('#main');
    const announcer = container.querySelector('[data-testid="announcer"]');

    expect(document.title).toBe('Classic Draft — 162-0');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(document.activeElement).toBe(main);
    expect(announcer?.textContent).toBe('Classic draft');

    act(() => {
      root.unmount();
    });
  });
});
