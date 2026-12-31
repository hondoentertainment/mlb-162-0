import { afterEach, describe, expect, it, vi } from 'vitest';
import { POSITIONS } from '../config/constants';
import {
  clampRadius,
  drawShareCard,
  gradeAccent,
  ratingTileColor,
  rosterSlots,
  roundRect,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
} from './shareCard';

function recordingContext() {
  const arcs: number[] = [];
  const ctx = {
    beginPath() {},
    moveTo() {},
    closePath() {},
    arcTo(_x1: number, _y1: number, _x2: number, _y2: number, r: number) {
      arcs.push(r);
    },
  };
  return { ctx, arcs };
}

function mockCanvasContext() {
  const texts: string[] = [];
  const filledStyles: unknown[] = [];
  let currentFillStyle: unknown = '';
  const ctx = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: unknown) {
      currentFillStyle = val;
    },
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    fill() {
      filledStyles.push(currentFillStyle);
    },
    stroke() {},
    save() {},
    translate() {},
    rotate() {},
    restore() {},
    measureText(text: string) {
      return { width: text.length * 10 };
    },
    fillText(text: string) {
      texts.push(text);
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  return { texts, filledStyles };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rounded rectangles', () => {
  it('never asks arcTo for a radius larger than half the shortest side', () => {
    expect(clampRadius(360, 78, 999)).toBe(39);
    expect(clampRadius(78, 360, 999)).toBe(39);
    expect(clampRadius(200, 100, 16)).toBe(16);
    expect(clampRadius(200, 100, -4)).toBe(0);
  });

  it('draws a 360x78 pill with four 39px corners', () => {
    const { ctx, arcs } = recordingContext();
    roundRect(ctx, 120, 580, 360, 78, 999);
    expect(arcs).toEqual([39, 39, 39, 39]);
  });

  it('keeps small radii as given', () => {
    const { ctx, arcs } = recordingContext();
    roundRect(ctx, 0, 0, 240, 220, 16);
    expect(arcs).toEqual([16, 16, 16, 16]);
  });
});

describe('share card helpers', () => {
  it('uses a distinct accent per grade', () => {
    expect(gradeAccent('PERFECTION')).not.toBe(gradeAccent('REBUILDING'));
    expect(gradeAccent('DYNASTY')).toMatch(/^#/);
  });

  it('maps nine roster names onto the starting nine', () => {
    const slots = rosterSlots(['Berra', 'Gehrig']);
    expect(slots).toHaveLength(9);
    expect(slots[0]).toEqual({ position: 'C', name: 'Berra' });
    expect(slots[1]).toEqual({ position: '1B', name: 'Gehrig' });
    expect(slots[8]?.name).toBe('Open');
  });

  it('exports at 2x', () => {
    expect(SHARE_CARD_WIDTH).toBe(2400);
    expect(SHARE_CARD_HEIGHT).toBe(1260);
  });

  it('maps ratings to tile colors matching the 0.6 and 0.4 thresholds', () => {
    expect(ratingTileColor(0.95)).toBe('#3d8f5a');
    expect(ratingTileColor(0.6)).toBe('#3d8f5a');
    expect(ratingTileColor(0.59)).toBe('#d4a84b');
    expect(ratingTileColor(0.4)).toBe('#d4a84b');
    expect(ratingTileColor(0.39)).toBe('#b54a3a');
    expect(ratingTileColor(0)).toBe('#b54a3a');
  });
});

describe('drawShareCard spoiler-free rendering', () => {
  const rosterNames = [
    'Yogi Berra',
    'Lou Gehrig',
    'Joe Morgan',
    'Mike Schmidt',
    'Cal Ripken',
    'Ted Williams',
    'Willie Mays',
    'Hank Aaron',
    'Pedro Martinez',
  ];

  it('draws player names when hideNames is false or omitted', () => {
    const { texts } = mockCanvasContext();
    drawShareCard({
      wins: 132,
      losses: 30,
      gradeLabel: 'CONTENDER',
      modeLabel: 'Classic',
      rosterNames,
    });
    expect(texts).toContain('Yogi Berra');
    expect(texts).toContain('Pedro Martinez');
  });

  it('omits player names and draws rating tiles when hideNames is true', () => {
    const { texts, filledStyles } = mockCanvasContext();
    drawShareCard({
      wins: 132,
      losses: 30,
      gradeLabel: 'CONTENDER',
      modeLabel: 'Daily',
      rosterNames,
      hideNames: true,
      slotRatings: [0.85, 0.5, 0.2],
    });

    for (const pos of POSITIONS) {
      expect(texts).toContain(pos);
    }
    for (const name of rosterNames) {
      expect(texts.join(' ')).not.toContain(name);
    }

    const tileColors = filledStyles.filter(
      (s) => s === '#3d8f5a' || s === '#d4a84b' || s === '#b54a3a',
    );
    expect(tileColors).toEqual([
      '#3d8f5a',
      '#d4a84b',
      '#b54a3a',
      '#b54a3a',
      '#b54a3a',
      '#b54a3a',
      '#b54a3a',
      '#b54a3a',
      '#b54a3a',
    ]);
  });
});
