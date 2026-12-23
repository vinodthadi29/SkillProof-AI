import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList } from 'lucide-react';
import {
  APPLICATION_STATUSES,
  fetchAllApplications,
  fetchAllJobs,
  statusLabel,
  type Application,
  type Job,
} from '../lib/recruitment';
import { EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui';

export function AdminApplicationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [apps, setApps] = useState<Application[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const statusFilter = searchParams.get('status') ?? 'ALL';
  const jobFilter = searchParams.get('job') ?? 'ALL';

  useEffect(() => {
    Promise.all([fetchAllApplications(), fetchAllJobs()])
      .then(([a, j]) => {
        setApps(a);
        setJobs(j);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load applications'))
      .finally(() => setLoading(false));
  }, []);

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value === 'ALL') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  const visible = useMemo(
    () =>
      apps.filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (jobFilter !== 'ALL' && a.job_id !== jobFilter) return false;
        return true;
      }),
    [apps, statusFilter, jobFilter]
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of apps) map[a.status] = (map[a.status] ?? 0) + 1;
    return map;
  }, [apps]);

  if (loading) return <LoadingBlock label="Loading pipeline…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-ink-900">Applications pipeline</h1>
        <p className="mt-1 text-sm text-ink-500">Review candidates, move stages and schedule interviews. Every change is validated server-side.</p>
      </div>

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
            statusFilter === 'ALL' ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
          }`}
          onClick={() => updateFilter('status', 'ALL')}
        >
          All ({apps.length})
        </button>
        {APPLICATION_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === status ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
            }`}
            onClick={() => updateFilter('status', status)}
          >
            {statusLabel(status)} ({counts[status] ?? 0})
          </button>
        ))}
      </div>

      <div className="mb-4 flex items-center gap-2">
        <label htmlFor="job-filter" className="text-xs font-medium uppercase tracking-wide text-ink-500">Job</label>
        <select id="job-filter" className="input w-auto" value={jobFilter} onChange={(e) => updateFilter('job', e.target.value)}>
          <option value="ALL">All jobs</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>{j.title} [{j.status.toLowerCase()}]</option>
          ))}
        </select>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="No applications match"
          body="Adjust the status or job filter to see more candidates."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-xs uppercase tracking-wide text-ink-500">
                  <th className="px-5 py-3 font-medium">Candidate</th>
                  <th className="px-5 py-3 font-medium">Job</th>
                  <th className="px-5 py-3 font-medium">Stage</th>
                  <th className="px-5 py-3 font-medium">Applied</th>
                  <th className="px-5 py-3 font-medium"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {visible.map((app) => (
                  <tr key={app.id} className="hover:bg-ink-50/60">
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink-900">{app.candidate?.full_name || 'Unnamed candidate'}</p>
                      <p className="text-xs text-ink-500">{app.candidate?.email ?? app.candidate_id.slice(0, 8)}</p>
                    </td>
                    <td className="px-5 py-3 text-ink-700">{app.job?.title ?? 'Deleted job'}</td>
                    <td className="px-5 py-3"><StatusBadge status={app.status} /></td>
                    <td className="px-5 py-3 text-xs text-ink-500">{new Date(app.applied_at).toLocaleDateString()}</td>
                    <td className="px-5 py-3 text-right">
                      <Link to={`/admin/applications/${app.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        Review <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
