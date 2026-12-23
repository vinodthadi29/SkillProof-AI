import { supabase } from './supabase';
import type { AnalysisResult, InferInput, AdminStats, AnalysisRecord, AnalysisSignal } from './types';

/*
 * Every privileged operation is a Postgres RPC (SECURITY DEFINER with its own
 * authorization checks) or a table query constrained by Row Level Security.
 * No service-role key ever reaches the browser.
 */

export async function runAnalysis(input: InferInput): Promise<AnalysisResult> {
  const { data, error } = await supabase.rpc('run_analysis', {
    p_resume_text: input.resume_text,
    p_github_username: input.github_username,
    p_project_explanation: input.project_explanation,
    p_behavioral_consent: input.behavioral_consent,
  });
  if (error) throw new Error(error.message || 'Analysis failed. Please try again.');
  return data as AnalysisResult;
}

export async function fetchMyAnalyses(): Promise<AnalysisRecord[]> {
  const { data, error } = await supabase
    .from('analyses')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as AnalysisRecord[];
}

export async function fetchAnalysisSignals(analysisId: string): Promise<AnalysisSignal[]> {
  const { data, error } = await supabase
    .from('analysis_signals')
    .select('*')
    .eq('analysis_id', analysisId)
    .order('impact', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AnalysisSignal[];
}

export async function fetchAnalysisById(analysisId: string): Promise<AnalysisRecord | null> {
  const { data, error } = await supabase
    .from('analyses')
    .select('*')
    .eq('id', analysisId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as AnalysisRecord) ?? null;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const { data, error } = await supabase.rpc('admin_stats');
  if (error) throw new Error(error.message);
  return data as AdminStats;
}

export async function fetchUsers() {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as (import('./supabase').Profile & { tenant_id: string | null })[];
}

export async function setUserRole(userId: string, role: 'candidate' | 'admin') {
  const { error } = await supabase.rpc('admin_set_role', { p_user_id: userId, p_role: role });
  if (error) throw new Error(error.message || 'Role change failed');
}
