# SkillProof AI — Synovo Recruitment Portal Upgrade Plan

Date: 2026-12-23
Scope: audit of the existing repository plus gap analysis against the Synovo
"mini recruitment portal with candidate and admin views" assessment.
AI assistance (Claude / Bolt) used to produce this audit and the subsequent
implementation — disclosed per assessment rules.

---

## Phase 1 — Repository audit

### Confirmed stack (verified from files, not assumed)

- Frontend: Vite 5 + React 18 + TypeScript + Tailwind CSS 3 + react-router-dom 7 + recharts + lucide-react + axios
- Backend: Supabase (Postgres + Auth + client SDK `@supabase/supabase-js`; edge functions invoked via axios)
- No Next.js, no FastAPI, no custom node server. All persistence is Postgres via Supabase.

### File-by-file findings

| File | Purpose | Status | Problems | Action |
|---|---|---|---|---|
| `package.json` | manifest | OK | none | preserve |
| `src/main.tsx` | entry; mounts `BrowserRouter` + `App` | OK (fixed earlier this session) | — | preserve |
| `src/App.tsx` | routes, `Shell`, `Protected` / `PublicOnly` guards | Working | Admin nav link hidden but server enforcement exists via `is_admin()` RLS | preserve, extend with new routes |
| `src/lib/supabase.ts` | Supabase client, `Profile` type | Working | — | preserve |
| `src/lib/auth.tsx` | auth context (session, sign in/up/out, profile load) | Working | no role-based landing redirect | modify (add role routing, password reset) |
| `src/lib/api.ts` | edge-function + table calls | **Broken** | calls 3 edge functions that are not deployed (`list_edge_functions` returns `[]`) — analysis run and admin role change always fail | modify / reimplement |
| `src/lib/types.ts` | analysis types + label helpers | Working | — | preserve, extend |
| `src/pages/Landing.tsx` | marketing page | Working | — | preserve |
| `src/pages/Auth.tsx` | sign in / sign up | Working | no forgot-password flow | modify |
| `src/pages/Dashboard.tsx` | candidate analysis dashboard (charts, signals) | Working | — | preserve |
| `src/pages/Admin.tsx` | platform analytics, users & roles, audit log | Working UI | role change hits missing edge function; no recruitment data | modify |
| `src/pages/Onboarding.tsx` | run skill analysis | Working UI | analysis call hits missing edge function | preserve |
| `src/components/ui.tsx` | shared design system (cards, badges, stats) | Working | — | preserve |
| `supabase/migrations/20261223042724_create_skillproof_core_schema.sql` | core schema | Applied | **first signup becomes admin (self-escalation)**; no recruitment tables | modify via new migration |
| `supabase/functions/_shared/*.ts` | scoring engines (resume forensics, semantic alignment, github, behavioral) | Present but **unused** — no edge function imports them | — | reuse in new edge functions |
| README, tests, CI, deployment config | — | **Missing entirely** | — | add |

### Feature classification

**1. Fully implemented and verified**
- Email/password auth, session restore, sign out, route protection
- Landing page, candidate analysis dashboard with charts
- Core DB schema with RLS on every table
- Design system components

**2. Implemented but incomplete**
- Admin page: UI works but mutations depend on undeployed functions; no recruitment analytics
- Audit logging: table exists, nothing writes to it from app flows

**3. UI exists but backend missing**
- "Run analysis" (Onboarding) → `ml-infer` edge function not deployed
- Admin role change → `admin-set-role` not deployed
- Admin stats → `admin-stats` not deployed

**4. Mock / hardcoded functionality**
- None found in data paths (scoring helpers are real heuristics, but never invoked server-side)

**5. Completely missing (recruitment portal scope)**
- Jobs (CRUD, lifecycle), candidate profiles, resumes + file storage, skills, candidate skills, skill evidence, applications, application status history, interviews, notifications, saved jobs
- Admin job management, pipeline review, status transitions, interview scheduling, recruitment analytics
- Password reset, tests, seed data, README

### Security issues found

1. **Critical:** `handle_new_user()` trigger makes the first registered user `admin`. Public self-registration → admin escalation. Must be removed; admins provisioned server-side only.
2. **High:** three edge functions the client calls are not deployed; the shared scoring code cannot be reached by any client.
3. **Medium:** legacy duplicate tables (`users`, `candidate_analyses`, `github_activities`, `analysis_explanations`, `system_stats`) exist in the live database from an older generation of the project; unused by current code.
4. **Medium:** no audit-log writes from application flows.
5. **Low:** lint warnings (unused eslint-disable directives, fast-refresh export).

---

## Phase 2 — Gap analysis

| Area | Candidate | Admin | Backend | Status |
|---|---|---|---|---|
| Authentication | sign in/up/out, session | same + role protection | Supabase Auth + RLS | present, needs role-fix + reset |
| Profile management | view/edit own profile | view all | profiles table, self-update policy | missing self-update |
| Resume management | upload + parsed text | — | storage bucket + table | completely missing |
| Job discovery | browse/search published jobs | — | jobs table + RLS | missing |
| Job applications | apply once per job | — | unique(candidate_id, job_id) | missing |
| Application tracking | view own statuses + history | — | status history table | missing |
| Skill evidence | link analyses/gh as evidence | view candidate evidence | skill_evidence table | missing |
| Notifications | read/mark read | generated by transitions | notifications table | missing |
| Job CRUD | — | create/edit/publish/close/archive | job lifecycle constraint | missing |
| Pipeline review | — | move applications through statuses | transition validation | missing |
| Interview scheduling | — | schedule interviews | interviews table | missing |
| Analytics | — | recruitment stats | views/queries | missing |
| Server-side authorization | — | — | RLS everywhere + SECURITY DEFINER transitions | partially present |
| File storage | — | — | private bucket + signed URLs | missing |
| Input validation | — | — | CHECKs + edge validation | partial |

---

## Phase 3 — Prioritized implementation plan

### P0 — Mandatory working recruitment functionality
1. Migration: recruitment schema (jobs, candidate_profiles, resumes, skills, candidate_skills, skill_evidence, applications, application_status_history, interviews, notifications, saved_jobs) with lifecycle CHECK constraints, unique(candidate_id, job_id), indexes, RLS on every table, grants.
2. Remove first-user-admin; all public signups → candidate. Admin provisioning via server-side seed/edge function only.
3. Edge functions: `ml-infer` (wire existing scoring engines), `admin-stats`, `admin-set-role` (admin-only, audited).
4. Candidate flow: browse jobs, apply, track applications + status history, notifications.
5. Admin flow: job CRUD + lifecycle, application pipeline with validated status transitions (SECURITY DEFINER function enforcing the state machine + history + notification + audit in one transaction), interview scheduling.
6. Seed script: synthetic admin + candidates, jobs, applications.
7. Password reset flow.

### P1 — Differentiation + security
- Resume upload to private storage with signed URLs, size/type validation
- Skill evidence auto-linking from analyses/GitHub to applications
- Recruitment analytics on admin dashboard
- Audit logging on every privileged mutation

### P2 — Optional
- Tests (Vitest) for transition state machine and RLS; CI config; email templates polish; saved-jobs UX refinement

### Verification plan
- Baseline: `npm run build` / `typecheck` / `lint` — build ✓, typecheck ✓, lint 3 warnings (documented above). No test runner exists yet (P2).
- Post-implementation: re-run all three; verify RLS posture via security advisor; test duplicate-application rejection, cross-candidate access denial, transition state machine.
