import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, Briefcase, CheckCircle2, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  EMPLOYMENT_TYPES,
  JOB_STATUS_TRANSITIONS,
  createJob,
  deleteJob,
  employmentLabel,
  fetchAllJobs,
  updateJob,
  updateJobStatus,
  type Job,
  type JobInput,
} from '../lib/recruitment';
import { EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from '../components/ui';

const EMPTY_FORM: JobInput & { publish: boolean } = {
  title: '',
  company_name: 'SkillProof AI',
  description: '',
  location: '',
  employment_type: 'FULL_TIME',
  salary_min: null,
  salary_max: null,
  requirements: [],
  publish: true,
};

function parseNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function AdminJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Job | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [requirementsText, setRequirementsText] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function reload() {
    setJobs(await fetchAllJobs());
  }

  useEffect(() => {
    reload()
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load jobs'))
      .finally(() => setLoading(false));
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setRequirementsText('');
    setSalaryMin('');
    setSalaryMax('');
    setError(null);
    setShowForm(true);
  }

  function openEdit(job: Job) {
    setEditing(job);
    setForm({
      title: job.title,
      company_name: job.company_name,
      description: job.description,
      location: job.location ?? '',
      employment_type: job.employment_type,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      requirements: job.requirements,
      publish: false,
    });
    setRequirementsText(job.requirements.join('\n'));
    setSalaryMin(job.salary_min !== null ? String(job.salary_min) : '');
    setSalaryMax(job.salary_max !== null ? String(job.salary_max) : '');
    setError(null);
    setShowForm(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const input: JobInput = {
        title: form.title,
        company_name: form.company_name,
        description: form.description,
        location: form.location || null,
        employment_type: form.employment_type,
        salary_min: parseNumber(salaryMin),
        salary_max: parseNumber(salaryMax),
        requirements: requirementsText.split('\n').map((r) => r.trim()).filter(Boolean).slice(0, 20),
      };
      if (editing) {
        await updateJob(editing.id, input);
      } else {
        await createJob(input, form.publish);
      }
      await reload();
      setShowForm(false);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the job');
    } finally {
      setSaving(false);
    }
  }

  async function handleTransition(job: Job, next: Job['status']) {
    setBusyId(job.id);
    setError(null);
    try {
      await updateJobStatus(job.id, next);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status change failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(job: Job) {
    if (!window.confirm(`Delete draft "${job.title}"? This cannot be undone.`)) return;
    setBusyId(job.id);
    setError(null);
    try {
      await deleteJob(job.id);
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <LoadingBlock label="Loading jobs…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">Job postings</h1>
          <p className="mt-1 text-sm text-ink-500">Lifecycle: Draft → Published → Closed → Archived. Transitions are enforced in the database.</p>
        </div>
        <button type="button" className="btn-primary" onClick={openCreate}>
          <Plus className="h-4 w-4" /> New job
        </button>
      </div>

      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      {showForm && (
        <form onSubmit={handleSubmit} className="card mb-6 p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink-900">{editing ? 'Edit job' : 'Create job'}</h2>
            <button type="button" className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100" onClick={() => setShowForm(false)} aria-label="Close form">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="job-title" className="label">Title</label>
              <input
                id="job-title"
                className="input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                minLength={3}
                maxLength={200}
                required
              />
            </div>
            <div>
              <label htmlFor="job-company" className="label">Company</label>
              <input
                id="job-company"
                className="input"
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                maxLength={120}
              />
            </div>
            <div>
              <label htmlFor="job-location" className="label">Location</label>
              <input
                id="job-location"
                className="input"
                value={form.location ?? ''}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                maxLength={120}
                placeholder="Remote / Hybrid — City"
              />
            </div>
            <div>
              <label htmlFor="job-type" className="label">Employment type</label>
              <select
                id="job-type"
                className="input"
                value={form.employment_type}
                onChange={(e) => setForm({ ...form, employment_type: e.target.value as Job['employment_type'] })}
              >
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>{employmentLabel(t)}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="salary-min" className="label">Salary min</label>
                <input id="salary-min" type="number" min={0} className="input" value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} />
              </div>
              <div>
                <label htmlFor="salary-max" className="label">Salary max</label>
                <input id="salary-max" type="number" min={0} className="input" value={salaryMax} onChange={(e) => setSalaryMax(e.target.value)} />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="job-description" className="label">Description</label>
              <textarea
                id="job-description"
                className="input min-h-[160px] leading-relaxed"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                minLength={10}
                maxLength={10000}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="job-requirements" className="label">Requirements <span className="font-normal text-ink-400">(one per line)</span></label>
              <textarea
                id="job-requirements"
                className="input min-h-[100px] leading-relaxed"
                value={requirementsText}
                onChange={(e) => setRequirementsText(e.target.value)}
                placeholder={'TypeScript and React\nSQL and relational modelling'}
              />
            </div>
          </div>
          {!editing && (
            <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-ink-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                checked={form.publish}
                onChange={(e) => setForm({ ...form, publish: e.target.checked })}
              />
              Publish immediately after saving
            </label>
          )}
          <div className="mt-5 flex items-center gap-3">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : form.publish ? 'Create & publish' : 'Save draft'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      {jobs.length === 0 ? (
        <EmptyState icon={<Briefcase className="h-5 w-5" />} title="No jobs yet" body="Create your first job posting; it starts as a draft until you publish it." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-xs uppercase tracking-wide text-ink-500">
                  <th className="px-5 py-3 font-medium">Title</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Created</th>
                  <th className="px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {jobs.map((job) => {
                  const nextStates = JOB_STATUS_TRANSITIONS[job.status] ?? [];
                  return (
                    <tr key={job.id} className="hover:bg-ink-50/60">
                      <td className="px-5 py-3">
                        <p className="font-medium text-ink-900">{job.title}</p>
                        <p className="text-xs text-ink-500">{job.company_name} · {job.location ?? 'Flexible'}</p>
                      </td>
                      <td className="px-5 py-3"><StatusBadge status={job.status} /></td>
                      <td className="px-5 py-3 text-ink-600">{employmentLabel(job.employment_type)}</td>
                      <td className="px-5 py-3 text-xs text-ink-500">{new Date(job.created_at).toLocaleDateString()}</td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-xs" onClick={() => openEdit(job)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          {nextStates.map((next) => (
                            <button
                              key={next}
                              type="button"
                              className="btn-secondary !px-2.5 !py-1.5 text-xs"
                              disabled={busyId === job.id}
                              onClick={() => handleTransition(job, next)}
                            >
                              {next === 'PUBLISHED' && <CheckCircle2 className="h-3.5 w-3.5" />}
                              {next === 'CLOSED' && <Lock className="h-3.5 w-3.5" />}
                              {next === 'ARCHIVED' && <Archive className="h-3.5 w-3.5" />}
                              {busyId === job.id ? '…' : next === 'PUBLISHED' ? 'Publish' : next === 'CLOSED' ? 'Close' : 'Archive'}
                            </button>
                          ))}
                          {job.status === 'DRAFT' && (
                            <button
                              type="button"
                              className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                              disabled={busyId === job.id}
                              onClick={() => handleDelete(job)}
                              aria-label={`Delete ${job.title}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
