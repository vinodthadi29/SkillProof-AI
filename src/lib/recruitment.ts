import { supabase } from './supabase';

export interface Job {
  id: string;
  created_by: string | null;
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
  updated_at: string;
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
  candidate_profile?: CandidateProfile | null;
  resume?: Resume | null;
  interviews?: Interview[];
  status_history?: StatusHistoryEntry[];
}

export interface StatusHistoryEntry {
  id: string;
  application_id: string;
  previous_status: string | null;
  new_status: string;
  note: string | null;
  changed_by: string | null;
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
  created_by: string | null;
  created_at: string;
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
  updated_at?: string;
}

export interface Resume {
  id: string;
  user_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  content_type: 'application/pdf' | 'text/plain';
  parsed_text: string | null;
  is_primary: boolean;
  created_at: string;
}

export interface Skill {
  id: string;
  name: string;
  category: string;
}

export interface CandidateSkill extends Skill {
  proficiency: number;
  candidate_skill_id: string;
}

export interface SkillEvidence {
  id: string;
  skill_id: string | null;
  analysis_id: string | null;
  evidence_type: 'ANALYSIS' | 'GITHUB' | 'MANUAL';
  authenticity_score: number | null;
  summary: string;
  created_at: string;
  skill?: { name: string } | null;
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

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'] as const;

/** Mirrors public.update_application_status so the UI only offers legal moves. */
export const ALLOWED_NEXT_STATUS: Record<string, string[]> = {
  APPLIED: ['UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED'],
  SHORTLISTED: ['INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED'],
  INTERVIEW: ['OFFERED', 'HIRED', 'REJECTED'],
  OFFERED: ['HIRED', 'REJECTED'],
  HIRED: ['REJECTED'],
  REJECTED: [],
  WITHDRAWN: [],
};

export const JOB_STATUS_TRANSITIONS: Record<Job['status'], Job['status'][]> = {
  DRAFT: ['PUBLISHED'],
  PUBLISHED: ['CLOSED'],
  CLOSED: ['ARCHIVED'],
  ARCHIVED: [],
};

export const WITHDRAWABLE_STATUSES = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED'];

export function statusLabel(s: string): string {
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function employmentLabel(s: string): string {
  return statusLabel(s);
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
    case 'PUBLISHED':
      return 'bg-brand-50 text-brand-700 border-brand-200';
    case 'DRAFT':
      return 'bg-ink-100 text-ink-600 border-ink-200';
    case 'CLOSED':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'ARCHIVED':
      return 'bg-ink-100 text-ink-500 border-ink-200';
    default:
      return 'bg-ink-100 text-ink-600 border-ink-200';
  }
}

function messageOf(error: { message?: string } | null): string {
  return error?.message ?? 'Unexpected error';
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

export async function fetchJobById(jobId: string): Promise<Job | null> {
  const { data, error } = await supabase.from('jobs').select('*').eq('id', jobId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Job) ?? null;
}

export async function fetchAllJobs(): Promise<Job[]> {
  const { data, error } = await supabase.from('jobs').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

export interface JobInput {
  title: string;
  company_name: string;
  description: string;
  location: string | null;
  employment_type: Job['employment_type'];
  salary_min: number | null;
  salary_max: number | null;
  requirements: string[];
}

function validateJobInput(input: JobInput) {
  const title = input.title.trim();
  if (title.length < 3 || title.length > 200) throw new Error('Title must be 3-200 characters.');
  const description = input.description.trim();
  if (description.length < 10 || description.length > 10000) throw new Error('Description must be 10-10000 characters.');
  if (input.salary_min !== null && input.salary_min < 0) throw new Error('Minimum salary cannot be negative.');
  if (input.salary_max !== null && input.salary_max < 0) throw new Error('Maximum salary cannot be negative.');
  if (input.salary_min !== null && input.salary_max !== null && input.salary_max < input.salary_min) {
    throw new Error('Maximum salary must be greater than or equal to the minimum.');
  }
  return {
    ...input,
    title,
    company_name: input.company_name.trim() || 'SkillProof AI',
    description,
    location: input.location?.trim() || null,
  };
}

export async function createJob(input: JobInput, publish: boolean): Promise<Job> {
  const payload = validateJobInput(input);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const { data, error } = await supabase
    .from('jobs')
    .insert({
      ...payload,
      status: 'DRAFT',
      created_by: auth.user.id,
    })
    .select('*')
    .single();
  if (error) throw new Error(messageOf(error));
  if (publish) {
    const { error: publishErr } = await supabase.from('jobs').update({ status: 'PUBLISHED' }).eq('id', data.id);
    if (publishErr) throw new Error(publishErr.message);
    const { data: published } = await supabase.from('jobs').select('*').eq('id', data.id).single();
    return published as Job;
  }
  return data as Job;
}

export async function updateJob(jobId: string, input: JobInput): Promise<void> {
  const payload = validateJobInput(input);
  const { error } = await supabase.from('jobs').update(payload).eq('id', jobId);
  if (error) throw new Error(messageOf(error));
}

export async function updateJobStatus(jobId: string, status: Job['status']): Promise<void> {
  const { error } = await supabase.from('jobs').update({ status }).eq('id', jobId);
  if (error) throw new Error(messageOf(error));
}

export async function deleteJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('jobs').delete().eq('id', jobId);
  if (error) throw new Error(messageOf(error));
}

/* ---------------- applications ---------------- */

export async function applyToJob(jobId: string, coverLetter: string, resumeId: string | null): Promise<string> {
  if (coverLetter.length > 5000) throw new Error('Cover letter must be at most 5000 characters.');
  const { data, error } = await supabase.rpc('apply_to_job', {
    p_job_id: jobId,
    p_cover_letter: coverLetter,
    p_resume_id: resumeId,
  });
  if (error) {
    if (error.message.includes('duplicate key') || error.message.includes('already exists')) {
      throw new Error('You have already applied to this job.');
    }
    if (error.message.includes('not open')) throw new Error('This job is no longer open for applications.');
    if (error.message.includes('Invalid resume')) throw new Error('Select one of your own uploaded resumes.');
    if (error.message.includes('Cover letter')) throw new Error('Cover letter must be at most 5000 characters.');
    throw new Error('Could not submit the application. Please try again.');
  }
  return data as string;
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

export async function fetchApplicationById(applicationId: string): Promise<Application | null> {
  const { data, error } = await supabase
    .from('applications')
    .select('*, job:jobs(*), candidate:profiles!applications_candidate_id_fkey(full_name, email), resume:resumes(*)')
    .eq('id', applicationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Application) ?? null;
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

export async function updateApplicationStatus(applicationId: string, newStatus: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('update_application_status', {
    p_application_id: applicationId,
    p_new_status: newStatus,
    p_note: note.trim() || null,
  });
  if (error) {
    if (error.message.includes('not permitted')) throw new Error('That status change is not allowed from the current stage.');
    if (error.message.includes('Not authorized')) throw new Error('Only admins can update application status.');
    if (error.message.includes('Note too long')) throw new Error('Note must be at most 5000 characters.');
    throw new Error('Status update failed. Please try again.');
  }
}

export async function withdrawApplication(applicationId: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_application', { p_application_id: applicationId });
  if (error) {
    if (error.message.includes('no longer')) throw new Error('This application can no longer be withdrawn.');
    if (error.message.includes('not found')) throw new Error('Application not found.');
    throw new Error('Withdrawal failed. Please try again.');
  }
}

export async function saveRecruiterNotes(
  applicationId: string,
  notes: string,
  authenticityScore: number | null
): Promise<void> {
  if (notes.length > 5000) throw new Error('Notes must be at most 5000 characters.');
  if (authenticityScore !== null && (authenticityScore < 0 || authenticityScore > 100 || !Number.isInteger(authenticityScore))) {
    throw new Error('Authenticity score must be a whole number between 0 and 100.');
  }
  const { error } = await supabase
    .from('applications')
    .update({ recruiter_notes: notes.trim() || null, authenticity_score: authenticityScore })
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
  if (!input.scheduled_at || Number.isNaN(new Date(input.scheduled_at).getTime())) {
    throw new Error('Pick a valid interview date and time.');
  }
  if (input.duration_minutes < 15 || input.duration_minutes > 480) {
    throw new Error('Duration must be between 15 and 480 minutes.');
  }
  if (input.notes && input.notes.length > 2000) throw new Error('Notes must be at most 2000 characters.');
  if (input.meeting_link && !/^https?:\/\//i.test(input.meeting_link)) {
    throw new Error('Meeting link must start with http:// or https://');
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const { error } = await supabase.from('interviews').insert({ ...input, created_by: auth.user.id });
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

export async function updateMyName(fullName: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const trimmed = fullName.trim();
  if (trimmed.length > 120) throw new Error('Name must be at most 120 characters.');
  const { error } = await supabase.from('profiles').update({ full_name: trimmed }).eq('id', auth.user.id);
  if (error) throw new Error('Could not save your name.');
}

export async function fetchMyCandidateProfile(): Promise<CandidateProfile | null> {
  const { data, error } = await supabase.from('candidate_profiles').select('*').maybeSingle();
  if (error) throw new Error(error.message);
  return (data as CandidateProfile) ?? null;
}

export async function fetchCandidateProfileByUser(userId: string): Promise<CandidateProfile | null> {
  const { data, error } = await supabase
    .from('candidate_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as CandidateProfile) ?? null;
}

export interface CandidateProfileInput {
  headline: string | null;
  phone: string | null;
  location: string | null;
  years_experience: number | null;
  desired_salary: number | null;
  bio: string | null;
  github_username: string | null;
}

export async function upsertMyCandidateProfile(input: CandidateProfileInput): Promise<void> {
  if (input.years_experience !== null && (input.years_experience < 0 || input.years_experience > 60)) {
    throw new Error('Years of experience must be between 0 and 60.');
  }
  if (input.desired_salary !== null && input.desired_salary < 0) {
    throw new Error('Desired salary cannot be negative.');
  }
  if (input.bio && input.bio.length > 2000) throw new Error('Bio must be at most 2000 characters.');
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const { error } = await supabase
    .from('candidate_profiles')
    .upsert({ user_id: auth.user.id, ...input }, { onConflict: 'user_id' });
  if (error) throw new Error('Could not save your profile.');
}

/* ---------------- skills & evidence ---------------- */

export async function fetchSkills(): Promise<Skill[]> {
  const { data, error } = await supabase.from('skills').select('id, name, category').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as Skill[];
}

export async function fetchMySkills(): Promise<CandidateSkill[]> {
  const { data, error } = await supabase
    .from('candidate_skills')
    .select('id, proficiency, skill:skills(id, name, category)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const r = row as unknown as { id: string; proficiency: number; skill: Skill };
    return { ...r.skill, proficiency: r.proficiency, candidate_skill_id: r.id };
  });
}

export async function addMySkill(skillId: string, proficiency: number): Promise<void> {
  if (proficiency < 1 || proficiency > 5) throw new Error('Proficiency must be between 1 and 5.');
  const { error } = await supabase.from('candidate_skills').insert({ skill_id: skillId, proficiency });
  if (error) {
    if (error.code === '23505') throw new Error('You already added that skill.');
    throw new Error('Could not add the skill.');
  }
}

export async function removeMySkill(candidateSkillId: string): Promise<void> {
  const { error } = await supabase.from('candidate_skills').delete().eq('id', candidateSkillId);
  if (error) throw new Error('Could not remove the skill.');
}

export async function fetchMyEvidence(): Promise<SkillEvidence[]> {
  const { data, error } = await supabase
    .from('skill_evidence')
    .select('*, skill:skills(name)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as SkillEvidence[];
}

export async function addEvidence(input: {
  skill_id: string | null;
  analysis_id: string | null;
  evidence_type: SkillEvidence['evidence_type'];
  authenticity_score: number | null;
  summary: string;
}): Promise<void> {
  const summary = input.summary.trim();
  if (summary.length < 5 || summary.length > 1000) throw new Error('Summary must be 5-1000 characters.');
  if (input.authenticity_score !== null && (input.authenticity_score < 0 || input.authenticity_score > 100)) {
    throw new Error('Authenticity score must be between 0 and 100.');
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const { error } = await supabase.from('skill_evidence').insert({ ...input, summary, user_id: auth.user.id });
  if (error) throw new Error('Could not save the evidence.');
}

export async function deleteEvidence(id: string): Promise<void> {
  const { error } = await supabase.from('skill_evidence').delete().eq('id', id);
  if (error) throw new Error('Could not remove the evidence.');
}

/* ---------------- notifications ---------------- */

export async function fetchMyNotifications(): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as Notification[];
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error('Could not update notification.');
}

export async function markAllNotificationsRead(): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', auth.user.id)
    .is('read_at', null);
  if (error) throw new Error('Could not update notifications.');
}

/* ---------------- saved jobs ---------------- */

export async function fetchSavedJobIds(): Promise<string[]> {
  const { data, error } = await supabase.from('saved_jobs').select('job_id');
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: { job_id: string }) => r.job_id);
}

export async function saveJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('saved_jobs').insert({ job_id: jobId });
  if (error && error.code !== '23505') throw new Error('Could not save the job.');
}

export async function unsaveJob(jobId: string): Promise<void> {
  const { error } = await supabase.from('saved_jobs').delete().eq('job_id', jobId);
  if (error) throw new Error('Could not remove the saved job.');
}

/* ---------------- resumes ---------------- */

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

function sanitizeFileName(name: string): string {
  return name.replace(/[^\w.-]+/g, '_').slice(0, 120) || 'resume.txt';
}

export async function uploadResume(file: File): Promise<void> {
  if (file.size === 0) throw new Error('That file is empty.');
  if (file.size > MAX_RESUME_BYTES) throw new Error('File must be 5 MB or smaller.');

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isText = file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt') || file.name.toLowerCase().endsWith('.md');
  if (!isPdf && !isText) throw new Error('Only PDF or plain-text files are accepted.');

  const bytes = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  let contentType: Resume['content_type'];
  let parsedText: string | null = null;

  if (isPdf) {
    // %PDF- magic number: reject renamed binaries pretending to be PDFs.
    const signature = String.fromCharCode(...bytes);
    if (signature !== '%PDF-') throw new Error('That file is not a valid PDF.');
    contentType = 'application/pdf';
  } else {
    if (bytes.includes(0)) throw new Error('That text file contains binary content.');
    contentType = 'text/plain';
    parsedText = (await file.text()).slice(0, 20000);
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');

  const path = `${auth.user.id}/${Date.now()}-${sanitizeFileName(file.name)}`;
  const { error: uploadErr } = await supabase.storage
    .from('resumes')
    .upload(path, file, { contentType, upsert: false });
  if (uploadErr) throw new Error('Upload failed. Please try again.');

  const { error: rowErr } = await supabase.from('resumes').insert({
    user_id: auth.user.id,
    file_path: path,
    file_name: file.name.slice(0, 255),
    file_size: file.size,
    content_type: contentType,
    parsed_text: parsedText,
  });
  if (rowErr) {
    await supabase.storage.from('resumes').remove([path]);
    throw new Error('Upload succeeded but the record could not be saved.');
  }
}

export async function fetchMyResumes(): Promise<Resume[]> {
  const { data, error } = await supabase.from('resumes').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Resume[];
}

export async function deleteResume(resume: Resume): Promise<void> {
  const { error } = await supabase.from('resumes').delete().eq('id', resume.id);
  if (error) throw new Error('Could not delete the resume.');
  await supabase.storage.from('resumes').remove([resume.file_path]);
}

export async function createResumeLink(filePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from('resumes').createSignedUrl(filePath, 60 * 10);
  if (error || !data?.signedUrl) throw new Error('Could not create a download link.');
  return data.signedUrl;
}
