import type { ReactNode } from 'react';

export interface StatusBannerProps {
  /** 'alert' uses role="alert" (assertive) for errors; 'status' uses role="status" (polite). */
  tone?: 'status' | 'alert';
  /** Plain text status message. When null/empty and no children are provided, renders an empty live region. */
  message?: string | null;
  /** Optional rich content rendered inside the live region when active. */
  children?: ReactNode;
  /** Visual CSS class applied to the active banner element. */
  className?: string;
  /** Element tag for the active banner element. Defaults to 'div'. */
  as?: 'div' | 'p';
  /** Optional ID placed on the active banner element (e.g. for aria-describedby linkage). */
  id?: string;
  /** Optional data-testid placed on the active banner element when content is present. */
  testId?: string;
  /** When true, hides the live region visually while keeping announcements available to screen readers. */
  srOnly?: boolean;
}

/**
 * Shared live-region container that stays mounted before text changes so
 * screen readers (NVDA, JAWS, VoiceOver, TalkBack) reliably announce updates
 * without moving keyboard focus.
 */
export function StatusBanner({
  tone = 'status',
  message,
  children,
  className,
  as = 'div',
  id,
  testId,
  srOnly = false,
}: StatusBannerProps) {
  const isAlert = tone === 'alert';
  const hasContent = Boolean(message || children);
  const Tag = as;

  return (
    <div
      role={isAlert ? 'alert' : 'status'}
      aria-live={isAlert ? 'assertive' : 'polite'}
      aria-atomic="true"
      className={srOnly ? 'sr-only' : undefined}
    >
      {hasContent ? (
        srOnly ? (
          <>
            {message}
            {children}
          </>
        ) : (
          <Tag id={id} className={className} data-testid={testId}>
            {message}
            {children}
          </Tag>
        )
      ) : null}
    </div>
  );
}
