import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Download, FileText, Plus, ShieldCheck, Trash2, Upload, UserRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { fetchMyAnalyses } from '../lib/api';
import type { AnalysisRecord } from '../lib/types';
import {
  addEvidence,
  addMySkill,
  createResumeLink,
  deleteEvidence,
  deleteResume,
  fetchMyCandidateProfile,
  fetchMyEvidence,
  fetchMyResumes,
  fetchMySkills,
  fetchSkills,
  removeMySkill,
  updateMyName,
  upsertMyCandidateProfile,
  uploadResume,
  type CandidateProfile,
  type CandidateSkill,
  type Resume,
  type Skill,
  type SkillEvidence,
} from '../lib/recruitment';
import { ErrorBlock, InfoNote, LoadingBlock, StatusBadge } from '../components/ui';

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function ProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [candidate, setCandidate] = useState<CandidateProfile | null>(null);
  const [form, setForm] = useState({
    headline: '',
    phone: '',
    location: '',
    years_experience: '',
    desired_salary: '',
    github_username: '',
    bio: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [resumes, setResumes] = useState<Resume[]>([]);
  const [uploading, setUploading] = useState(false);

  const [catalog, setCatalog] = useState<Skill[]>([]);
  const [mySkills, setMySkills] = useState<CandidateSkill[]>([]);
  const [skillId, setSkillId] = useState('');
  const [proficiency, setProficiency] = useState('3');
  const [skillBusy, setSkillBusy] = useState(false);

  const [evidence, setEvidence] = useState<SkillEvidence[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [evSkill, setEvSkill] = useState('');
  const [evAnalysis, setEvAnalysis] = useState('');
  const [evScore, setEvScore] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [evBusy, setEvBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name ?? '');
    Promise.all([
      fetchMyCandidateProfile(),
      fetchMyResumes(),
      fetchSkills(),
      fetchMySkills(),
      fetchMyEvidence(),
      fetchMyAnalyses(),
    ])
      .then(([cp, res, skills, mine, ev, analysesList]) => {
        setCandidate(cp);
        if (cp) {
          setForm({
            headline: cp.headline ?? '',
            phone: cp.phone ?? '',
            location: cp.location ?? '',
            years_experience: cp.years_experience !== null ? String(cp.years_experience) : '',
            desired_salary: cp.desired_salary !== null ? String(cp.desired_salary) : '',
            github_username: cp.github_username ?? '',
            bio: cp.bio ?? '',
          });
        }
        setResumes(res);
        setCatalog(skills);
        setMySkills(mine);
        setEvidence(ev);
        setAnalyses(analysesList);
        if (skills.length > 0) setSkillId((prev) => prev || skills[0].id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load your profile'))
      .finally(() => setLoading(false));
  }, [profile]);

  function flash(message: string) {
    setNotice(message);
    setError(null);
    window.setTimeout(() => setNotice(null), 4000);
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingProfile(true);
    try {
      await updateMyName(fullName);
      await upsertMyCandidateProfile({
        headline: form.headline.trim() || null,
        phone: form.phone.trim() || null,
        location: form.location.trim() || null,
        years_experience: numberOrNull(form.years_experience),
        desired_salary: numberOrNull(form.desired_salary),
        github_username: form.github_username.trim() || null,
        bio: form.bio.trim() || null,
      });
      await refreshProfile();
      flash('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      await uploadResume(file);
      setResumes(await fetchMyResumes());
      flash('Resume uploaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleResumeDownload(resume: Resume) {
    setError(null);
    try {
      const url = await createResumeLink(resume.file_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  }

  async function handleResumeDelete(resume: Resume) {
    if (!window.confirm(`Delete ${resume.file_name}? This also removes the stored file.`)) return;
    setError(null);
    try {
      await deleteResume(resume);
      setResumes((prev) => prev.filter((r) => r.id !== resume.id));
      flash('Resume deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  async function handleAddSkill(e: FormEvent) {
    e.preventDefault();
    if (!skillId) return;
    setError(null);
    setSkillBusy(true);
    try {
      await addMySkill(skillId, Number(proficiency));
      setMySkills(await fetchMySkills());
      flash('Skill added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add skill');
    } finally {
      setSkillBusy(false);
    }
  }

  async function handleRemoveSkill(candidateSkillId: string) {
    setError(null);
    try {
      await removeMySkill(candidateSkillId);
      setMySkills((prev) => prev.filter((s) => s.candidate_skill_id !== candidateSkillId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove skill');
    }
  }

  async function handleAddEvidence(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEvBusy(true);
    try {
      const selectedAnalysis = analyses.find((a) => a.id === evAnalysis) ?? null;
      await addEvidence({
        skill_id: evSkill || null,
        analysis_id: selectedAnalysis?.id ?? null,
        evidence_type: selectedAnalysis ? 'ANALYSIS' : 'MANUAL',
        authenticity_score: selectedAnalysis ? selectedAnalysis.score : numberOrNull(evScore),
        summary: evSummary,
      });
      setEvidence(await fetchMyEvidence());
      setEvSummary('');
      setEvScore('');
      setEvAnalysis('');
      flash('Evidence added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save evidence');
    } finally {
      setEvBusy(false);
    }
  }

  async function handleRemoveEvidence(id: string) {
    setError(null);
    try {
      await deleteEvidence(id);
      setEvidence((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove evidence');
    }
  }

  if (loading) return <LoadingBlock label="Loading your profile…" />;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-ink-900">Profile &amp; evidence</h1>
        <p className="mt-1 text-sm text-ink-500">What recruiters see when you apply. Nothing here is shared outside your applications.</p>
      </div>

      {notice && <div className="mb-4 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="status">{notice}</div>}
      {error && <div className="mb-4"><ErrorBlock message={error} /></div>}

      <form onSubmit={saveProfile} className="card p-6">
        <div className="mb-4 flex items-center gap-2">
          <UserRound className="h-5 w-5 text-brand-600" />
          <h2 className="font-display text-lg font-semibold text-ink-900">Personal details</h2>
        </div>
        <p className="mb-4 text-xs text-ink-500">Signed in as {profile?.email}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="full-name" className="label">Full name</label>
            <input id="full-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} />
          </div>
          <div>
            <label htmlFor="headline" className="label">Headline</label>
            <input
              id="headline"
              className="input"
              value={form.headline}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
              maxLength={160}
              placeholder="Full Stack Developer — TypeScript, PostgreSQL"
            />
          </div>
          <div>
            <label htmlFor="location" className="label">Location</label>
            <input id="location" className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} maxLength={120} />
          </div>
          <div>
            <label htmlFor="phone" className="label">Phone</label>
            <input id="phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
          </div>
          <div>
            <label htmlFor="years" className="label">Years of experience</label>
            <input
              id="years"
              type="number"
              min={0}
              max={60}
              className="input"
              value={form.years_experience}
              onChange={(e) => setForm({ ...form, years_experience: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="salary" className="label">Desired salary (USD/year)</label>
            <input
              id="salary"
              type="number"
              min={0}
              className="input"
              value={form.desired_salary}
              onChange={(e) => setForm({ ...form, desired_salary: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="github" className="label">GitHub username</label>
            <input id="github" className="input" value={form.github_username} onChange={(e) => setForm({ ...form, github_username: e.target.value })} maxLength={80} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="bio" className="label">Short bio</label>
            <textarea
              id="bio"
              className="input min-h-[100px] leading-relaxed"
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              maxLength={2000}
              placeholder="A few sentences about the work you do and the evidence you can show for it."
            />
          </div>
        </div>
        {candidate === null && (
          <div className="mt-4"><InfoNote>Saving will create your candidate profile record.</InfoNote></div>
        )}
        <button type="submit" className="btn-primary mt-5" disabled={savingProfile}>
          {savingProfile ? 'Saving…' : 'Save profile'}
        </button>
      </form>

      {/* Resumes */}
      <section className="card mt-6 p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-brand-600" />
            <h2 className="font-display text-lg font-semibold text-ink-900">Resumes</h2>
          </div>
          <label className={`btn-secondary cursor-pointer ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading…' : 'Upload resume'}
            <input type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" className="hidden" onChange={handleUpload} />
          </label>
        </div>
        <p className="mb-4 text-xs text-ink-500">PDF or plain text, up to 5 MB. Files are stored privately and shared only via short-lived links.</p>
        {resumes.length === 0 ? (
          <InfoNote>No resume uploaded yet. Upload one so recruiters can read it with your application.</InfoNote>
        ) : (
          <ul className="divide-y divide-ink-100">
            {resumes.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink-900">{r.file_name}</p>
                  <p className="text-xs text-ink-500">
                    {r.content_type === 'application/pdf' ? 'PDF' : 'Plain text'} · {(r.file_size / 1024).toFixed(0)} KB · {new Date(r.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" className="btn-secondary !px-3 !py-1.5 text-xs" onClick={() => handleResumeDownload(r)}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !px-3 !py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                    onClick={() => handleResumeDelete(r)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Skills */}
      <section className="card mt-6 p-6">
        <h2 className="font-display text-lg font-semibold text-ink-900">Skills</h2>
        <p className="mt-1 text-xs text-ink-500">Claimed skills are shown to recruiters alongside their evidence.</p>
        <form onSubmit={handleAddSkill} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="skill" className="label">Skill</label>
            <select id="skill" className="input" value={skillId} onChange={(e) => setSkillId(e.target.value)}>
              {catalog.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.category.toLowerCase()})</option>
              ))}
            </select>
          </div>
          <div className="w-36">
            <label htmlFor="proficiency" className="label">Proficiency (1–5)</label>
            <select id="proficiency" className="input" value={proficiency} onChange={(e) => setProficiency(e.target.value)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-secondary" disabled={skillBusy || !skillId}>
            <Plus className="h-4 w-4" /> {skillBusy ? 'Adding…' : 'Add skill'}
          </button>
        </form>
        {mySkills.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {mySkills.map((s) => (
              <li key={s.candidate_skill_id} className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-ink-50 py-1 pl-3 pr-1 text-xs font-medium text-ink-700">
                {s.name}
                <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-ink-500">{s.proficiency}/5</span>
                <button
                  type="button"
                  className="rounded-full p-1 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                  onClick={() => handleRemoveSkill(s.candidate_skill_id)}
                  aria-label={`Remove ${s.name}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4"><InfoNote>No skills claimed yet.</InfoNote></div>
        )}
      </section>

      {/* Evidence */}
      <section className="card mt-6 p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-brand-600" />
          <h2 className="font-display text-lg font-semibold text-ink-900">Skill evidence</h2>
        </div>
        <p className="mt-1 text-xs text-ink-500">Link authenticity analyses or manual proof to the skill it supports.</p>

        {evidence.length === 0 ? (
          <div className="mt-4"><InfoNote>No evidence linked yet.</InfoNote></div>
        ) : (
          <ul className="mt-4 divide-y divide-ink-100">
            {evidence.map((ev) => (
              <li key={ev.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={ev.evidence_type} />
                    {ev.skill?.name && <span className="text-sm font-semibold text-ink-900">{ev.skill.name}</span>}
                    {ev.authenticity_score !== null && (
                      <span className="text-xs font-medium text-ink-500">Score {ev.authenticity_score}/100</span>
                    )}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-ink-700">{ev.summary}</p>
                  <p className="mt-1 text-xs text-ink-400">{new Date(ev.created_at).toLocaleString()}</p>
                </div>
                <button
                  type="button"
                  className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                  onClick={() => handleRemoveEvidence(ev.id)}
                  aria-label="Delete evidence"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddEvidence} className="mt-6 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
          <h3 className="text-sm font-semibold text-ink-900">Add evidence</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-skill" className="label">Skill</label>
              <select id="ev-skill" className="input" value={evSkill} onChange={(e) => setEvSkill(e.target.value)}>
                <option value="">No specific skill</option>
                {mySkills.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ev-analysis" className="label">Link an analysis <span className="font-normal text-ink-400">(optional)</span></label>
              <select id="ev-analysis" className="input" value={evAnalysis} onChange={(e) => setEvAnalysis(e.target.value)}>
                <option value="">Manual evidence</option>
                {analyses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {new Date(a.created_at).toLocaleDateString()} — score {a.score} ({a.risk_category.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>
            {!evAnalysis && (
              <div>
                <label htmlFor="ev-score" className="label">Authenticity score <span className="font-normal text-ink-400">(optional)</span></label>
                <input
                  id="ev-score"
                  type="number"
                  min={0}
                  max={100}
                  className="input"
                  value={evScore}
                  onChange={(e) => setEvScore(e.target.value)}
                />
              </div>
            )}
            <div className={evAnalysis ? 'sm:col-span-2' : ''}>
              <label htmlFor="ev-summary" className="label">Summary</label>
              <input
                id="ev-summary"
                className="input"
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                maxLength={1000}
                placeholder="What does this evidence show?"
                required
              />
            </div>
          </div>
          <button type="submit" className="btn-secondary mt-4" disabled={evBusy || !mySkills.length}>
            <Plus className="h-4 w-4" /> {evBusy ? 'Saving…' : 'Add evidence'}
          </button>
          {!mySkills.length && <p className="mt-2 text-xs text-ink-500">Add a skill above before linking evidence.</p>}
        </form>
      </section>
    </div>
  );
}
