import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatusBanner } from './StatusBanner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('StatusBanner', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('keeps its polite live region mounted before text populates', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        createElement(StatusBanner, {
          tone: 'status',
          className: 'toast',
          as: 'p',
          testId: 'toast-msg',
          message: null,
        }),
      );
    });

    const region = container.querySelector('[role="status"]');
    expect(region).not.toBeNull();
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-atomic')).toBe('true');
    expect(container.querySelector('[data-testid="toast-msg"]')).toBeNull();

    act(() => {
      root.render(
        createElement(StatusBanner, {
          tone: 'status',
          className: 'toast',
          as: 'p',
          testId: 'toast-msg',
          message: 'Copied to clipboard.',
        }),
      );
    });

    expect(container.querySelector('[role="status"]')).toBe(region);
    const inner = container.querySelector('[data-testid="toast-msg"]');
    expect(inner?.tagName).toBe('P');
    expect(inner?.textContent).toBe('Copied to clipboard.');

    act(() => {
      root.unmount();
    });
  });

  it('uses role="alert" and assertive live region for error tone with id linkage', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        createElement(StatusBanner, {
          tone: 'alert',
          id: 'code-error',
          className: 'field-error',
          as: 'p',
          message: 'Enter a valid challenge code.',
        }),
      );
    });

    const region = container.querySelector('[role="alert"]');
    expect(region).not.toBeNull();
    expect(region?.getAttribute('aria-live')).toBe('assertive');
    const inner = container.querySelector('#code-error');
    expect(inner?.textContent).toBe('Enter a valid challenge code.');

    act(() => {
      root.unmount();
    });
  });
});
