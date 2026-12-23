#!/usr/bin/env node
/*
 * End-to-end authorization + integrity checks against the live Supabase
 * project, using only the public anon key and real signed-in sessions —
 * exactly what a browser attacker would have.
 *
 * Requires the seed data (node scripts/seed.mjs) to be present.
 * Usage: node scripts/verify-security.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env.development.local');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  console.error('Missing SUPABASE_URL / SUPABASE_ANON_KEY');
  process.exit(1);
}

const ADMIN = { email: 'admin@skillproof.test', password: 'AdminPass123!' };
const CAND_A = { email: 'candidate.a@skillproof.test', password: 'CandidatePass123!' };
const CAND_B = { email: 'candidate.b@skillproof.test', password: 'CandidatePass123!' };
const CAND_C = { email: 'candidate.c@skillproof.test', password: 'CandidatePass123!' };

const results = [];
let failed = 0;

function check(name, condition, detail = '') {
  results.push({ name, ok: !!condition, detail });
  if (!condition) failed += 1;
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition || !detail ? '' : ` — ${detail}`}`);
}

function anonymousClient() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signIn(account) {
  const client = anonymousClient();
  const { error } = await client.auth.signInWithPassword(account);
  if (error) throw new Error(`sign in failed for ${account.email}: ${error.message}`);
  return client;
}

async function userId(client) {
  const { data } = await client.auth.getUser();
  return data.user.id;
}

async function main() {
  const anon = anonymousClient();
  const admin = await signIn(ADMIN);
  const candA = await signIn(CAND_A);
  const candB = await signIn(CAND_B);
  const candC = await signIn(CAND_C);
  const adminId = await userId(admin);
  const aId = await userId(candA);
  const bId = await userId(candB);

  // Lookup shared fixtures through the admin session.
  const { data: jobs } = await admin.from('jobs').select('id, title, status');
  const publishedJob = jobs.find((j) => j.status === 'PUBLISHED' && j.title === 'Full Stack Developer');
  const draftJob = jobs.find((j) => j.status === 'DRAFT');
  const closedJob = jobs.find((j) => j.status === 'CLOSED');
  if (!publishedJob || !draftJob || !closedJob) throw new Error('Seed data missing; run node scripts/seed.mjs first');

  const { data: cIdRow } = await candC.auth.getUser();
  const cId = cIdRow.user.id;
  const { data: resumeB } = await admin.from('resumes').select('id, file_path').eq('user_id', bId).limit(1).maybeSingle();

  // ---------- 1. Unauthenticated visitor ----------
  const anonJobs = await anon.from('jobs').select('id');
  check('anonymous cannot read jobs', (anonJobs.data ?? []).length === 0, anonJobs.error?.message);
  const anonProfiles = await anon.from('profiles').select('id, email');
  check('anonymous cannot read profiles', (anonProfiles.data ?? []).length === 0, anonProfiles.error?.message);
  const anonApps = await anon.from('applications').select('id');
  check('anonymous cannot read applications', (anonApps.data ?? []).length === 0, anonApps.error?.message);
  const anonStats = await anon.rpc('admin_stats');
  check('anonymous cannot call admin_stats', !!anonStats.error, anonStats.data ? 'returned data' : '');
  const anonAnalysis = await anon.rpc('run_analysis', {
    p_resume_text: 'x'.repeat(200), p_github_username: null, p_project_explanation: 'y'.repeat(80), p_behavioral_consent: false,
  });
  check('anonymous cannot run analysis RPC', !!anonAnalysis.error);
  const anonInsert = await anon.from('jobs').insert({ title: 'anon job', description: 'should never exist in the database' });
  check('anonymous cannot insert jobs', !!anonInsert.error);
  if (resumeB?.file_path) {
    const anonLink = await anon.storage.from('resumes').createSignedUrl(resumeB.file_path, 60);
    check('anonymous cannot sign resume URLs', !!anonLink.error || !anonLink.data?.signedUrl);
  }

  // ---------- 2. Candidate cannot access admin capabilities ----------
  const candStats = await candA.rpc('admin_stats');
  check('candidate cannot call admin_stats', !!candStats.error, candStats.error ? '' : 'returned data');
  const candRole = await candA.rpc('admin_set_role', { p_user_id: bId, p_role: 'admin' });
  check('candidate cannot change roles via RPC', !!candRole.error);
  const candDirectRole = await candA.from('profiles').update({ role: 'admin' }).eq('id', aId);
  check('candidate cannot self-promote via table update', !!candDirectRole.error);
  const candInsertJob = await candA.from('jobs').insert({ title: 'candidate job', description: 'should never exist in the database' });
  check('candidate cannot insert jobs', !!candInsertJob.error);
  const candAllProfiles = await candA.from('profiles').select('id');
  check('candidate sees only their own profile row', (candAllProfiles.data ?? []).length === 1 && candAllProfiles.data[0].id === aId);
  const candDraft = await candA.from('jobs').select('id').eq('id', draftJob.id);
  check('candidate cannot see draft jobs', (candDraft.data ?? []).length === 0);
  const { data: ownApps } = await candA.from('applications').select('id, status').limit(1);
  const ownApp = ownApps?.[0];
  const candStatusUpdate = await candA.from('applications').update({ status: 'HIRED' }).eq('id', ownApp.id);
  check('candidate cannot update application status directly', !!candStatusUpdate.error);
  const candStatusRpc = await candA.rpc('update_application_status', { p_application_id: ownApp.id, p_new_status: 'HIRED', p_note: null });
  check('candidate cannot call update_application_status', !!candStatusRpc.error);
  const candAudit = await candA.from('audit_logs').select('id').limit(5);
  check('candidate cannot read audit logs', (candAudit.data ?? []).length === 0, candAudit.error?.message);

  // ---------- 3. Candidate A cannot access candidate B ----------
  const aApps = await candA.from('applications').select('id, candidate_id');
  check('candidate A sees only their own applications', (aApps.data ?? []).length > 0 && aApps.data.every((r) => r.candidate_id === aId));
  const aProfiles = await candA.from('candidate_profiles').select('user_id');
  check('candidate A sees only their own candidate profile', (aProfiles.data ?? []).every((r) => r.user_id === aId));
  const aResumes = await candA.from('resumes').select('user_id');
  check('candidate A sees only their own resumes', (aResumes.data ?? []).every((r) => r.user_id === aId));
  const aNotifs = await candA.from('notifications').select('user_id');
  check('candidate A sees only their own notifications', (aNotifs.data ?? []).every((r) => r.user_id === aId));
  const aOtherApps = await candA.from('applications').select('id').eq('candidate_id', bId);
  check('candidate A cannot read candidate B application by id', (aOtherApps.data ?? []).length === 0);
  await candA.from('applications').update({ recruiter_notes: 'injected by candidate' }).eq('id', ownApp.id);
  const { data: notesAfter } = await candA.from('applications').select('recruiter_notes').eq('id', ownApp.id).single();
  check('candidate cannot write recruiter notes', notesAfter?.recruiter_notes !== 'injected by candidate', `value is ${JSON.stringify(notesAfter?.recruiter_notes)}`);
  if (resumeB?.file_path) {
    const crossLink = await candA.storage.from('resumes').createSignedUrl(resumeB.file_path, 60);
    check('candidate A cannot sign candidate B resume URL', !!crossLink.error || !crossLink.data?.signedUrl);
    const crossDownload = await candA.storage.from('resumes').download(resumeB.file_path);
    check('candidate A cannot download candidate B resume', !!crossDownload.error);
  }

  // ---------- 4. Duplicate / invalid applications ----------
  const duplicate = await candA.rpc('apply_to_job', { p_job_id: publishedJob.id, p_cover_letter: 'again', p_resume_id: null });
  check('duplicate application is rejected', !!duplicate.error, duplicate.error?.message);
  const closedApply = await candA.rpc('apply_to_job', { p_job_id: closedJob.id, p_cover_letter: 'closed', p_resume_id: null });
  check('application to closed job is rejected', !!closedApply.error);
  const draftApply = await candA.rpc('apply_to_job', { p_job_id: draftJob.id, p_cover_letter: 'draft', p_resume_id: null });
  check('application to draft job is rejected', !!draftApply.error);
  const badResume = await candA.rpc('apply_to_job', { p_job_id: publishedJob.id, p_cover_letter: 'x', p_resume_id: '00000000-0000-0000-0000-000000000000' });
  check('application with unknown resume is rejected', !!badResume.error);
  if (resumeB?.id) {
    const stolenResume = await candC.rpc('apply_to_job', {
      p_job_id: publishedJob.id, p_cover_letter: 'trying another candidate resume', p_resume_id: resumeB.id,
    });
    check('candidate cannot attach another candidate resume', !!stolenResume.error && /Invalid resume/i.test(stolenResume.error.message), stolenResume.error?.message);
  }

  // ---------- 5. Admin authorized recruitment operations ----------
  const adminStats = await admin.rpc('admin_stats');
  check('admin can call admin_stats', !adminStats.error && typeof adminStats.data === 'object' && adminStats.data.total_users >= 4);

  // Temporary job + application so every run is self-contained and repeatable.
  const created = await admin
    .from('jobs')
    .insert({ title: 'Verification temp job', description: 'Temporary job created by the authorization verification script.', created_by: adminId })
    .select('id, status')
    .single();
  check('admin can create a draft job', !created.error && created.data?.status === 'DRAFT', created.error?.message);

  if (created.data) {
    const tempJobId = created.data.id;
    const badJump = await admin.from('jobs').update({ status: 'CLOSED' }).eq('id', tempJobId);
    check('invalid job lifecycle jump is rejected', !!badJump.error);
    const publish = await admin.from('jobs').update({ status: 'PUBLISHED' }).eq('id', tempJobId);
    check('admin can publish a job', !publish.error, publish.error?.message);

    const tempApply = await candC.rpc('apply_to_job', {
      p_job_id: tempJobId, p_cover_letter: 'Verification run application.', p_resume_id: null,
    });
    check('candidate can apply to a published job', !tempApply.error, tempApply.error?.message);
    const tempAppId = tempApply.data;

    if (tempAppId) {
      const duplicateTemp = await candC.rpc('apply_to_job', { p_job_id: tempJobId, p_cover_letter: 'again', p_resume_id: null });
      check('duplicate application is rejected by the unique constraint', !!duplicateTemp.error);

      const adminMove = await admin.rpc('update_application_status', {
        p_application_id: tempAppId, p_new_status: 'UNDER_REVIEW', p_note: 'Verification run: moved to review',
      });
      check('admin can move application stage', !adminMove.error, adminMove.error?.message);
      const { data: movedRow } = await admin.from('applications').select('status, updated_at').eq('id', tempAppId).single();
      check('stage change persisted', movedRow?.status === 'UNDER_REVIEW');
      const { data: histRows } = await admin
        .from('application_status_history')
        .select('new_status, note')
        .eq('application_id', tempAppId)
        .order('created_at', { ascending: false })
        .limit(1);
      check('stage history row written', histRows?.[0]?.new_status === 'UNDER_REVIEW' && histRows[0].note?.includes('Verification run'));
      const { data: notifRows } = await candC.from('notifications').select('title, body').order('created_at', { ascending: false }).limit(1);
      check('candidate notified of stage change', notifRows?.[0]?.title === 'Application update');
      const invalidMove = await admin.rpc('update_application_status', {
        p_application_id: tempAppId, p_new_status: 'APPLIED', p_note: null,
      });
      check('invalid status transition is rejected', !!invalidMove.error);
    }

    const close = await admin.from('jobs').update({ status: 'CLOSED' }).eq('id', tempJobId);
    check('admin can close a published job', !close.error, close.error?.message);
    const cleanup = await admin.from('jobs').delete().eq('id', tempJobId);
    check('admin can delete test job', !cleanup.error, cleanup.error?.message);
  }

  const selfRole = await admin.rpc('admin_set_role', { p_user_id: adminId, p_role: 'candidate' });
  check('admin cannot change their own role', !!selfRole.error);

  const promote = await admin.rpc('admin_set_role', { p_user_id: cId, p_role: 'admin' });
  check('admin can promote another user', !promote.error, promote.error?.message);
  const promotedStats = await candC.rpc('admin_stats');
  check('promoted user gains admin RPC access', !promotedStats.error);
  const demote = await admin.rpc('admin_set_role', { p_user_id: cId, p_role: 'candidate' });
  check('admin can demote the user back', !demote.error);
  const demotedStats = await candC.rpc('admin_stats');
  check('demoted user loses admin access again', !!demotedStats.error);

  // Admin can review private resumes
  if (resumeB?.file_path) {
    const adminLink = await admin.storage.from('resumes').createSignedUrl(resumeB.file_path, 60);
    check('admin can create expiring resume link', !adminLink.error && !!adminLink.data?.signedUrl);
  }

  // ---------- 6. Persistence across a fresh session ----------
  const freshA = await signIn(CAND_A);
  const { data: persisted } = await freshA.from('applications').select('id, status, job:jobs(title)').eq('candidate_id', aId);
  check('applications persist in a brand-new session', (persisted ?? []).length > 0 && persisted.some((p) => p.status === 'SHORTLISTED'));
  const freshResumes = await freshA.from('resumes').select('id');
  check('resumes persist in a brand-new session', (freshResumes.data ?? []).length > 0);

  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(`Verification crashed: ${error.message}`);
  process.exit(1);
});
