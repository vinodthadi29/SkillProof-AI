import { useEffect, useMemo, useState } from 'react';
import { Link, } from 'react-router-dom';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
  RadarChart, PolarGrid, PolarAngleAxis, Radar,
} from 'recharts';
import { FileSearch, Plus, TrendingUp, ShieldCheck, ChevronRight } from 'lucide-react';
import { fetchMyAnalyses, fetchAnalysisSignals } from '../lib/api';
import type { AnalysisRecord, AnalysisSignal, ComponentScores } from '../lib/types';
import { riskLabel, riskHex, scoreColor } from '../lib/types';
import { ScoreGauge, RiskBadge, StatCard, EmptyState, LoadingBlock, ErrorBlock } from '../components/ui';
import { useAuth } from '../lib/auth';

const COMPONENT_META: { key: keyof ComponentScores; label: string; desc: string }[] = [
  { key: 'resume', label: 'Resume Forensics', desc: 'AI-writing patterns, specificity, verifiable claims' },
  { key: 'semantic', label: 'Semantic Alignment', desc: 'Claims vs. deep-dive explanation consistency' },
  { key: 'github', label: 'Code Intelligence', desc: 'Public activity patterns vs. claimed skills' },
  { key: 'behavioral', label: 'Behavioral Signals', desc: 'Ownership language, process depth, style consistency' },
];

export function DashboardPage() {
  const { profile } = useAuth();
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [selectedSignals, setSelectedSignals] = useState<AnalysisSignal[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyAnalyses()
      .then((rows) => {
        setAnalyses(rows);
        if (rows[0]) selectAnalysis(rows[0].id);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectAnalysis(id: string) {
    setSelectedId(id);
    setSelectedSignals([]);
    try {
      const sig = await fetchAnalysisSignals(id);
      setSelectedSignals(sig);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load signals');
    }
  }

  const latest = analyses[0];
  const selected = useMemo(() => analyses.find((a) => a.id === selectedId), [analyses, selectedId]);

  const radarData = selected
    ? COMPONENT_META.map((m) => ({ component: m.label, score: selected.component_scores[m.key] ?? 0 }))
    : [];

  const historyData = [...analyses]
    .slice(0, 12)
    .reverse()
    .map((a) => ({
      date: new Date(a.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      score: a.score,
    }));

  const avgScore = analyses.length
    ? Math.round(analyses.reduce((s, a) => s + a.score, 0) / analyses.length)
    : 0;

  if (loading) return <LoadingBlock label="Loading your reports…" />;
  if (error) return <div className="mx-auto max-w-5xl px-4 py-10"><ErrorBlock message={error} /></div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">
            {profile?.role === 'admin' ? 'Admin overview' : 'Your skill proof'}
          </h1>
          <p className="mt-1 text-sm text-ink-500">
            Explainable authenticity reports for every verification run.
          </p>
        </div>
        <Link to="/onboard" className="btn-primary">
          <Plus className="h-4 w-4" /> New analysis
        </Link>
      </div>

      {analyses.length === 0 ? (
        <EmptyState
          icon={<FileSearch className="h-6 w-6" />}
          title="No analyses yet"
          body="Run your first verification to get an explainable Skill Authenticity Score."
        />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={<ShieldCheck className="h-5 w-5" />} label="Latest score" value={latest.score} sub={riskLabel(latest.risk_category)} />
            <StatCard icon={<TrendingUp className="h-5 w-5" />} label="Average score" value={avgScore} sub={`${analyses.length} runs`} accent="ink" />
            <StatCard icon={<FileSearch className="h-5 w-5" />} label="Total runs" value={analyses.length} accent="ink" />
            <StatCard
              icon={<TrendingUp className="h-5 w-5" />}
              label="Weakest component"
              value={
                COMPONENT_META.reduce((min, m) =>
                  (selected?.component_scores[m.key] ?? 100) < (selected?.component_scores[min.key] ?? 100) ? m : min
                ).label.split(' ')[0]
              }
              accent="amber"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Score + radar */}
            <div className="card flex flex-col items-center gap-6 p-6">
              {selected && (
                <>
                  <ScoreGauge score={selected.score} />
                  <RiskBadge risk={selected.risk_category} />
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart data={radarData} outerRadius="72%">
                        <PolarGrid stroke="#e2e8f0" />
                        <PolarAngleAxis dataKey="component" tick={{ fontSize: 10, fill: '#64748b' }} />
                        <Radar dataKey="score" stroke="#059669" fill="#059669" fillOpacity={0.25} />
                        <Tooltip formatter={(v) => [`${v}/100`, 'Score'] as [string, string]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </div>

            {/* History + component breakdown */}
            <div className="lg:col-span-2 space-y-6">
              {selected && (
                <div className="card p-6">
                  <h3 className="mb-4 font-display text-lg font-semibold text-ink-900">Component breakdown</h3>
                  <div className="space-y-4">
                    {COMPONENT_META.map((m) => {
                      const v = selected.component_scores[m.key] ?? 0;
                      return (
                        <div key={m.key}>
                          <div className="mb-1 flex items-baseline justify-between text-sm">
                            <span className="font-medium text-ink-800">{m.label}</span>
                            <span className={`font-semibold tabular-nums ${scoreColor(v)}`}>{v}</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100">
                            <div
                              className="h-full rounded-full bg-brand-500 transition-all duration-700"
                              style={{ width: `${v}%` }}
                            />
                          </div>
                          <p className="mt-1 text-xs text-ink-500">{m.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {historyData.length > 1 && (
                <div className="card p-6">
                  <h3 className="mb-4 font-display text-lg font-semibold text-ink-900">Score history</h3>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={historyData}>
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} />
                        <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="score" radius={[4, 4, 0, 0]}>
                          {historyData.map((d, i) => (
                            <Cell key={i} fill={riskHex(d.score >= 75 ? 'authentic' : d.score >= 55 ? 'likely_authentic' : d.score >= 40 ? 'uncertain' : 'high_risk')} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Past runs + signals */}
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <div className="card overflow-hidden">
              <h3 className="border-b border-ink-100 px-5 py-4 font-display text-base font-semibold text-ink-900">Past runs</h3>
              <ul className="divide-y divide-ink-100">
                {analyses.map((a) => (
                  <li key={a.id}>
                    <button
                      onClick={() => selectAnalysis(a.id)}
                      className={`flex w-full items-center justify-between px-5 py-3.5 text-left transition-colors hover:bg-ink-50 ${selectedId === a.id ? 'bg-brand-50/60' : ''}`}
                    >
                      <div className="min-w-0">
                        <span className={`font-display text-lg font-bold tabular-nums ${scoreColor(a.score)}`}>{a.score}</span>
                        <span className="ml-3 text-xs text-ink-500">
                          {new Date(a.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <RiskBadge risk={a.risk_category} />
                        <ChevronRight className="h-4 w-4 text-ink-300" />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-2">
              <h3 className="mb-3 font-display text-lg font-semibold text-ink-900">
                Why this score {selected && <span className="text-sm font-normal text-ink-400">— run of {new Date(selected.created_at).toLocaleString()}</span>}
              </h3>
              {selectedSignals.length === 0 ? (
                <LoadingBlock label="Loading signals…" />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {selectedSignals.map((s, i) => (
                    <SignalListItem key={`${s.component}-${s.signal_name}-${i}`} signal={s} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SignalListItem({ signal }: { signal: AnalysisSignal }) {
  return (
    <div className="rounded-lg border border-ink-200 bg-white p-4 transition-shadow hover:shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="truncate text-sm font-semibold text-ink-900">{signal.signal_name}</h4>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
            signal.impact > 0 ? 'bg-brand-50 text-brand-700' : signal.impact < 0 ? 'bg-rose-50 text-rose-700' : 'bg-ink-100 text-ink-600'
          }`}
        >
          {signal.impact > 0 ? '+' : ''}{Math.round(signal.impact * 100) / 100} pts
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-600">{signal.evidence}</p>
      <span className="mt-2 inline-block rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-500">
        {signal.component}
      </span>
    </div>
  );
}
