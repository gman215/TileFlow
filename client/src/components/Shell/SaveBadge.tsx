import React from 'react';
import { useLocalStore } from '../../offline/localProject';
import { useOnline } from '../../hooks/useOnline';

/** Also what the live region says when the status changes (028 R5). */
export const SAVE_TEXT = {
  local: { long: 'Saved on this device', short: 'On device', title: 'Kept in this browser — not on the server yet. Save to sync it.' },
  synced: { long: 'Synced', short: 'Synced', title: 'The server has the latest version.' },
  pending: { long: 'Waiting to sync', short: 'Waiting', title: 'Saved on this device; it is sent to the server when the network is back.' },
} as const;

/** 018 AC-5.5 — where the open project is: this device, the server, or on its way. */
export default function SaveBadge({ compact = false }: { compact?: boolean }) {
  const status = useLocalStore((s) => s.status);
  const online = useOnline();
  if (status === 'none') return null;
  const t = SAVE_TEXT[status];
  const dot = status === 'synced' ? 'bg-green-600' : status === 'pending' ? 'bg-amber-500' : 'bg-ink-muted';
  return (
    // Not a live region: the app's one region says when this changes (028 R5).
    <span
      title={online ? t.title : `${t.title} You are offline.`}
      data-testid="save-badge"
      data-status={status}
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-secondary"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
      {/* A plain span cannot carry an aria-label: the long words are there for a screen reader. */}
      {compact ? (
        <>
          <span aria-hidden>{t.short}</span>
          <span className="sr-only">{t.long}</span>
        </>
      ) : (
        t.long
      )}
      {!online && <span className="text-ink-muted">· offline</span>}
    </span>
  );
}
