import { Link } from 'react-router-dom';
import {
  ShieldCheck, BrainCircuit, Github, FileText, BarChart3, Sparkles, ArrowRight, Bot,
} from 'lucide-react';
import { LogoMark, AiBadge } from '../components/ui';
import { useAuth } from '../lib/auth';

const FEATURES = [
  {
    icon: FileText,
    title: 'Resume forensics',
    body: 'Detects AI-generated phrasing, vague buzzword stacking and unverifiable claims section by section — with quoted evidence.',
  },
  {
    icon: BrainCircuit,
    title: 'Semantic alignment',
    body: 'Checks whether the skills you claim actually match how you explain your projects in depth.',
  },
  {
    icon: Github,
    title: 'Code intelligence',
    body: 'Analyzes public GitHub activity patterns — consistency, depth and timing — against claimed skills.',
  },
  {
    icon: Bot,
    title: 'Behavioral signals',
    body: 'Writing-style consistency, ownership language and process depth reveal genuine experience.',
  },
];

const STEPS = [
  { n: '01', title: 'Submit', body: 'Resume text, GitHub handle and a project deep-dive.' },
  { n: '02', title: 'Analyze', body: 'Four signal engines run in parallel and fuse into one score.' },
  { n: '03', title: 'Understand', body: 'Every point movement is explained with concrete evidence.' },
];

export function LandingPage() {
  const { session } = useAuth();

  return (
    <div className="min-h-screen bg-ink-950 text-white">
      {/* Nav */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-ink-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <LogoMark />
            <span className="font-display text-lg font-bold">SkillProof AI</span>
          </div>
          <div className="flex items-center gap-3">
            {session ? (
              <Link to="/dashboard" className="btn-primary !py-2">Open dashboard</Link>
            ) : (
              <>
                <Link to="/signin" className="rounded-lg px-4 py-2 text-sm font-semibold text-ink-200 transition-colors hover:text-white">Sign in</Link>
                <Link to="/signup" className="btn-primary !py-2">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-brand-600/20 blur-[120px]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-20 text-center sm:pt-28">
          <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-brand-300">
            <Sparkles className="h-3.5 w-3.5" />
            Explainable skill authenticity scoring
          </div>
          <h1 className="mx-auto max-w-3xl font-display text-4xl font-extrabold leading-tight sm:text-6xl">
            Fake expertise is easy to write.
            <span className="block bg-gradient-to-r from-brand-300 to-brand-500 bg-clip-text text-transparent">
              Hard to defend.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-300">
            SkillProof AI scores real skill authenticity from 0–100 by analyzing resumes, GitHub patterns, project
            explanations and behavioral signals — and shows you exactly why every point was assigned.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link to={session ? '/onboard' : '/signup'} className="btn-primary !px-6 !py-3 !text-base">
              {session ? 'Run an analysis' : 'Verify your skills'} <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/signin" className="rounded-lg border border-white/15 px-6 py-3 text-sm font-semibold text-ink-100 transition-colors hover:bg-white/5">
              I'm hiring — sign in
            </Link>
          </div>
          <div className="mx-auto mt-14 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
            {['4 signal engines', 'Evidence-quoted', 'SHAP-style attributions', '0–100 score'].map((s) => (
              <div key={s} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-ink-200">
                {s}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The problem */}
      <section className="border-t border-white/10 bg-ink-900/50 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-12 max-w-2xl">
            <h2 className="font-display text-3xl font-bold">The 2025 hiring problem</h2>
            <p className="mt-3 leading-relaxed text-ink-300">
              Generative tools make polished resumes, ghostwritten portfolios and AI-built GitHub repos trivially cheap.
              Traditional screening can't tell a real engineer from a well-prompted one — and bad hires cost months.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {[
              { icon: Bot, title: 'AI-written resumes pass keyword screens', body: 'Lexical filters reward exactly what generators produce.' },
              { icon: Github, title: 'Repository theatre', body: 'Burst-committed, template-driven repos mimic real activity.' },
              { icon: BrainCircuit, title: 'Rehearsed interview answers', body: 'Memorized explanations collapse under genuine follow-ups.' },
              { icon: BarChart3, title: 'No evidence, just claims', body: 'Candidates assert skills; nobody verifies depth of ownership.' },
            ].map((p) => (
              <div key={p.title} className="rounded-xl border border-white/10 bg-white/5 p-6">
                <p.icon className="h-6 w-6 text-rose-400" />
                <h3 className="mt-3 font-display text-lg font-semibold">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="font-display text-3xl font-bold">One score. Four independent engines.</h2>
          <p className="mt-3 max-w-2xl text-ink-300">
            Each engine produces its own sub-score. An ensemble fuses them into a final Skill Authenticity Score — and every engine explains itself.
          </p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border border-white/10 bg-white/5 p-6 transition-colors hover:border-brand-500/40">
                <f.icon className="h-6 w-6 text-brand-400" />
                <h3 className="mt-3 font-display text-lg font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{f.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-xl border border-white/10 p-6">
                <span className="font-display text-3xl font-extrabold text-brand-500/70">{s.n}</span>
                <h3 className="mt-2 font-display text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-ink-300">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Explainability strip */}
      <section className="border-y border-white/10 bg-brand-950/40 py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 md:flex-row">
          <div className="flex-1">
            <AiBadge text="Explainable AI" />
            <h2 className="mt-3 font-display text-3xl font-bold">No black boxes.</h2>
            <p className="mt-3 leading-relaxed text-ink-300">
              Every analysis ships with per-signal attributions: what moved the score, in which direction, and the exact
              evidence that triggered it — from suspicious resume sections to skills with zero corroborating depth.
            </p>
          </div>
          <div className="w-full max-w-sm rounded-xl border border-white/10 bg-ink-900 p-5 shadow-lift">
            {[
              { name: 'Ownership language', impact: '+6.2 pts', pos: true },
              { name: 'Buzzword stacking in Skills section', impact: '−4.8 pts', pos: false },
              { name: 'Commit cadence matches claims', impact: '+5.1 pts', pos: true },
              { name: 'Explanation lacks failure detail', impact: '−3.3 pts', pos: false },
            ].map((row) => (
              <div key={row.name} className="flex items-center justify-between border-b border-white/5 py-2.5 last:border-0">
                <span className="text-sm text-ink-200">{row.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.pos ? 'bg-brand-500/15 text-brand-300' : 'bg-rose-500/15 text-rose-300'}`}>
                  {row.impact}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 text-center">
        <div className="mx-auto max-w-2xl px-4">
          <ShieldCheck className="mx-auto h-10 w-10 text-brand-400" />
          <h2 className="mt-4 font-display text-3xl font-bold">Prove it. Or hire the ones who can.</h2>
          <p className="mt-3 text-ink-300">Create an account and run your first verification in under two minutes.</p>
          <Link to={session ? '/dashboard' : '/signup'} className="btn-primary mt-8 !px-6 !py-3 !text-base">
            {session ? 'Open dashboard' : 'Get started free'} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-sm text-ink-400">
        SkillProof AI — Real skill authenticity & fake expertise detection.
      </footer>
    </div>
  );
}
