import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Briefcase, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import {
  EMPLOYMENT_TYPES,
  employmentLabel,
  fetchPublishedJobs,
  fetchSavedJobIds,
  saveJob,
  unsaveJob,
  type Job,
} from '../lib/recruitment';
import { EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui';

function salaryLabel(job: Job): string {
  const fmt = (n: number) => `$${Math.round(n / 1000)}k`;
  if (job.salary_min && job.salary_max) return `${fmt(job.salary_min)} – ${fmt(job.salary_max)}`;
  if (job.salary_min) return `From ${fmt(job.salary_min)}`;
  if (job.salary_max) return `Up to ${fmt(job.salary_max)}`;
  return 'Salary not disclosed';
}

export function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState<string>('ALL');
  const [onlySaved, setOnlySaved] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchPublishedJobs(), fetchSavedJobIds()])
      .then(([j, s]) => {
        setJobs(j);
        setSaved(new Set(s));
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load jobs'))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (type !== 'ALL' && job.employment_type !== type) return false;
      if (onlySaved && !saved.has(job.id)) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.description.toLowerCase().includes(q) ||
        (job.location ?? '').toLowerCase().includes(q) ||
        job.company_name.toLowerCase().includes(q)
      );
    });
  }, [jobs, search, type, onlySaved, saved]);

  async function toggleSaved(job: Job) {
    setBusyId(job.id);
    setError(null);
    const isSaved = saved.has(job.id);
    try {
      if (isSaved) await unsaveJob(job.id);
      else await saveJob(job.id);
      setSaved((prev) => {
        const next = new Set(prev);
        if (isSaved) next.delete(job.id);
        else next.add(job.id);
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update saved jobs');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <LoadingBlock label="Loading open roles…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-ink-900">Open roles</h1>
        <p className="mt-1 text-sm text-ink-500">
          Every posting shows the evidence recruiters will see alongside your application.
        </p>
      </div>

      <div className="card mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <label htmlFor="job-search" className="sr-only">Search jobs</label>
          <input
            id="job-search"
            className="input pl-9"
            placeholder="Search title, company, location…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-ink-400" />
          <label htmlFor="job-type" className="sr-only">Employment type</label>
          <select id="job-type" className="input w-auto" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="ALL">All types</option>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>{employmentLabel(t)}</option>
            ))}
          </select>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
            checked={onlySaved}
            onChange={(e) => setOnlySaved(e.target.checked)}
          />
          Saved only
        </label>
      </div>

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      {visible.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title={jobs.length === 0 ? 'No open roles right now' : 'No roles match your filters'}
          body={
            jobs.length === 0
              ? 'New roles are published by recruiters here as soon as they open.'
              : 'Try clearing the search box or switching the employment type filter.'
          }
        />
      ) : (
        <ul className="grid gap-4">
          {visible.map((job) => (
            <li key={job.id} className="card flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-semibold text-ink-900">
                    <Link to={`/jobs/${job.id}`} className="hover:text-brand-700">{job.title}</Link>
                  </h2>
                  <StatusBadge status={job.employment_type} />
                </div>
                <p className="mt-1 text-sm font-medium text-ink-600">{job.company_name}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location ?? 'Location flexible'}</span>
                  <span>{salaryLabel(job)}</span>
                  {job.published_at && <span>Posted {new Date(job.published_at).toLocaleDateString()}</span>}
                </div>
                <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-ink-600">{job.description}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-stretch">
                <Link to={`/jobs/${job.id}`} className="btn-primary">View & apply</Link>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busyId === job.id}
                  onClick={() => toggleSaved(job)}
                  aria-pressed={saved.has(job.id)}
                >
                  <Bookmark className={`h-4 w-4 ${saved.has(job.id) ? 'fill-brand-600 text-brand-600' : ''}`} />
                  {saved.has(job.id) ? 'Saved' : 'Save'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
