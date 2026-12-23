# Implementation report — Synovo recruitment portal

Companion to `docs/SYNOVO_UPGRADE_PLAN.md` (the pre-build audit).

## What shipped

### Authentication & routing
- Candidate registration (always role `candidate`), email/password login, logout, session restore, protected routes, password reset + recovery page, role-based landing (`/app`, `/admin` vs `/dashboard`).
- First-user-becomes-admin trigger bug removed; admin promotion only via `admin_set_role` (admin-only, audited, self-change blocked).

### Candidate
- Job discovery with search, employment-type filter, saved jobs and saved-only view; job detail with apply form (resume picker, cover letter).
- Application tracker with status history timeline, scheduled interviews and withdraw.
- Profile editor (name + candidate profile), resume upload (PDF magic-byte / plain-text validation, 5 MB cap, private storage, 10-minute signed links, delete), skills catalogue + proficiency, skill evidence linked to analyses or manual proof.
- Notifications with read / mark-all-read.
- Existing skill-verification dashboard and "new analysis" flow preserved; the analysis RPC now genuinely runs and persists.

### Admin
- Overview with platform + recruitment analytics (users, analyses, risk distribution, jobs by status, applications by status, upcoming interviews, hired count, audit log) and user role management.
- Job management: create draft/publish, edit, publish → close → archive, delete drafts only.
- Pipeline list with status + job filters; application detail with candidate snapshot, claimed skills, analyses/evidence, private resume signed link, cover letter, stage history, validated stage moves with candidate note, private recruiter notes + recorded authenticity score, interview scheduling.

### Backend
- Migrations applied cleanly to the live project (`20261223042724`, `20261223092446`, `20261223120000`, `20261223130000`).
- Fixed mismatched `audit_logs` columns (`actor_id`/`target_id`) across schema functions.
- Added missing self-profile update policy, applicant visibility of non-draft jobs, owner-only constraints on evidence/saved jobs, admin resume storage read, column-level update grants on `applications`, and removed client insert on `audit_logs`.
- PL/pgSQL `run_analysis` reproduces the resume-forensics, semantic-alignment and behavioral stylometry ensemble; GitHub corpus access is unavailable from Postgres and is explicitly neutral.

## Verification results (run on the live project)

| Check | Result |
| --- | --- |
| `npm run db:migrate` | all 4 migrations applied |
| `npm run seed` | synthetic users, 4 jobs, resumes, applications + real transitions, interview, analyses, notifications |
| `npm run verify:security` | **50/50 checks passed** (see `docs/SECURITY.md`) |
| `npm run typecheck` | passes |
| `npm run lint` | 0 errors, 1 pre-existing fast-refresh warning |
| `npm run build` | succeeds (single bundle ~965 kB; code-splitting is a reasonable follow-up) |

## Deferred / next steps

- Code-split routes to lower the bundle size.
- Add Vitest coverage for transition helpers and Playwright smoke tests in CI.
- Rate limiting for `run_analysis` before public launch.
- Real GitHub enrichment via a server runtime with outbound HTTP if desired.
- Configure Supabase Auth redirect URLs and SMTP for production password reset.
