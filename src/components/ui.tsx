import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ShieldCheck, Bot, FileSearch, AlertTriangle, CheckCircle2, MinusCircle, XCircle, Info } from 'lucide-react';
import type { AnalysisSignal, AnalysisRecord } from '../lib/types';
import { riskLabel, riskColor } from '../lib/types';

/* ---------------- ScoreGauge ---------------- */
export function ScoreGauge({ score, size = 180 }: { score: number; size?: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const dur = 900;
    let raf: number;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(eased * score));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [score]);

  const radius = (size - 20) / 2;
  const circ = 2 * Math.PI * radius;
  const pct = display / 100;
  const color = score >= 75 ? '#059669' : score >= 55 ? '#34d399' : score >= 40 ? '#f59e0b' : '#e11d48';

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="#e2e8f0" strokeWidth={12} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={12}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          style={{ transition: 'stroke-dashoffset 0.1s linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-4xl font-bold text-ink-900" style={{ fontSize: size / 4 }}>
          {display}
        </span>
        <span className="text-xs font-medium uppercase tracking-wider text-ink-500">/ 100</span>
      </div>
    </div>
  );
}

/* ---------------- Severity icon ---------------- */
function severityIcon(sev: AnalysisSignal['severity']) {
  switch (sev) {
    case 'positive':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />;
    case 'critical':
      return <XCircle className="h-4 w-4 shrink-0 text-rose-600" />;
    default:
      return <MinusCircle className="h-4 w-4 shrink-0 text-ink-400" />;
  }
}

const severityBar: Record<AnalysisSignal['severity'], string> = {
  positive: 'bg-brand-500',
  neutral: 'bg-ink-300',
  warning: 'bg-amber-400',
  critical: 'bg-rose-500',
};

/* ---------------- SignalCard ---------------- */
export function SignalCard({ signal }: { signal: AnalysisSignal }) {
  return (
    <div className="flex gap-3 rounded-lg border border-ink-200 bg-white p-4 transition-shadow hover:shadow-card">
      {severityIcon(signal.severity)}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="truncate text-sm font-semibold text-ink-900">{signal.signal_name}</h4>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
              signal.impact > 0 ? 'bg-brand-50 text-brand-700' : signal.impact < 0 ? 'bg-rose-50 text-rose-700' : 'bg-ink-100 text-ink-600'
            }`}
          >
            {signal.impact > 0 ? '+' : ''}
            {signal.impact > 0 ? Math.round(signal.impact * 100) / 100 : Math.round(signal.impact * 100) / 100} pts
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-ink-600">{signal.evidence}</p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
          <div
            className={`h-full rounded-full ${severityBar[signal.severity]}`}
            style={{ width: `${Math.min(100, Math.max(4, Math.abs(signal.value) * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/* ---------------- StatCard ---------------- */
export function StatCard({
  icon,
  label,
  value,
  sub,
  accent = 'brand',
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  accent?: 'brand' | 'amber' | 'rose' | 'ink';
}) {
  const accents: Record<string, string> = {
    brand: 'bg-brand-50 text-brand-700',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    ink: 'bg-ink-100 text-ink-600',
  };
  return (
    <div className="card flex items-center gap-4 p-5">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${accents[accent]}`}>{icon}</div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
        <p className="font-display text-2xl font-bold text-ink-900">{value}</p>
        {sub && <p className="truncate text-xs text-ink-500">{sub}</p>}
      </div>
    </div>
  );
}

/* ---------------- StatusBadge ---------------- */

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    APPLIED: 'bg-ink-100 text-ink-700 border-ink-200',
    UNDER_REVIEW: 'bg-sky-50 text-sky-700 border-sky-200',
    SHORTLISTED: 'bg-brand-50 text-brand-700 border-brand-200',
    INTERVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
    OFFERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    HIRED: 'bg-brand-100 text-brand-800 border-brand-300',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
    WITHDRAWN: 'bg-ink-100 text-ink-500 border-ink-200',
    PUBLISHED: 'bg-brand-50 text-brand-700 border-brand-200',
    DRAFT: 'bg-ink-100 text-ink-600 border-ink-200',
    CLOSED: 'bg-amber-50 text-amber-700 border-amber-200',
    ARCHIVED: 'bg-ink-100 text-ink-500 border-ink-200',
    ANALYSIS: 'bg-brand-50 text-brand-700 border-brand-200',
    GITHUB: 'bg-sky-50 text-sky-700 border-sky-200',
    MANUAL: 'bg-ink-100 text-ink-600 border-ink-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        styles[status] ?? 'bg-ink-100 text-ink-600 border-ink-200'
      }`}
    >
      {status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
    </span>
  );
}

/* ---------------- RiskBadge ---------------- */
export function RiskBadge({ risk }: { risk: AnalysisRecord['risk_category'] }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${riskColor(risk)}`}>
      {riskLabel(risk)}
    </span>
  );
}

/* ---------------- Empty / info states ---------------- */
export function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-ink-100 text-ink-500">{icon}</div>
      <h3 className="font-display text-base font-semibold text-ink-900">{title}</h3>
      <p className="max-w-sm text-sm text-ink-500">{body}</p>
    </div>
  );
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm font-medium text-ink-500">
      <FileSearch className="h-4 w-4 animate-pulse" />
      {label}
    </div>
  );
}

export function ErrorBlock({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-ink-200 bg-ink-50 p-3 text-xs leading-relaxed text-ink-600">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
      <span>{children}</span>
    </div>
  );
}

/* ---------------- Logos ---------------- */
export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center rounded-lg bg-brand-600 text-white shadow-card ${className}`}>
      <ShieldCheck className="h-2/3 w-2/3" />
    </div>
  );
}

export function AiBadge({ text = 'AI flag' }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-600">
      <Bot className="h-3 w-3" /> {text}
    </span>
  );
}
