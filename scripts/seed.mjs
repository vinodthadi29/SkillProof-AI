#!/usr/bin/env node
/*
 * Repeatable synthetic seed for SkillProof AI.
 *
 * Creates one admin, three candidates, synthetic jobs, resumes, skills,
 * applications with real status transitions (through the same RPCs the UI
 * uses), an interview, notifications and a genuine analysis run.
 * Safe to re-run: every step checks for existing records first.
 *
 * All people, companies and documents below are fictional.
 *
 * Usage: node scripts/seed.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile() {
  const file = join(root, '.env.development.local');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key]) continue;
    process.env[key] = rawValue.replace(/^['"]|['"]$/g, '');
  }
}

loadEnvFile();

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !serviceKey || !anonKey) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY');
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const ACCOUNTS = [
  { email: 'admin@skillproof.test', password: 'AdminPass123!', full_name: 'Avery Recruiter', role: 'admin' },
  { email: 'candidate.a@skillproof.test', password: 'CandidatePass123!', full_name: 'Jordan Candidate', role: 'candidate' },
  { email: 'candidate.b@skillproof.test', password: 'CandidatePass123!', full_name: 'Riley Applicant', role: 'candidate' },
  { email: 'candidate.c@skillproof.test', password: 'CandidatePass123!', full_name: 'Sam Graduate', role: 'candidate' },
];

const JOBS = [
  {
    title: 'Full Stack Developer',
    company_name: 'Synovo Labs (synthetic)',
    description:
      'Build and ship candidate-facing features across a React + TypeScript front end and a Postgres-backed API. You will own features end to end: schema design, server-side authorization, tests and deployment. We care about clear writing and evidence of real, shipped work.',
    location: 'Remote (synthetic)',
    employment_type: 'FULL_TIME',
    salary_min: 90000,
    salary_max: 120000,
    requirements: ['TypeScript and React', 'SQL and relational modelling', 'Server-side authorization (RLS or equivalent)', 'Automated tests'],
    status: 'PUBLISHED',
  },
  {
    title: 'Frontend Engineer, Design Systems',
    company_name: 'Synovo Labs (synthetic)',
    description:
      'Own accessible, reusable UI components for a document-heavy web application. Work closely with design on tokens, keyboard behaviour and screen-reader semantics.',
    location: 'Hybrid — Berlin (synthetic)',
    employment_type: 'FULL_TIME',
    salary_min: 75000,
    salary_max: 95000,
    requirements: ['React and TypeScript', 'Accessibility (WCAG 2.2)', 'Tailwind or CSS architecture', 'Component testing'],
    status: 'PUBLISHED',
  },
  {
    title: 'Backend Engineer, Data Platform',
    company_name: 'Synovo Labs (synthetic)',
    description:
      'Design reliable ingestion and analytics pipelines. Focus on correctness, observability and cost control across Postgres and object storage.',
    location: 'Remote (synthetic)',
    employment_type: 'CONTRACT',
    salary_min: 70000,
    salary_max: 110000,
    requirements: ['PostgreSQL', 'Python or Go', 'Data modelling', 'Monitoring & alerting'],
    status: 'DRAFT',
  },
  {
    title: 'QA Automation Intern',
    company_name: 'Synovo Labs (synthetic)',
    description:
      'Support the team by writing end-to-end browser tests and triaging failures. A great entry role for detail-oriented graduates.',
    location: 'Remote (synthetic)',
    employment_type: 'INTERNSHIP',
    salary_min: 18000,
    salary_max: 24000,
    requirements: ['JavaScript basics', 'Curiosity', 'Clear bug reports'],
    status: 'CLOSED',
  },
];

const SYNTHETIC_RESUME_A = `JORDAN CANDIDATE — Full Stack Developer
Summary
I build accessible web applications with TypeScript, React and PostgreSQL. I designed and shipped three production services handling 1.2M requests per day.

Experience
I architected a booking platform using React, Node.js and PostgreSQL. I migrated 240k records with zero downtime and reduced p95 latency by 38% (from 410ms to 254ms).
I debugged a race condition in payment capture that affected 3% of orders; I rewrote the retry path and added idempotency keys.

Projects
I designed an open-source dashboard with Next.js, Tailwind CSS, Supabase and Docker. I wrote 84 integration tests against Postgres.

Skills
TypeScript, JavaScript, Python, React, Node.js, PostgreSQL, Redis, Docker, AWS, Git, REST APIs, Testing, Accessibility, System Design, Kubernetes

Education
BSc Computer Science, State University (synthetic)`;

const SYNTHETIC_RESUME_B = `RILEY APPLICANT — Frontend Engineer
Summary
Frontend engineer focused on design systems and accessibility. I led component library work for a dashboard used by 12,000 users.

Experience
I built 60 accessible components in React and TypeScript with Tailwind CSS. I profiled rendering and cut time-to-interactive by 42% on mid-range laptops.
I initially chose a heavy chart library, then measured a 300ms regression and replaced it with a lighter renderer.

Projects
I wrote a keyboard-navigation audit tool in TypeScript. I implemented a focus-visible strategy across 40 screens.

Skills
React, TypeScript, JavaScript, Tailwind CSS, Accessibility, Testing, Git, GraphQL, Supabase, HTML

Education
BA Interaction Design (synthetic)`;

function assertNoError(error, label) {
  if (error) throw new Error(`${label}: ${error.message}`);
}

async function ensureUser(account) {
  let userId = null;
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assertNoError(listErr, 'listUsers');
  const existing = list.users.find((u) => u.email?.toLowerCase() === account.email.toLowerCase());
  if (existing) {
    userId = existing.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { full_name: account.full_name },
    });
    assertNoError(error, `createUser ${account.email}`);
    userId = data.user.id;
  }

  // Trigger creates the profile; give it a beat if the row is not visible yet.
  let profile = null;
  for (let attempt = 0; attempt < 10 && !profile; attempt++) {
    const { data } = await admin.from('profiles').select('id, role').eq('id', userId).maybeSingle();
    if (data) profile = data;
    else await new Promise((r) => setTimeout(r, 300));
  }
  if (!profile) throw new Error(`profile missing for ${account.email}`);

  if (profile.role !== account.role) {
    const { error } = await admin.from('profiles').update({ role: account.role }).eq('id', userId);
    assertNoError(error, `set role ${account.email}`);
  }
  // Keep the display name in sync with the synthetic seed definition.
  await admin.from('profiles').update({ full_name: account.full_name }).eq('id', userId);
  return userId;
}

async function signedInClient(account) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  assertNoError(error, `signIn ${account.email}`);
  return client;
}

async function ensureJob(adminId, job) {
  const { data: existing, error: findErr } = await admin
    .from('jobs')
    .select('id')
    .eq('title', job.title)
    .eq('company_name', job.company_name)
    .maybeSingle();
  assertNoError(findErr, 'find job');
  if (existing) return existing.id;

  const { title, description, location, employment_type, salary_min, salary_max, requirements, status } = job;
  const row = { title, company_name: job.company_name, description, location, employment_type, salary_min, salary_max, requirements, status: 'DRAFT', created_by: adminId };
  const { data, error } = await admin.from('jobs').insert(row).select('id').single();
  assertNoError(error, `insert job ${title}`);
  if (status !== 'DRAFT') {
    // The lifecycle trigger only allows DRAFT -> PUBLISHED -> CLOSED -> ARCHIVED.
    const { error: publishErr } = await admin.from('jobs').update({ status: 'PUBLISHED' }).eq('id', data.id);
    assertNoError(publishErr, `publish job ${title}`);
    if (status === 'CLOSED') {
      const { error: closeErr } = await admin.from('jobs').update({ status: 'CLOSED' }).eq('id', data.id);
      assertNoError(closeErr, `close job ${title}`);
    }
  }
  return data.id;
}

async function ensureCandidateProfile(userId, input) {
  const { data: existing } = await admin.from('candidate_profiles').select('id').eq('user_id', userId).maybeSingle();
  if (existing) return;
  const { error } = await admin.from('candidate_profiles').insert({ user_id: userId, ...input });
  assertNoError(error, 'insert candidate profile');
}

async function ensureResume(userId, fileName, text) {
  const path = `${userId}/seed-${fileName}`;
  const { error: uploadErr } = await admin.storage.from('resumes').upload(path, new Blob([text], { type: 'text/plain' }), {
    contentType: 'text/plain',
    upsert: true,
  });
  if (uploadErr && !uploadErr.message.toLowerCase().includes('already exists')) {
    console.warn(`resume upload skipped: ${uploadErr.message}`);
  }
  const { data: existing } = await admin.from('resumes').select('id').eq('user_id', userId).eq('file_path', path).maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await admin
    .from('resumes')
    .insert({ user_id: userId, file_path: path, file_name: fileName, file_size: text.length, content_type: 'text/plain', parsed_text: text, is_primary: true })
    .select('id')
    .single();
  assertNoError(error, 'insert resume');
  return data.id;
}

async function ensureApplication(candidateClient, candidateId, jobId) {
  const { data: existing, error } = await admin
    .from('applications')
    .select('id')
    .eq('candidate_id', candidateId)
    .eq('job_id', jobId)
    .maybeSingle();
  assertNoError(error, 'find application');
  if (existing) return { id: existing.id, created: false };

  const { data, error: applyErr } = await candidateClient.rpc('apply_to_job', {
    p_job_id: jobId,
    p_cover_letter: 'Synthetic seed application. I would like to be considered for this role.',
    p_resume_id: null,
  });
  if (applyErr) throw new Error(`apply_to_job: ${applyErr.message}`);
  return { id: data, created: true };
}

async function main() {
  const ids = {};
  for (const account of ACCOUNTS) {
    ids[account.email] = await ensureUser(account);
    console.log(`user   ${account.email}`);
  }

  const adminAccount = ACCOUNTS[0];
  const [candA, candB, candC] = ACCOUNTS.slice(1);

  await ensureCandidateProfile(ids[candA.email], {
    headline: 'Full Stack Developer — TypeScript, React, PostgreSQL',
    location: 'Remote (synthetic)',
    years_experience: 4,
    desired_salary: 95000,
    bio: 'Synthetic candidate profile used for the recruitment demo.',
    github_username: 'synthetic-jordan',
  });
  await ensureCandidateProfile(ids[candB.email], {
    headline: 'Frontend Engineer — design systems and accessibility',
    location: 'Berlin (synthetic)',
    years_experience: 3,
    desired_salary: 82000,
    bio: 'Synthetic candidate profile used for the recruitment demo.',
  });

  const adminClient = await signedInClient(adminAccount);
  const clientA = await signedInClient(candA);
  const clientB = await signedInClient(candB);
  const clientC = await signedInClient(candC);

  await ensureResume(ids[candA.email], 'jordan-candidate-resume.txt', SYNTHETIC_RESUME_A);
  await ensureResume(ids[candB.email], 'riley-applicant-resume.txt', SYNTHETIC_RESUME_B);

  const jobIds = [];
  for (const job of JOBS) {
    const id = await ensureJob(ids[adminAccount.email], job);
    jobIds.push(id);
    console.log(`job    ${job.title} [${job.status}]`);
  }
  const [jobFullStack, jobFrontend, , jobClosed] = jobIds;

  // Candidate skills
  const { data: skillRows } = await admin.from('skills').select('id, name');
  const skillId = (name) => skillRows?.find((s) => s.name === name)?.id;
  for (const [client, names] of [
    [clientA, ['TypeScript', 'React', 'PostgreSQL', 'Node.js', 'Docker']],
    [clientB, ['TypeScript', 'React', 'Tailwind CSS', 'Accessibility', 'Testing']],
  ]) {
    for (const name of names) {
      const id = skillId(name);
      if (!id) continue;
      const { error } = await client.from('candidate_skills').insert({ skill_id: id, proficiency: 4 });
      if (error && error.code !== '23505') console.warn(`skill insert skipped (${name}): ${error.message}`);
    }
  }

  // Real analysis run through the RPC for candidate A
  const { data: existingAnalyses, error: analysisErr } = await admin
    .from('analyses')
    .select('id')
    .eq('user_id', ids[candA.email])
    .limit(1);
  assertNoError(analysisErr, 'find analyses');
  let analysisId = existingAnalyses?.[0]?.id ?? null;
  if (!analysisId) {
    const { data, error } = await clientA.rpc('run_analysis', {
      p_resume_text: SYNTHETIC_RESUME_A,
      p_github_username: 'synthetic-jordan',
      p_project_explanation:
        'I designed the booking pipeline around Postgres row locks because double-booking was the biggest risk. At first I chose a naive read-then-write flow, but it broke under load: 3% of bookings collided. I profiled the queries, found a race condition, and rewrote the capture step with idempotency keys. After that, p95 dropped from 410ms to 254ms and duplicate bookings went to zero. The tradeoff was more complex retry logic, which I tested with 84 integration tests.',
      p_behavioral_consent: true,
    });
    if (error) throw new Error(`run_analysis: ${error.message}`);
    analysisId = data.analysis_id;
    console.log(`analysis seeded: score ${data.score} (${data.risk_category})`);
  }

  // Link skill evidence from the analysis (as the candidate, subject to RLS)
  if (analysisId) {
    const { data: existingEvidence } = await admin.from('skill_evidence').select('id').eq('user_id', ids[candA.email]).limit(1);
    if (!existingEvidence?.length) {
      const { error } = await clientA.from('skill_evidence').insert({
        skill_id: skillId('TypeScript'),
        analysis_id: analysisId,
        evidence_type: 'ANALYSIS',
        authenticity_score: 78,
        summary: 'Synthetic seed: evidence generated from the seeded authenticity analysis.',
      });
      if (error) console.warn(`evidence insert skipped: ${error.message}`);
    }
  }

  // Applications + real status transitions as admin
  const appA1 = await ensureApplication(clientA, ids[candA.email], jobFullStack);
  const appB1 = await ensureApplication(clientB, ids[candB.email], jobFullStack);
  const appA2 = await ensureApplication(clientA, ids[candA.email], jobFrontend);
  const appC1 = await ensureApplication(clientC, ids[candC.email], jobFrontend);

  const { data: existingInterviews } = await admin.from('interviews').select('id').eq('application_id', appB1.id).limit(1);
  if (appA1.created) {
    await adminClient.rpc('update_application_status', { p_application_id: appA1.id, p_new_status: 'UNDER_REVIEW', p_note: 'Synthetic seed: reviewing experience.' });
  }
  if (appB1.created || !existingInterviews?.length) {
    const { data: appBRow } = await admin.from('applications').select('status').eq('id', appB1.id).single();
    if (appBRow?.status === 'APPLIED') {
      await adminClient.rpc('update_application_status', { p_application_id: appB1.id, p_new_status: 'SHORTLISTED', p_note: 'Synthetic seed: strong design systems evidence.' });
      await adminClient.rpc('update_application_status', { p_application_id: appB1.id, p_new_status: 'INTERVIEW', p_note: 'Synthetic seed: moving to interview.' });
    }
    if (!existingInterviews?.length) {
      const { error } = await admin.from('interviews').insert({
        application_id: appB1.id,
        scheduled_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        duration_minutes: 60,
        mode: 'VIDEO',
        meeting_link: 'https://example.test/synthetic-interview',
        notes: 'Synthetic seed interview slot.',
        created_by: ids[adminAccount.email],
      });
      if (error) console.warn(`interview insert skipped: ${error.message}`);
    }
  }
  if (appA2.created) {
    await adminClient.rpc('update_application_status', { p_application_id: appA2.id, p_new_status: 'UNDER_REVIEW', p_note: 'Synthetic seed: initial screen.' });
  }
  if (appC1.created) {
    await adminClient.rpc('update_application_status', { p_application_id: appC1.id, p_new_status: 'REJECTED', p_note: 'Synthetic seed: role filled by another candidate.' });
  }

  // Saved job for candidate B
  const { error: saveErr } = await clientB.from('saved_jobs').insert({ job_id: jobFrontend });
  if (saveErr && saveErr.code !== '23505') console.warn(`saved job skipped: ${saveErr.message}`);

  // Closed job application attempt would be rejected by apply_to_job; verify silently.
  if (jobClosed) {
    const { error } = await clientC.rpc('apply_to_job', { p_job_id: jobClosed, p_cover_letter: '', p_resume_id: null });
    if (error && !error.message.includes('not open')) console.warn(`closed job check: ${error.message}`);
  }

  console.log('\nSeed complete. Synthetic credentials:');
  for (const a of ACCOUNTS) console.log(`  ${a.role.padEnd(9)} ${a.email} / ${a.password}`);
}

main().catch((error) => {
  console.error(`Seed failed: ${error.message}`);
  process.exit(1);
});
