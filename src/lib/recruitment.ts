import { supabase } from './supabase';

export interface Job {
  id: string;
  title: string;
  company_name: string;
  description: string;
  location: string | null;
  employment_type: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP';
  salary_min: number | null;
  salary_max: number | null;
  requirements: string[];
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED';
  created_at: string;
  published_at: string | null;
  closed_at: string | null;
}

export interface Application {
  id: string;
  candidate_id: string;
  job_id: string;
  cover_letter: string;
  resume_id: string | null;
  status:
    | 'APPLIED'
    | 'UNDER_REVIEW'
    | 'SHORTLISTED'
    | 'INTERVIEW'
    | 'OFFERED'
    | 'HIRED'
    | 'REJECTED'
    | 'WITHDRAWN';
  authenticity_score: number | null;
  recruiter_notes: string | null;
  applied_at: string;
  updated_at: string;
  job?: Job;
  candidate?: { full_name: string | null; email: string };
  interviews?: Interview[];
  status_history?: StatusHistoryEntry[];
}

export interface StatusHistoryEntry {
  id: string;
  application_id: string;
  previous_status: string | null;
  new_status: string;
  note: string | null;
  created_at: string;
}

export interface Interview {
  id: string;
  application_id: string;
  scheduled_at: string;
  duration_minutes: number;
  mode: 'VIDEO' | 'PHONE' | 'ONSITE';
  meeting_link: string | null;
  notes: string | null;
}

export interface CandidateProfile {
  id: string;
  user_id: string;
  headline: string | null;
  phone: string | null;
  location: string | null;
  years_experience: number | null;
  desired_salary: number | null;
  bio: string | null;
  github_username: string | null;
}

export interface Notification {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export const APPLICATION_STATUSES = [
  'APPLIED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFERED',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export function statusLabel(s: string): string {
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusBadgeClass(s: string): string {
  switch (s) {
    case 'APPLIED':
      return 'bg-ink-100 text-ink-700 border-ink-200';
    case 'UNDER_REVIEW':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'SHORTLISTED':
      return 'bg-brand-50 text-brand-700 border-brand-200';
    case 'INTERVIEW':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'OFFERED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'HIRED':
      return 'bg-brand-100 text-brand-800 border-brand-300';
    case 'REJECTED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'WITHDRAWN':
      return 'bg-ink-100 text-ink-500 border-ink-200';
    default:
      return 'bg-ink-100 text-ink-600 border-ink-200';
  }
}

/* ---------------- jobs ---------------- */

export async function fetchPublishedJobs(): Promise<Job[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .eq('status', 'PUBLISHED')
    .order('published_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

export async function fetchAllJobs(): Promise<Job[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

export async function createJob(input: {
  title: string;
  description: string;
  location: string | null;
  employment_type: Job['employment_type'];
  salary_min: number | null;
  salary_max: number | null;
  requirements: string[];
  publish: boolean;
}): Promise<Job> {
  const { data: profile } = await supabase.from('profiles').select('id').maybeSingle();
  const { data, error } = await supabase
    .from('jobs')
    .insert({
      title: input.title,
      description: input.description,
      location: input.location,
      employment_type: input.employment_type,
      salary_min: input.salary_min,
      salary_max: input.salary_max,
      requirements: input.requirements,
      status: input.publish ? 'PUBLISHED' : 'DRAFT',
      created_by: profile?.id ?? null,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Job;
}

export async function updateJobStatus(jobId: string, status: Job['status']): Promise<void> {
  const { error } = await supabase.from('jobs').update({ status }).eq('id', jobId);
  if (error) throw new Error(error.message);
}

export async function deleteJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('jobs').delete().eq('id', jobId);
  if (error) throw new Error(error.message);
}

/* ---------------- applications ---------------- */

export async function applyToJob(jobId: string, coverLetter: string, resumeId: string | null): Promise<void> {
  const { error } = await supabase.rpc('apply_to_job', {
    p_job_id: jobId,
    p_cover_letter: coverLetter,
    p_resume_id: resumeId,
  });
  if (error) {
    if (error.message.includes('duplicate key') || error.message.includes('already applied')) {
      throw new Error('You have already applied to this job.');
    }
    if (error.message.includes('not open')) throw new Error('This job is no longer open for applications.');
    throw new Error('Could not submit the application. Please try again.');
  }
}

export async function fetchMyApplications(): Promise<Application[]> {
  const { data, error } = await supabase
    .from('applications')
    .select('*, job:jobs(*)')
    .order('applied_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Application[];
}

export async function fetchAllApplications(): Promise<Application[]> {
  const { data, error } = await supabase
    .from('applications')
    .select('*, job:jobs(*), candidate:profiles!applications_candidate_id_fkey(full_name, email)')
    .order('applied_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Application[];
}

export async function fetchApplicationHistory(applicationId: string): Promise<StatusHistoryEntry[]> {
  const { data, error } = await supabase
    .from('application_status_history')
    .select('*')
    .eq('application_id', applicationId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as StatusHistoryEntry[];
}

export async function updateApplicationStatus(
  applicationId: string,
  newStatus: string,
  note: string
): Promise<void> {
  const { error } = await supabase.rpc('update_application_status', {
    p_application_id: applicationId,
    p_new_status: newStatus,
    p_note: note || null,
  });
  if (error) {
    if (error.message.includes('not permitted')) throw new Error('That status change is not allowed from the current stage.');
    if (error.message.includes('Not authorized')) throw new Error('Only admins can update application status.');
    throw new Error('Status update failed. Please try again.');
  }
}

export async function withdrawApplication(applicationId: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_application', { p_application_id: applicationId });
  if (error) {
    if (error.message.includes('no longer')) throw new Error('This application can no longer be withdrawn.');
    throw new Error('Withdrawal failed. Please try again.');
  }
}

export async function saveRecruiterNotes(applicationId: string, notes: string): Promise<void> {
  const { error } = await supabase
    .from('applications')
    .update({ recruiter_notes: notes || null })
    .eq('id', applicationId);
  if (error) throw new Error('Could not save notes.');
}

/* ---------------- interviews ---------------- */

export async function scheduleInterview(input: {
  application_id: string;
  scheduled_at: string;
  duration_minutes: number;
  mode: Interview['mode'];
  meeting_link: string | null;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from('interviews').insert(input);
  if (error) throw new Error('Could not schedule the interview.');
}

export async function fetchInterviews(applicationIds: string[]): Promise<Interview[]> {
  if (applicationIds.length === 0) return [];
  const { data, error } = await supabase
    .from('interviews')
    .select('*')
    .in('application_id', applicationIds)
    .order('scheduled_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Interview[];
}

/* ---------------- profile ---------------- */

export async function fetchMyCandidateProfile(): Promise<CandidateProfile | null> {
  const { data, error } = await supabase
    .from('candidate_profiles')
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as CandidateProfile) ?? null;
}

export async function upsertMyCandidateProfile(input: {
  headline: string | null;
  phone: string | null;
  location: string | null;
  years_experience: number | null;
  desired_salary: number | null;
  bio: string | null;
  github_username: string | null;
}): Promise<void> {
  const { data: profile } = await supabase.from('profiles').select('id').maybeSingle();
  if (!profile) throw new Error('Not signed in');
  const { error } = await supabase
    .from('candidate_profiles')
    .upsert({ user_id: profile.id, ...input }, { onConflict: 'user_id' });
  if (error) throw new Error('Could not save your profile.');
}

/* ---------------- notifications ---------------- */

export async function fetchMyNotifications(): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return (data ?? []) as Notification[];
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error('Could not update notification.');
}

/* ---------------- saved jobs ---------------- */

export async function fetchSavedJobIds(): Promise<string[]> {
  const { data, error } = await supabase.from('saved_jobs').select('job_id');
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: { job_id: string }) => r.job_id);
}

export async function saveJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('saved_jobs').insert({ job_id: jobId });
  if (error && !error.message.includes('duplicate')) throw new Error('Could not save the job.');
}

export async function unsaveJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('saved_jobs').delete().eq('job_id', jobId);
  if (error) throw new Error('Could not remove the saved job.');
}

/* ---------------- resumes ---------------- */

export async function uploadResume(file: File, parsedText: string | null): Promise<void> {
  if (file.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller.');
  if (!['application/pdf', 'text/plain'].includes(file.type) && !file.name.toLowerCase().endsWith('.txt')) {
    throw new Error('Only PDF or plain-text files are accepted.');
  }
  const { data: profile } = await supabase.from('profiles').select('id').maybeSingle();
  if (!profile) throw new Error('Not signed in');
  const path = `${profile.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, '_')}`;
  const { error: uploadErr } = await supabase.storage
    .from('resumes')
    .upload(path, file, { contentType: file.type || 'text/plain' });
  if (uploadErr) throw new Error('Upload failed. Please try again.');
  const { error: rowErr } = await supabase.from('resumes').insert({
    file_path: path,
    file_name: file.name.slice(0, 255),
    file_size: file.size,
    content_type: file.type === 'application/pdf' ? 'application/pdf' : 'text/plain',
    parsed_text: parsedText,
  });
  if (rowErr) throw new Error('Upload succeeded but the record could not be saved.');
}

export async function fetchMyResumes(): Promise<{ id: string; file_name: string; created_at: string }[]> {
  const { data, error } = await supabase
    .from('resumes')
    .select('id, file_name, created_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}
