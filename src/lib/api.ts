import axios from 'axios';
import { supabase } from './supabase';
import type { AnalysisResult, InferInput, AdminStats, AnalysisRecord, AnalysisSignal } from './types';

const api = axios.create({ baseURL: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1` });

api.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  config.headers.Authorization = `Bearer ${data.session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}`;
  return config;
});

function unwrapError(err: unknown): never {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { error?: string } | undefined)?.error;
    throw new Error(msg || `Request failed (${err.response?.status ?? 'network'})`);
  }
  throw err;
}

export async function runAnalysis(input: InferInput): Promise<AnalysisResult> {
  try {
    const res = await api.post('/ml-infer', input);
    return res.data as AnalysisResult;
  } catch (err) {
    unwrapError(err);
  }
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

export async function fetchAdminStats(): Promise<AdminStats> {
  try {
    const res = await api.get('/admin-stats');
    return res.data as AdminStats;
  } catch (err) {
    unwrapError(err);
  }
}

export async function fetchUsers() {
  const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as (import('./supabase').Profile & { tenant_id: string | null })[];
}

export async function setUserRole(userId: string, role: 'candidate' | 'admin') {
  try {
    await api.post('/admin-set-role', { user_id: userId, role });
  } catch (err) {
    unwrapError(err);
  }
}
