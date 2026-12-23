export interface AnalysisSignal {
  component: 'resume' | 'semantic' | 'github' | 'behavioral';
  signal_name: string;
  value: number;
  impact: number;
  evidence: string;
  severity: 'positive' | 'neutral' | 'warning' | 'critical';
}

export interface ComponentScores {
  resume: number;
  semantic: number;
  github: number;
  behavioral: number;
}

export interface AnalysisRecord {
  id: string;
  user_id: string;
  created_at: string;
  score: number;
  risk_category: 'authentic' | 'likely_authentic' | 'uncertain' | 'high_risk';
  component_scores: ComponentScores;
  model_version: string;
  github_username: string | null;
  behavioral_consent: boolean;
  resume_text: string;
  project_explanation: string;
}

export interface AnalysisResult {
  score: number;
  risk_category: AnalysisRecord['risk_category'];
  component_scores: ComponentScores;
  signals: AnalysisSignal[];
  model_version: string;
  summary: string;
}

export interface InferInput {
  resume_text: string;
  github_username: string | null;
  project_explanation: string;
  behavioral_consent: boolean;
}

export interface AdminStats {
  total_users: number;
  total_admins: number;
  total_analyses: number;
  avg_score: number;
  risk_distribution: Record<AnalysisRecord['risk_category'], number>;
  daily_analyses: { date: string; count: number; avg_score: number }[];
  recent_analyses: AnalysisRecord[];
  recent_logs: { id: string; action: string; created_at: string; details: Record<string, unknown> }[];
  jobs_by_status: Partial<Record<'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED', number>>;
  applications_by_status: Record<string, number>;
  total_jobs: number;
  published_jobs: number;
  total_applications: number;
  upcoming_interviews: number;
  hired_count: number;
}

export function riskLabel(risk: AnalysisRecord['risk_category']): string {
  switch (risk) {
    case 'authentic':
      return 'Authentic';
    case 'likely_authentic':
      return 'Likely Authentic';
    case 'uncertain':
      return 'Uncertain';
    case 'high_risk':
      return 'High Risk';
  }
}

export function riskColor(risk: AnalysisRecord['risk_category']): string {
  switch (risk) {
    case 'authentic':
      return 'bg-brand-100 text-brand-800 border-brand-200';
    case 'likely_authentic':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'uncertain':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'high_risk':
      return 'bg-rose-50 text-rose-700 border-rose-200';
  }
}

export function riskHex(risk: AnalysisRecord['risk_category']): string {
  switch (risk) {
    case 'authentic':
      return '#059669';
    case 'likely_authentic':
      return '#34d399';
    case 'uncertain':
      return '#f59e0b';
    case 'high_risk':
      return '#e11d48';
  }
}

export function scoreColor(score: number): string {
  if (score >= 75) return 'text-brand-600';
  if (score >= 55) return 'text-emerald-500';
  if (score >= 40) return 'text-amber-500';
  return 'text-rose-600';
}
