import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import {
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type Notification,
} from '../lib/recruitment';
import { EmptyState, ErrorBlock, LoadingBlock } from '../components/ui';

export function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchMyNotifications()
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load notifications'))
      .finally(() => setLoading(false));
  }, []);

  async function handleRead(n: Notification) {
    if (n.read_at) return;
    try {
      await markNotificationRead(n.id);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update notification');
    }
  }

  async function handleReadAll() {
    setBusy(true);
    setError(null);
    try {
      await markAllNotificationsRead();
      const now = new Date().toISOString();
      setItems((prev) => prev.map((x) => (x.read_at ? x : { ...x, read_at: now })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update notifications');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading notifications…" />;
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">Notifications</h1>
          <p className="mt-1 text-sm text-ink-500">{unread > 0 ? `${unread} unread update${unread > 1 ? 's' : ''}` : 'You are all caught up.'}</p>
        </div>
        {unread > 0 && (
          <button type="button" className="btn-secondary" onClick={handleReadAll} disabled={busy}>
            <CheckCheck className="h-4 w-4" /> {busy ? 'Marking…' : 'Mark all read'}
          </button>
        )}
      </div>

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      {items.length === 0 ? (
        <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications yet" body="Application updates and interview invitations will show up here." />
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li
              key={n.id}
              className={`card flex items-start gap-3 p-4 ${n.read_at ? '' : 'border-brand-200 bg-brand-50/40'}`}
            >
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-ink-200' : 'bg-brand-500'}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink-900">{n.title}</h2>
                  <span className="text-xs text-ink-400">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink-600">{n.body}</p>
                <div className="mt-2 flex items-center gap-3 text-xs">
                  {n.link && (
                    <Link to={n.link} className="font-semibold text-brand-700 hover:underline" onClick={() => handleRead(n)}>
                      Open
                    </Link>
                  )}
                  {!n.read_at && (
                    <button type="button" className="text-ink-500 hover:text-ink-800" onClick={() => handleRead(n)}>
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
