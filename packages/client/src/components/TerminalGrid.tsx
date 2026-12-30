import type { ReactNode } from 'react';

export function TerminalGrid({
  children,
  empty,
  direction = false,
}: {
  children: ReactNode[];
  empty: ReactNode;
  /** The Direction tab: its directeur keeps the top left corner. */
  direction?: boolean;
}) {
  if (children.length === 0) return <div className="empty">{empty}</div>;
  return <div className={direction ? 'grid grid-direction' : 'grid'}>{children}</div>;
}
