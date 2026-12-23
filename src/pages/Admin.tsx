import { useEffect, useState } from 'react';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { Users, ScanSearch, ShieldAlert, Activity, Briefcase, ClipboardList, CalendarClock, BadgeCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { fetchAdminStats, fetchUsers, setUserRole } from '../lib/api';
import type { AdminStats } from '../lib/types';
import type { Profile } from '../lib/supabase';
import { StatCard, LoadingBlock, ErrorBlock, RiskBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { scoreColor } from '../lib/types';

const RISK_COLORS: Record<string, string> = {
  authentic: '#059669',
  likely_authentic: '#34d399',
  uncertain: '#f59e0b',
  high_risk: '#e11d48',
};

export function AdminPage() {
  const { profile } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleBusy, setRoleBusy] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchAdminStats(), fetchUsers()])
      .then(([s, u]) => {
        setStats(s);
        setUsers(u);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load admin data'))
      .finally(() => setLoading(false));
  }, []);

  async function handleRoleChange(userId: string, role: 'candidate' | 'admin') {
    setRoleBusy(userId);
    setError(null);
    try {
      await setUserRole(userId, role);
      setUsers((us) => us.map((u) => (u.id === userId ? { ...u, role } : u)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Role change failed');
    } finally {
      setRoleBusy(null);
    }
  }

  if (loading) return <LoadingBlock label="Loading platform analytics…" />;
  if (error || !stats) return <div className="mx-auto max-w-6xl px-4 py-10"><ErrorBlock message={error ?? 'No data'} /></div>;

  const riskPie = Object.entries(stats.risk_distribution).map(([name, value]) => ({ name, value }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-ink-900">Admin dashboard</h1>
        <p className="mt-1 text-sm text-ink-500">Platform analytics, model usage, users and audit trail.</p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Users className="h-5 w-5" />} label="Users" value={stats.total_users} sub={`${stats.total_admins} admins`} />
        <StatCard icon={<ScanSearch className="h-5 w-5" />} label="Analyses run" value={stats.total_analyses} accent="ink" />
        <StatCard icon={<Activity className="h-5 w-5" />} label="Avg authenticity" value={stats.avg_score} accent="brand" />
        <StatCard icon={<ShieldAlert className="h-5 w-5" />} label="High-risk verdicts" value={stats.risk_distribution.high_risk ?? 0} accent="rose" />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/admin/jobs" className="transition-transform hover:-translate-y-0.5">
          <StatCard icon={<Briefcase className="h-5 w-5" />} label="Open jobs" value={stats.published_jobs} sub={`${stats.total_jobs} total postings`} />
        </Link>
        <Link to="/admin/applications" className="transition-transform hover:-translate-y-0.5">
          <StatCard icon={<ClipboardList className="h-5 w-5" />} label="Applications" value={stats.total_applications} sub={`${stats.applications_by_status?.UNDER_REVIEW ?? 0} under review`} accent="ink" />
        </Link>
        <Link to="/admin/applications" className="transition-transform hover:-translate-y-0.5">
          <StatCard icon={<CalendarClock className="h-5 w-5" />} label="Upcoming interviews" value={stats.upcoming_interviews} accent="amber" />
        </Link>
        <StatCard icon={<BadgeCheck className="h-5 w-5" />} label="Hired" value={stats.hired_count} accent="brand" />
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {(['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN'] as const).map((status) => (
          <Link
            key={status}
            to={`/admin/applications?status=${status}`}
            className="card flex items-center justify-between px-4 py-3 text-sm transition-colors hover:border-brand-200"
          >
            <span className="font-medium text-ink-600">{status.replace('_', ' ').toLowerCase()}</span>
            <span className="font-display text-lg font-bold text-ink-900">{stats.applications_by_status?.[status] ?? 0}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h3 className="mb-4 font-display text-lg font-semibold text-ink-900">Risk verdict distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={riskPie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                  {riskPie.map((entry) => (
                    <Cell key={entry.name} fill={RISK_COLORS[entry.name] ?? '#94a3b8'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend formatter={(v: string) => <span className="text-xs text-ink-600">{v.replace('_', ' ')}</span>} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h3 className="mb-4 font-display text-lg font-semibold text-ink-900">Analyses per day (14d)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.daily_analyses}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent analyses */}
      <div className="card mt-6 overflow-hidden">
        <h3 className="border-b border-ink-100 px-5 py-4 font-display text-base font-semibold text-ink-900">Recent analyses</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-100 text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-medium">Score</th>
                <th className="px-5 py-3 font-medium">Verdict</th>
                <th className="px-5 py-3 font-medium">User</th>
                <th className="px-5 py-3 font-medium">GitHub</th>
                <th className="px-5 py-3 font-medium">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-50">
              {stats.recent_analyses.map((a) => (
                <tr key={a.id} className="hover:bg-ink-50/60">
                  <td className={`px-5 py-3 font-display font-bold tabular-nums ${scoreColor(a.score)}`}>{a.score}</td>
                  <td className="px-5 py-3"><RiskBadge risk={a.risk_category} /></td>
                  <td className="max-w-[180px] truncate px-5 py-3 text-ink-700">{a.user_id.slice(0, 8)}…</td>
                  <td className="px-5 py-3 text-ink-500">{a.github_username ? `@${a.github_username}` : '—'}</td>
                  <td className="px-5 py-3 text-xs text-ink-500">{new Date(a.created_at).toLocaleString()}</td>
                </tr>
              ))}
              {stats.recent_analyses.length === 0 && (
                <tr><td colSpan={5} className="px-5 py-8 text-center text-ink-400">No analyses yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users */}
      <div className="card mt-6 overflow-hidden">
        <h3 className="border-b border-ink-100 px-5 py-4 font-display text-base font-semibold text-ink-900">Users & roles</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-100 text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="px-5 py-3 font-medium">Joined</th>
                <th className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-50">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-ink-50/60">
                  <td className="max-w-[220px] truncate px-5 py-3 font-medium text-ink-800">{u.email}</td>
                  <td className="px-5 py-3 text-ink-600">{u.full_name || '—'}</td>
                  <td className="px-5 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${u.role === 'admin' ? 'bg-brand-100 text-brand-800' : 'bg-ink-100 text-ink-600'}`}>
                      {u.role}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-ink-500">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="px-5 py-3">
                    {u.id !== profile?.id && (
                      <button
                        className="btn-secondary !px-3 !py-1.5 text-xs"
                        disabled={roleBusy === u.id}
                        onClick={() => handleRoleChange(u.id, u.role === 'admin' ? 'candidate' : 'admin')}
                      >
                        {roleBusy === u.id ? 'Saving…' : u.role === 'admin' ? 'Demote' : 'Promote'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit logs */}
      <div className="card mt-6 overflow-hidden">
        <h3 className="border-b border-ink-100 px-5 py-4 font-display text-base font-semibold text-ink-900">Audit log</h3>
        <ul className="divide-y divide-ink-50">
          {stats.recent_logs.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="font-medium text-ink-800">{l.action}</span>
              <span className="truncate text-xs text-ink-500">{JSON.stringify(l.details)}</span>
              <span className="shrink-0 text-xs text-ink-400">{new Date(l.created_at).toLocaleString()}</span>
            </li>
          ))}
          {stats.recent_logs.length === 0 && (
            <li className="px-5 py-8 text-center text-ink-400">No events logged yet</li>
          )}
        </ul>
      </div>
    </div>
  );
}
