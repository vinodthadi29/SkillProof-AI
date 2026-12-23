import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CalendarClock, CheckCircle2, FileText, MapPin } from 'lucide-react';
import { useAuth } from '../lib/auth';
import {
  applyToJob,
  fetchJobById,
  fetchMyApplications,
  fetchMyResumes,
  type Job,
  type Resume,
} from '../lib/recruitment';
import { ErrorBlock, InfoNote, LoadingBlock, StatusBadge } from '../components/ui';

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [appliedStatus, setAppliedStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resumeId, setResumeId] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([fetchJobById(id), fetchMyApplications(), fetchMyResumes()])
      .then(([j, apps, res]) => {
        setJob(j);
        setResumes(res);
        const existing = apps.find((a) => a.job_id === id);
        setAppliedStatus(existing?.status ?? null);
        const primary = res.find((r) => r.is_primary) ?? res[0];
        if (primary) setResumeId(primary.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this job'))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleApply(e: FormEvent) {
    e.preventDefault();
    if (!job) return;
    setError(null);
    if (coverLetter.length > 5000) {
      setError('Cover letter must be at most 5000 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await applyToJob(job.id, coverLetter, resumeId || null);
      setSubmitted(true);
      setAppliedStatus('APPLIED');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Application failed');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading role…" />;
  if (!job) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorBlock message={error ?? 'This job could not be found or is no longer visible to you.'} />
        <Link to="/jobs" className="btn-secondary mt-4">Back to jobs</Link>
      </div>
    );
  }

  const open = job.status === 'PUBLISHED';
  const canApply = open && !appliedStatus && profile?.role === 'candidate';

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <button type="button" onClick={() => navigate(-1)} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-ink-500 hover:text-ink-800">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <article className="card p-7">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={job.employment_type} />
            <StatusBadge status={job.status} />
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold text-ink-900">{job.title}</h1>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-600">
            <span className="flex items-center gap-1.5"><Building2 className="h-4 w-4 text-ink-400" />{job.company_name}</span>
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-ink-400" />{job.location ?? 'Location flexible'}</span>
            {job.published_at && (
              <span className="flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 text-ink-400" />
                Posted {new Date(job.published_at).toLocaleDateString()}
              </span>
            )}
          </div>

          <section className="mt-7">
            <h2 className="font-display text-lg font-semibold text-ink-900">About the role</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-700">{job.description}</p>
          </section>

          {job.requirements.length > 0 && (
            <section className="mt-7">
              <h2 className="font-display text-lg font-semibold text-ink-900">Requirements</h2>
              <ul className="mt-2 space-y-2 text-sm text-ink-700">
                {job.requirements.map((req) => (
                  <li key={req} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                    <span>{req}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-7 rounded-xl border border-ink-200 bg-ink-50 p-4 text-sm text-ink-700">
            <p className="font-semibold text-ink-900">
              {job.salary_min || job.salary_max
                ? `Compensation: ${job.salary_min ? `$${job.salary_min.toLocaleString()}` : '—'} – ${job.salary_max ? `$${job.salary_max.toLocaleString()}` : '—'} per year`
                : 'Compensation not disclosed'}
            </p>
          </section>
        </article>

        <aside className="card h-fit p-6">
          {appliedStatus ? (
            <div>
              <h2 className="font-display text-lg font-semibold text-ink-900">Application submitted</h2>
              <div className="mt-3 flex items-center gap-2">
                <span className="text-sm text-ink-500">Current stage</span>
                <StatusBadge status={appliedStatus} />
              </div>
              {submitted && (
                <p className="mt-3 rounded-lg border border-brand-200 bg-brand-50 p-3 text-xs text-brand-800" role="status">
                  Your application was recorded. You will be notified when a recruiter moves it forward.
                </p>
              )}
              <Link to="/applications" className="btn-secondary mt-4 w-full">Track my applications</Link>
            </div>
          ) : !open ? (
            <div>
              <h2 className="font-display text-lg font-semibold text-ink-900">Applications closed</h2>
              <p className="mt-2 text-sm text-ink-500">This role is no longer accepting applications.</p>
            </div>
          ) : (
            <form onSubmit={handleApply}>
              <h2 className="font-display text-lg font-semibold text-ink-900">Apply now</h2>
              <p className="mt-1 text-xs text-ink-500">Recruiters see your profile, skills and evidence alongside this application.</p>

              <div className="mt-4">
                <label htmlFor="resume" className="label">Resume</label>
                {resumes.length === 0 ? (
                  <InfoNote>
                    No resume uploaded yet. <Link to="/profile" className="font-semibold underline">Add one in your profile</Link> to support your application.
                  </InfoNote>
                ) : (
                  <select id="resume" className="input" value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>{r.file_name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="mt-4">
                <label htmlFor="cover" className="label">Cover letter <span className="font-normal text-ink-400">(optional)</span></label>
                <textarea
                  id="cover"
                  className="input min-h-[140px] leading-relaxed"
                  maxLength={5000}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Why are you a strong fit for this role?"
                />
                <p className="mt-1 text-right text-xs text-ink-400">{coverLetter.length}/5000</p>
              </div>

              {error && <div className="mt-3"><ErrorBlock message={error} /></div>}

              {canApply ? (
                <button type="submit" className="btn-primary mt-4 w-full" disabled={submitting}>
                  <FileText className="h-4 w-4" />
                  {submitting ? 'Submitting…' : 'Submit application'}
                </button>
              ) : (
                <p className="mt-4 text-xs text-ink-500">Apply from a candidate account.</p>
              )}
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
