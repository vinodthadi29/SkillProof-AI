import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronDown, ChevronUp, FileText, MapPin, Video } from 'lucide-react';
import {
  WITHDRAWABLE_STATUSES,
  fetchApplicationHistory,
  fetchInterviews,
  fetchMyApplications,
  statusLabel,
  withdrawApplication,
  type Application,
  type Interview,
  type StatusHistoryEntry,
} from '../lib/recruitment';
import { EmptyState, ErrorBlock, InfoNote, LoadingBlock, StatusBadge } from '../components/ui';

export function ApplicationsPage() {
  const [apps, setApps] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<Record<string, Interview[]>>({});
  const [history, setHistory] = useState<Record<string, StatusHistoryEntry[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    fetchMyApplications()
      .then(async (list) => {
        setApps(list);
        const ints = await fetchInterviews(list.map((a) => a.id));
        const grouped: Record<string, Interview[]> = {};
        for (const interview of ints) {
          grouped[interview.application_id] = [...(grouped[interview.application_id] ?? []), interview];
        }
        setInterviews(grouped);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load applications'))
      .finally(() => setLoading(false));
  }, []);

  async function toggleExpand(app: Application) {
    if (expanded === app.id) {
      setExpanded(null);
      return;
    }
    setExpanded(app.id);
    if (!history[app.id]) {
      try {
        const entries = await fetchApplicationHistory(app.id);
        setHistory((prev) => ({ ...prev, [app.id]: entries }));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load status history');
      }
    }
  }

  async function handleWithdraw(app: Application) {
    if (!window.confirm(`Withdraw your application for "${app.job?.title ?? 'this role'}"? This cannot be undone.`)) return;
    setBusyId(app.id);
    setError(null);
    try {
      await withdrawApplication(app.id);
      setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, status: 'WITHDRAWN' } : a)));
      setHistory((prev) => ({ ...prev, [app.id]: undefined as unknown as StatusHistoryEntry[] }));
      setExpanded(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Withdrawal failed');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <LoadingBlock label="Loading your applications…" />;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">My applications</h1>
          <p className="mt-1 text-sm text-ink-500">Track every stage, recruiter update and scheduled interview.</p>
        </div>
        <Link to="/jobs" className="btn-primary">Browse open roles</Link>
      </div>

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      {apps.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No applications yet"
          body="When you apply to a role it appears here with its full status history."
        />
      ) : (
        <ul className="space-y-4">
          {apps.map((app) => {
            const appInterviews = interviews[app.id] ?? [];
            const entries = history[app.id];
            const isOpen = expanded === app.id;
            return (
              <li key={app.id} className="card overflow-hidden">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-ink-900">
                        {app.job ? (
                          <Link to={`/jobs/${app.job_id}`} className="hover:text-brand-700">{app.job.title}</Link>
                        ) : 'Role no longer listed'}
                      </h2>
                      <StatusBadge status={app.status} />
                    </div>
                    <p className="mt-1 text-sm text-ink-500">
                      {app.job?.company_name ?? 'SkillProof AI'}
                      {app.job?.location ? (
                        <span className="ml-3 inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{app.job.location}</span>
                      ) : null}
                    </p>
                    <p className="mt-2 text-xs text-ink-400">
                      Applied {new Date(app.applied_at).toLocaleString()} · Last update {new Date(app.updated_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => toggleExpand(app)} aria-expanded={isOpen}>
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      Details
                    </button>
                    {WITHDRAWABLE_STATUSES.includes(app.status) && (
                      <button
                        type="button"
                        className="btn-secondary !px-3 !py-2 text-xs text-rose-600 hover:bg-rose-50"
                        disabled={busyId === app.id}
                        onClick={() => handleWithdraw(app)}
                      >
                        {busyId === app.id ? 'Withdrawing…' : 'Withdraw'}
                      </button>
                    )}
                  </div>
                </div>

                {appInterviews.length > 0 && (
                  <div className="border-t border-ink-100 px-5 py-4">
                    <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      <Video className="h-4 w-4" /> Scheduled interviews
                    </h3>
                    <ul className="space-y-2">
                      {appInterviews.map((it) => (
                        <li key={it.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-700">
                          <span className="flex items-center gap-1.5 font-medium">
                            <CalendarClock className="h-4 w-4 text-ink-400" />
                            {new Date(it.scheduled_at).toLocaleString()}
                          </span>
                          <span>{it.duration_minutes} min</span>
                          <span>{statusLabel(it.mode)}</span>
                          {it.meeting_link && (
                            <a href={it.meeting_link} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">
                              Join link
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {isOpen && (
                  <div className="border-t border-ink-100 bg-ink-50/60 px-5 py-5">
                    {app.cover_letter && (
                      <div className="mb-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Cover letter</h3>
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-700">{app.cover_letter}</p>
                      </div>
                    )}
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Status history</h3>
                    {!entries ? (
                      <p className="mt-2 text-sm text-ink-400">Loading history…</p>
                    ) : entries.length === 0 ? (
                      <InfoNote>No status changes recorded yet.</InfoNote>
                    ) : (
                      <ol className="mt-3 space-y-3 border-l border-ink-200 pl-4">
                        {entries.map((entry) => (
                          <li key={entry.id} className="relative">
                            <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-ink-50" />
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-semibold text-ink-800">{statusLabel(entry.new_status)}</span>
                              {entry.previous_status && (
                                <span className="text-xs text-ink-400">from {statusLabel(entry.previous_status)}</span>
                              )}
                              <span className="text-xs text-ink-400">{new Date(entry.created_at).toLocaleString()}</span>
                            </div>
                            {entry.note && <p className="mt-0.5 text-xs text-ink-600">{entry.note}</p>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
