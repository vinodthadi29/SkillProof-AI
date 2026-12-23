import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Github, MessageSquareText, ScanSearch, Upload } from 'lucide-react';
import { runAnalysis } from '../lib/api';
import type { AnalysisResult } from '../lib/types';
import { ScoreGauge, RiskBadge, SignalCard, ErrorBlock, InfoNote, LoadingBlock, AiBadge } from '../components/ui';

export function OnboardingPage() {
  const navigate = useNavigate();
  const [resumeText, setResumeText] = useState('');
  const [githubUsername, setGithubUsername] = useState('');
  const [explanation, setExplanation] = useState('');
  const [consent, setConsent] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    setFileLoading(true);
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        setFileError('PDF import needs a text layer. Please paste your resume text instead for best results.');
      } else {
        const text = await file.text();
        setResumeText(text.slice(0, 20000));
      }
    } catch {
      setFileError('Could not read that file. Please paste the text directly.');
    } finally {
      setFileLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setResult(null);
    try {
      const res = await runAnalysis({
        resume_text: resumeText,
        github_username: githubUsername.trim() || null,
        project_explanation: explanation,
        behavioral_consent: consent,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please try again.');
    } finally {
      setRunning(false);
    }
  }

  const inputReady =
    resumeText.trim().length >= 100 && explanation.trim().length >= 40;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-ink-900">Skill verification</h1>
        <p className="mt-1 text-sm text-ink-500">
          Submit your real materials. Our models produce an explainable Skill Authenticity Score in seconds.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Resume */}
        <div className="card p-6">
          <div className="mb-3 flex items-center gap-2">
            <FileText className="h-5 w-5 text-brand-600" />
            <h2 className="font-display text-lg font-semibold text-ink-900">Resume text</h2>
          </div>
          <label className="btn-secondary cursor-pointer">
            <Upload className="h-4 w-4" />
            {fileLoading ? 'Reading…' : 'Upload .txt / .md export'}
            <input type="file" accept=".txt,.md,text/plain" className="hidden" onChange={handleFile} />
          </label>
          <textarea
            className="input mt-3 min-h-[220px] font-mono text-xs leading-relaxed"
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder="Paste your full resume text here — experience bullets, skills section, projects. Minimum 100 characters."
            required
          />
          <div className="mt-2 flex items-center justify-between text-xs text-ink-500">
            <span>{resumeText.trim().length} characters</span>
            {resumeText.trim().length < 100 && <span>Minimum 100 characters</span>}
          </div>
          {fileError && <div className="mt-3"><ErrorBlock message={fileError} /></div>}
        </div>

        {/* GitHub */}
        <div className="card p-6">
          <div className="mb-3 flex items-center gap-2">
            <Github className="h-5 w-5 text-brand-600" />
            <h2 className="font-display text-lg font-semibold text-ink-900">GitHub username <span className="text-sm font-normal text-ink-400">(optional)</span></h2>
          </div>
          <input
            className="input"
            value={githubUsername}
            onChange={(e) => setGithubUsername(e.target.value)}
            placeholder="octocat"
          />
          <div className="mt-3">
            <InfoNote>
              We analyze public activity patterns (commit timing, streaks, repository depth) to check that claimed
              skills match real, sustained engineering behavior. Private repos are never accessed.
            </InfoNote>
          </div>
        </div>

        {/* Project explanation */}
        <div className="card p-6">
          <div className="mb-3 flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-brand-600" />
            <h2 className="font-display text-lg font-semibold text-ink-900">Project deep-dive</h2>
          </div>
          <textarea
            className="input min-h-[160px] leading-relaxed"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Describe one project you claim on your resume: the problem, your specific technical decisions, tradeoffs, what broke, and how you fixed it. As if defending it in an interview. Minimum 40 characters."
            required
          />
          <div className="mt-2 flex items-center justify-between text-xs text-ink-500">
            <span>{explanation.trim().length} characters</span>
            {explanation.trim().length < 40 && <span>Minimum 40 characters</span>}
          </div>
        </div>

        {/* Consent */}
        <div className="card p-6">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span className="text-sm leading-relaxed text-ink-700">
              I consent to behavioral signal analysis (writing-style consistency and response-pattern checks) on the
              text I submit. I confirm this material represents my own work.
            </span>
          </label>
        </div>

        {error && <ErrorBlock message={error} />}

        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={running || !inputReady}>
          <ScanSearch className="h-4 w-4" />
          {running ? 'Analyzing…' : 'Run authenticity analysis'}
        </button>
      </form>

      {running && <div className="mt-8"><LoadingBlock label="Running multi-signal inference — resume forensics, semantic alignment, activity patterns…" /></div>}

      {result && (
        <div className="mt-10 space-y-6">
          <div className="card flex flex-col items-center gap-6 p-8 sm:flex-row sm:items-center sm:gap-10">
            <ScoreGauge score={result.score} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl font-bold text-ink-900">Skill Authenticity Score</h2>
                <RiskBadge risk={result.risk_category} />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">{result.summary}</p>
              <p className="mt-3 text-xs text-ink-400">Model {result.model_version}</p>
              <button className="btn-secondary mt-4" onClick={() => navigate('/dashboard')}>
                View in dashboard
              </button>
            </div>
          </div>

          <div>
            <h3 className="mb-3 font-display text-lg font-semibold text-ink-900">Why this score</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {result.signals.map((s, i) => (
                <SignalCard key={i} signal={s} />
              ))}
            </div>
          </div>

          {result.signals.some((s) => s.severity === 'critical' || s.severity === 'warning') && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <div className="mb-1 flex items-center gap-2 font-semibold">
                <AiBadge text="AI-detected risk" />
              </div>
              Warnings above are specific, quotable findings from the models — not generic advice. Fix them and your
              score is re-computed on the next run.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
