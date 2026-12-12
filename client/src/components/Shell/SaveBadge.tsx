import React from 'react';
import { useLocalStore } from '../../offline/localProject';
import { useOnline } from '../../hooks/useOnline';

const TEXT = {
  local: { long: 'Saved on this device', short: 'On device', title: 'Kept in this browser — not on the server yet. Save to sync it.' },
  synced: { long: 'Synced', short: 'Synced', title: 'The server has the latest version.' },
  pending: { long: 'Waiting to sync', short: 'Waiting', title: 'Saved on this device; it is sent to the server when the network is back.' },
} as const;

/** 018 AC-5.5 — where the open project is: this device, the server, or on its way. */
export default function SaveBadge({ compact = false }: { compact?: boolean }) {
  const status = useLocalStore((s) => s.status);
  const online = useOnline();
  if (status === 'none') return null;
  const t = TEXT[status];
  const dot = status === 'synced' ? 'bg-green-600' : status === 'pending' ? 'bg-amber-500' : 'bg-ink-muted';
  return (
    <span
      role="status"
      title={online ? t.title : `${t.title} You are offline.`}
      aria-label={online ? t.long : `${t.long} · offline`}
      data-testid="save-badge"
      data-status={status}
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-secondary"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
      {compact ? t.short : t.long}
      {!online && <span className="text-ink-muted">· offline</span>}
    </span>
  );
}
