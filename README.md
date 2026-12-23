# SkillProof AI — evidence-driven recruitment portal

A mini recruitment portal built on the existing SkillProof AI codebase
(Synovo Full Stack assessment). Candidates verify their skills with an
explainable Skill Authenticity Score, then browse jobs, apply, track their
pipeline stage and manage resumes/skills/evidence. Admins manage job
postings, review the application pipeline, move candidates through a
validated status machine and schedule interviews.

## Stack (verified from the repository)

- **Frontend:** Vite 5, React 18, TypeScript, Tailwind CSS 3, React Router 7, Recharts, lucide-react
- **Backend:** Supabase — Postgres (schema, RLS, PL/pgSQL RPCs), Supabase Auth (email + password), Supabase Storage (private `resumes` bucket)
- **No separate API server and no edge functions:** every privileged mutation is a transactional `SECURITY DEFINER` Postgres function invoked through `supabase.rpc()`. The previously planned edge functions were undeployable and used a mismatched `audit_logs` shape, so the logic (including the authenticity scoring ensemble) was ported to SQL and the dead function code was removed.

## Quick start

```bash
npm install
cp .env.example .env.development.local   # fill in real values (names below)
npm run db:migrate                        # applies supabase/migrations/*.sql exactly once
npm run seed                              # synthetic users, jobs, applications, interviews
npm run dev                               # http://localhost:5173
```

Environment variables (names only): `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (browser), and server-side tooling:
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`POSTGRES_URL`. The service-role key is used only by `scripts/seed.mjs` and
never reaches the client bundle.

## Synthetic demo accounts

All seed data is fictional:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@skillproof.test` | `AdminPass123!` |
| Candidate | `candidate.a@skillproof.test` | `CandidatePass123!` |
| Candidate | `candidate.b@skillproof.test` | `CandidatePass123!` |
| Candidate | `candidate.c@skillproof.test` | `CandidatePass123!` |

Public sign-up always creates a **candidate**. Admin accounts are provisioned
out of band (seed script or another admin promoting a user through
`admin_set_role`). The first user can never self-promote.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply pending SQL migrations in one transaction each |
| `npm run seed` | Idempotent synthetic seed (safe to re-run) |
| `npm run verify:security` | 50 live authorization/integrity checks against the database |

## Database schema

Migrations live in `supabase/migrations/` and are tracked in `public.schema_migrations`.

| Migration | Contents |
| --- | --- |
| `20261223042724_create_skillproof_core_schema.sql` | `tenants`, `profiles`, `analyses`, `analysis_signals`, `audit_logs`, `is_admin()`, signup trigger |
| `20261223092446_20261223080000_recruitment_portal_schema.sql` | `candidate_profiles`, `jobs`, `resumes`, `skills`, `candidate_skills`, `skill_evidence`, `applications`, `application_status_history`, `interviews`, `notifications`, `saved_jobs`, private `resumes` bucket policies, RPCs `apply_to_job`, `update_application_status`, `withdraw_application`, `record_audit` |
| `20261223120000_rpc_functions_and_hardening.sql` | `run_analysis` (PL/pgSQL port of the scoring ensemble), `admin_stats`, `admin_set_role`, reference skill catalogue, hardened helpers |
| `20261223130000_schema_grants.sql` | Schema usage + RPC execution grants for `anon`/`authenticated`/`service_role` |

Key constraints: `unique (candidate_id, job_id)` on applications,
`unique (user_id, skill_id)` on candidate skills, `unique (user_id, job_id)`
on saved jobs, status `CHECK` constraints, and a `BEFORE UPDATE` trigger that
enforces the job lifecycle `DRAFT → PUBLISHED → CLOSED → ARCHIVED`.

Application lifecycle: `APPLIED`, `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW`,
`OFFERED`, `HIRED`, `REJECTED`, `WITHDRAWN`. Transition legality is defined
once in `update_application_status` (and mirrored for UI affordances only);
the RPC writes the status, history row, candidate/admin notification and
audit entry in a single transaction.

## Roles and routes

- Candidate (`/dashboard`, `/jobs`, `/jobs/:id`, `/applications`, `/profile`, `/notifications`, `/onboard`)
- Admin (`/admin` overview + users + audit, `/admin/jobs`, `/admin/applications`, `/admin/applications/:id`)
- Public (`/`, `/signin`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback`)

Authorization is enforced by Postgres RLS and RPC checks — route guards are
only a UX convenience. See [`docs/SECURITY.md`](docs/SECURITY.md) for the full
policy matrix and test evidence, and
[`docs/IMPLEMENTATION_REPORT.md`](docs/IMPLEMENTATION_REPORT.md) for the
build outcome and known limitations.

## AI assistance disclosure

Per the assessment rules: AI assistance (v0 / Claude and Bolt) was used to
audit the codebase, design the schema and policies, and generate
implementation code. All claims in this README were verified by running the
commands above against the live Supabase project.
