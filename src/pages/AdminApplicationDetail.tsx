import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Download, FileText, Save, ShieldCheck, UserRound } from 'lucide-react';
import {
  ALLOWED_NEXT_STATUS,
  createResumeLink,
  fetchApplicationById,
  fetchApplicationHistory,
  fetchCandidateProfileByUser,
  fetchInterviews,
  saveRecruiterNotes,
  scheduleInterview,
  statusLabel,
  updateApplicationStatus,
  type Application,
  type CandidateProfile,
  type Interview,
  type StatusHistoryEntry,
} from '../lib/recruitment';
import { supabase } from '../lib/supabase';
import { ErrorBlock, InfoNote, LoadingBlock, StatusBadge } from '../components/ui';

interface CandidateSkillRow {
  id: string;
  proficiency: number;
  skill: { name: string; category: string } | null;
}

interface EvidenceRow {
  id: string;
  evidence_type: string;
  authenticity_score: number | null;
  summary: string;
  skill: { name: string } | null;
}

interface AnalysisRow {
  id: string;
  score: number;
  risk_category: string;
  created_at: string;
}

export function AdminApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [app, setApp] = useState<Application | null>(null);
  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile | null>(null);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [skills, setSkills] = useState<CandidateSkillRow[]>([]);
  const [evidence, setEvidence] = useState<EvidenceRow[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [notes, setNotes] = useState('');
  const [scoreInput, setScoreInput] = useState('');
  const [notesBusy, setNotesBusy] = useState(false);

  const [interviewAt, setInterviewAt] = useState('');
  const [duration, setDuration] = useState('60');
  const [mode, setMode] = useState<Interview['mode']>('VIDEO');
  const [link, setLink] = useState('');
  const [interviewNotes, setInterviewNotes] = useState('');
  const [interviewBusy, setInterviewBusy] = useState(false);

  const [resumeUrlBusy, setResumeUrlBusy] = useState(false);

  async function load() {
    if (!id) return;
    const a = await fetchApplicationById(id);
    setApp(a);
    if (!a) return;
    setNotes(a.recruiter_notes ?? '');
    setScoreInput(a.authenticity_score !== null ? String(a.authenticity_score) : '');
    const [profile, hist, ints] = await Promise.all([
      fetchCandidateProfileByUser(a.candidate_id),
      fetchApplicationHistory(a.id),
      fetchInterviews([a.id]),
    ]);
    setCandidateProfile(profile);
    setHistory(hist);
    setInterviews(ints);

    const [skillsRes, evidenceRes, analysesRes] = await Promise.all([
      supabase.from('candidate_skills').select('id, proficiency, skill:skills(name, category)').eq('user_id', a.candidate_id),
      supabase.from('skill_evidence').select('id, evidence_type, authenticity_score, summary, skill:skills(name)').eq('user_id', a.candidate_id).order('created_at', { ascending: false }).limit(10),
      supabase.from('analyses').select('id, score, risk_category, created_at').eq('user_id', a.candidate_id).order('created_at', { ascending: false }).limit(5),
    ]);
    if (!skillsRes.error) setSkills((skillsRes.data ?? []) as unknown as CandidateSkillRow[]);
    if (!evidenceRes.error) setEvidence((evidenceRes.data ?? []) as unknown as EvidenceRow[]);
    if (!analysesRes.error) setAnalyses((analysesRes.data ?? []) as AnalysisRow[]);
  }

  useEffect(() => {
    load()
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load application'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function flash(message: string) {
    setNotice(message);
    setError(null);
    window.setTimeout(() => setNotice(null), 4000);
  }

  async function handleStatusUpdate(e: FormEvent) {
    e.preventDefault();
    if (!app || !nextStatus) return;
    setError(null);
    setStatusBusy(true);
    try {
      await updateApplicationStatus(app.id, nextStatus, statusNote);
      await load();
      setNextStatus('');
      setStatusNote('');
      flash('Application stage updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleSaveNotes(e: FormEvent) {
    e.preventDefault();
    if (!app) return;
    setError(null);
    setNotesBusy(true);
    try {
      const score = scoreInput.trim() === '' ? null : Number(scoreInput);
      await saveRecruiterNotes(app.id, notes, score);
      await load();
      flash('Recruiter notes saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save notes');
    } finally {
      setNotesBusy(false);
    }
  }

  async function handleScheduleInterview(e: FormEvent) {
    e.preventDefault();
    if (!app) return;
    setError(null);
    setInterviewBusy(true);
    try {
      await scheduleInterview({
        application_id: app.id,
        scheduled_at: new Date(interviewAt).toISOString(),
        duration_minutes: Number(duration),
        mode,
        meeting_link: link.trim() || null,
        notes: interviewNotes.trim() || null,
      });
      setInterviews(await fetchInterviews([app.id]));
      setInterviewAt('');
      setLink('');
      setInterviewNotes('');
      flash('Interview scheduled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule interview');
    } finally {
      setInterviewBusy(false);
    }
  }

  async function handleResumeOpen() {
    if (!app?.resume) return;
    setError(null);
    setResumeUrlBusy(true);
    try {
      const url = await createResumeLink(app.resume.file_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a download link');
    } finally {
      setResumeUrlBusy(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading application…" />;
  if (!app) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorBlock message={error ?? 'Application not found.'} />
        <Link to="/admin/applications" className="btn-secondary mt-4">Back to pipeline</Link>
      </div>
    );
  }

  const allowedNext = ALLOWED_NEXT_STATUS[app.status] ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <button type="button" onClick={() => navigate('/admin/applications')} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-ink-500 hover:text-ink-800">
        <ArrowLeft className="h-4 w-4" /> Back to pipeline
      </button>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{app.candidate?.full_name || 'Unnamed candidate'}</h1>
          <p className="mt-1 text-sm text-ink-500">
            Applied to <span className="font-medium text-ink-700">{app.job?.title ?? 'a deleted job'}</span> on {new Date(app.applied_at).toLocaleDateString()}
          </p>
        </div>
        <StatusBadge status={app.status} />
      </div>

      {notice && <div className="mb-4 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="status">{notice}</div>}
      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Candidate overview */}
          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <UserRound className="h-5 w-5 text-brand-600" />
              <h2 className="font-display text-lg font-semibold text-ink-900">Candidate snapshot</h2>
            </div>
            <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <p><span className="text-ink-500">Email:</span> <span className="font-medium text-ink-800">{app.candidate?.email ?? '—'}</span></p>
              <p><span className="text-ink-500">Headline:</span> <span className="font-medium text-ink-800">{candidateProfile?.headline ?? '—'}</span></p>
              <p><span className="text-ink-500">Location:</span> <span className="font-medium text-ink-800">{candidateProfile?.location ?? '—'}</span></p>
              <p><span className="text-ink-500">Experience:</span> <span className="font-medium text-ink-800">{candidateProfile?.years_experience !== null && candidateProfile?.years_experience !== undefined ? `${candidateProfile.years_experience} years` : '—'}</span></p>
              <p><span className="text-ink-500">Desired salary:</span> <span className="font-medium text-ink-800">{candidateProfile?.desired_salary ? `$${candidateProfile.desired_salary.toLocaleString()}` : '—'}</span></p>
              <p><span className="text-ink-500">GitHub:</span> <span className="font-medium text-ink-800">{candidateProfile?.github_username ? `@${candidateProfile.github_username}` : '—'}</span></p>
            </div>
            {candidateProfile?.bio && <p className="mt-3 text-sm leading-relaxed text-ink-700">{candidateProfile.bio}</p>}

            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Claimed skills</h3>
              {skills.length === 0 ? (
                <p className="mt-1 text-sm text-ink-400">No skills claimed.</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <li key={s.id} className="rounded-full border border-ink-200 bg-ink-50 px-2.5 py-1 text-xs font-medium text-ink-700">
                      {s.skill?.name ?? 'Skill'} <span className="text-ink-400">· {s.proficiency}/5</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Evidence */}
          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              <h2 className="font-display text-lg font-semibold text-ink-900">Evidence &amp; authenticity</h2>
            </div>
            {analyses.length === 0 && evidence.length === 0 ? (
              <InfoNote>This candidate has no authenticity analyses or linked evidence yet.</InfoNote>
            ) : (
              <div className="space-y-4">
                {analyses.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Authenticity analyses</h3>
                    <ul className="mt-2 space-y-2">
                      {analyses.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-ink-200 px-3 py-2 text-sm">
                          <span className="font-display text-lg font-bold text-brand-700">{a.score}</span>
                          <span className="text-ink-700">{statusLabel(a.risk_category)}</span>
                          <span className="text-xs text-ink-400">{new Date(a.created_at).toLocaleString()}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {evidence.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Linked evidence</h3>
                    <ul className="mt-2 space-y-2">
                      {evidence.map((ev) => (
                        <li key={ev.id} className="rounded-lg border border-ink-200 px-3 py-2 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={ev.evidence_type} />
                            {ev.skill?.name && <span className="font-semibold text-ink-800">{ev.skill.name}</span>}
                            {ev.authenticity_score !== null && <span className="text-xs text-ink-500">Score {ev.authenticity_score}/100</span>}
                          </div>
                          <p className="mt-1 text-ink-600">{ev.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Resume & cover letter */}
          <section className="card p-6">
            <div className="mb-4 flex items-center gap-2">
              <FileText className="h-5 w-5 text-brand-600" />
              <h2 className="font-display text-lg font-semibold text-ink-900">Application materials</h2>
            </div>
            {app.resume ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink-200 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-ink-900">{app.resume.file_name}</p>
                  <p className="text-xs text-ink-500">{(app.resume.file_size / 1024).toFixed(0)} KB · private, opens via 10-minute signed link</p>
                </div>
                <button type="button" className="btn-secondary !px-3 !py-1.5 text-xs" onClick={handleResumeOpen} disabled={resumeUrlBusy}>
                  <Download className="h-3.5 w-3.5" /> {resumeUrlBusy ? 'Preparing…' : 'Open resume'}
                </button>
              </div>
            ) : (
              <InfoNote>No resume was attached to this application.</InfoNote>
            )}
            <div className="mt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">Cover letter</h3>
              {app.cover_letter ? (
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-700">{app.cover_letter}</p>
              ) : (
                <p className="mt-1 text-sm text-ink-400">No cover letter provided.</p>
              )}
            </div>
          </section>

          {/* History */}
          <section className="card p-6">
            <h2 className="mb-4 font-display text-lg font-semibold text-ink-900">Stage history</h2>
            <ol className="space-y-3 border-l border-ink-200 pl-4">
              {history.map((entry) => (
                <li key={entry.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-ink-800">{statusLabel(entry.new_status)}</span>
                    {entry.previous_status && <span className="text-xs text-ink-400">from {statusLabel(entry.previous_status)}</span>}
                    <span className="text-xs text-ink-400">{new Date(entry.created_at).toLocaleString()}</span>
                  </div>
                  {entry.note && <p className="mt-0.5 text-xs text-ink-600">{entry.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          {/* Move stage */}
          <form onSubmit={handleStatusUpdate} className="card p-6">
            <h2 className="font-display text-lg font-semibold text-ink-900">Move stage</h2>
            {allowedNext.length === 0 ? (
              <p className="mt-2 text-sm text-ink-500">This application is in a terminal stage and cannot change further.</p>
            ) : (
              <>
                <div className="mt-3">
                  <label htmlFor="next-status" className="label">Next stage</label>
                  <select id="next-status" className="input" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} required>
                    <option value="">Select a stage…</option>
                    {allowedNext.map((s) => (
                      <option key={s} value={s}>{statusLabel(s)}</option>
                    ))}
                  </select>
                </div>
                <div className="mt-3">
                  <label htmlFor="status-note" className="label">Note to candidate <span className="font-normal text-ink-400">(optional)</span></label>
                  <textarea
                    id="status-note"
                    className="input min-h-[80px]"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    maxLength={5000}
                    placeholder="Shared in the notification and the stage history."
                  />
                </div>
                <button type="submit" className="btn-primary mt-4 w-full" disabled={statusBusy || !nextStatus}>
                  {statusBusy ? 'Updating…' : 'Update stage'}
                </button>
              </>
            )}
          </form>

          {/* Recruiter notes */}
          <form onSubmit={handleSaveNotes} className="card p-6">
            <h2 className="font-display text-lg font-semibold text-ink-900">Private recruiter notes</h2>
            <p className="mt-1 text-xs text-ink-500">Only admins can read these. Never shown to candidates.</p>
            <div className="mt-3">
              <label htmlFor="notes" className="label">Notes</label>
              <textarea
                id="notes"
                className="input min-h-[110px]"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={5000}
              />
            </div>
            <div className="mt-3">
              <label htmlFor="auth-score" className="label">Recorded authenticity score <span className="font-normal text-ink-400">(0–100)</span></label>
              <input
                id="auth-score"
                type="number"
                min={0}
                max={100}
                className="input"
                value={scoreInput}
                onChange={(e) => setScoreInput(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-secondary mt-4 w-full" disabled={notesBusy}>
              <Save className="h-4 w-4" /> {notesBusy ? 'Saving…' : 'Save notes'}
            </button>
          </form>

          {/* Interviews */}
          <div className="card p-6">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-brand-600" />
              <h2 className="font-display text-lg font-semibold text-ink-900">Interviews</h2>
            </div>
            {interviews.length === 0 ? (
              <InfoNote>Scheduled interviews for this application will appear here.</InfoNote>
            ) : (
              <ul className="mt-3 space-y-2">
                {interviews.map((it) => (
                  <li key={it.id} className="rounded-lg border border-ink-200 px-3 py-2 text-sm">
                    <p className="font-medium text-ink-800">{new Date(it.scheduled_at).toLocaleString()}</p>
                    <p className="text-xs text-ink-500">{it.duration_minutes} min · {statusLabel(it.mode)}</p>
                    {it.meeting_link && (
                      <a href={it.meeting_link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">Meeting link</a>
                    )}
                    {it.notes && <p className="mt-1 text-xs text-ink-600">{it.notes}</p>}
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleScheduleInterview} className="mt-4 border-t border-ink-100 pt-4">
              <div>
                <label htmlFor="interview-at" className="label">Date &amp; time</label>
                <input
                  id="interview-at"
                  type="datetime-local"
                  className="input"
                  value={interviewAt}
                  onChange={(e) => setInterviewAt(e.target.value)}
                  required
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="duration" className="label">Minutes</label>
                  <input
                    id="duration"
                    type="number"
                    min={15}
                    max={480}
                    className="input"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="interview-mode" className="label">Mode</label>
                  <select id="interview-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as Interview['mode'])}>
                    <option value="VIDEO">Video</option>
                    <option value="PHONE">Phone</option>
                    <option value="ONSITE">On-site</option>
                  </select>
                </div>
              </div>
              <div className="mt-3">
                <label htmlFor="meeting-link" className="label">Meeting link <span className="font-normal text-ink-400">(optional)</span></label>
                <input
                  id="meeting-link"
                  type="url"
                  className="input"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://…"
                />
              </div>
              <div className="mt-3">
                <label htmlFor="interview-notes" className="label">Notes <span className="font-normal text-ink-400">(optional)</span></label>
                <textarea
                  id="interview-notes"
                  className="input min-h-[70px]"
                  value={interviewNotes}
                  onChange={(e) => setInterviewNotes(e.target.value)}
                  maxLength={2000}
                />
              </div>
              <button type="submit" className="btn-secondary mt-4 w-full" disabled={interviewBusy}>
                {interviewBusy ? 'Scheduling…' : 'Schedule interview'}
              </button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
