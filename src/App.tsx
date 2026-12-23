import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Briefcase,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  ScanSearch,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { AuthProvider, useAuth } from './lib/auth';
import { fetchMyNotifications } from './lib/recruitment';
import { LogoMark, LoadingBlock } from './components/ui';
import { LandingPage } from './pages/Landing';
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
} from './pages/Auth';
import { OnboardingPage } from './pages/Onboarding';
import { DashboardPage } from './pages/Dashboard';
import { AdminPage } from './pages/Admin';
import { AdminJobsPage } from './pages/AdminJobs';
import { AdminApplicationsPage } from './pages/AdminApplications';
import { AdminApplicationDetailPage } from './pages/AdminApplicationDetail';
import { JobsPage } from './pages/Jobs';
import { JobDetailPage } from './pages/JobDetail';
import { ApplicationsPage } from './pages/Applications';
import { ProfilePage } from './pages/Profile';
import { NotificationsPage } from './pages/Notifications';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
  }`;

function Shell({ children }: { children: ReactNode }) {
  const { profile, session, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const isAdmin = profile?.role === 'admin';

  useEffect(() => {
    if (!session) return;
    fetchMyNotifications()
      .then((items) => setUnread(items.filter((n) => !n.read_at).length))
      .catch(() => setUnread(0));
  }, [session, profile?.id, location.pathname]);

  async function handleSignOut() {
    await signOut();
    navigate('/');
  }

  return (
    <div className="min-h-screen bg-ink-50">
      <header className="sticky top-0 z-20 border-b border-ink-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link to={isAdmin ? '/admin' : '/dashboard'} className="flex items-center gap-3">
            <LogoMark className="h-8 w-8" />
            <span className="font-display text-base font-bold text-ink-900">SkillProof AI</span>
          </Link>
          <nav className="flex flex-wrap items-center gap-1" aria-label="Main navigation">
            {isAdmin ? (
              <>
                <NavLink to="/admin" end className={navLinkClass}>
                  <ShieldCheck className="h-4 w-4" /> Overview
                </NavLink>
                <NavLink to="/admin/jobs" className={navLinkClass}>
                  <Briefcase className="h-4 w-4" /> Jobs
                </NavLink>
                <NavLink to="/admin/applications" className={navLinkClass}>
                  <ClipboardList className="h-4 w-4" /> Applications
                </NavLink>
                <NavLink to="/jobs" className={navLinkClass}>
                  <UserRound className="h-4 w-4" /> Candidate view
                </NavLink>
              </>
            ) : (
              <>
                <NavLink to="/dashboard" className={navLinkClass}>
                  <LayoutDashboard className="h-4 w-4" /> Dashboard
                </NavLink>
                <NavLink to="/jobs" className={navLinkClass}>
                  <Briefcase className="h-4 w-4" /> Jobs
                </NavLink>
                <NavLink to="/applications" className={navLinkClass}>
                  <ClipboardList className="h-4 w-4" /> Applications
                </NavLink>
                <NavLink to="/onboard" className={navLinkClass}>
                  <ScanSearch className="h-4 w-4" /> New analysis
                </NavLink>
                <NavLink to="/profile" className={navLinkClass}>
                  <UserRound className="h-4 w-4" /> Profile
                </NavLink>
                <NavLink to="/notifications" className={navLinkClass}>
                  <span className="relative flex items-center gap-2">
                    <Bell className="h-4 w-4" /> Updates
                    {unread > 0 && (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                        {unread}
                      </span>
                    )}
                  </span>
                </NavLink>
              </>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="ml-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </nav>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}

function Protected({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const { session, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-50">
        <LoadingBlock label="Checking your session…" />
      </div>
    );
  }
  if (!session) return <Navigate to="/signin" replace />;
  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4">
        <div className="card max-w-md p-8 text-center">
          <h1 className="font-display text-lg font-semibold text-ink-900">Profile unavailable</h1>
          <p className="mt-2 text-sm text-ink-500">
            We could not load your account profile. Sign out and sign in again, or contact an administrator.
          </p>
        </div>
      </div>
    );
  }
  if (adminOnly && profile.role !== 'admin') return <Navigate to="/dashboard" replace />;

  return <Shell>{children}</Shell>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-50">
        <LoadingBlock label="Checking your session…" />
      </div>
    );
  }
  if (session && profile) return <Navigate to={profile.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return <>{children}</>;
}

function RoleHome() {
  const { profile } = useAuth();
  return <Navigate to={profile?.role === 'admin' ? '/admin' : '/dashboard'} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/signin" element={<PublicOnly><SignInPage /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><SignUpPage /></PublicOnly>} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route path="/app" element={<Protected><RoleHome /></Protected>} />

      <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
      <Route path="/onboard" element={<Protected><OnboardingPage /></Protected>} />
      <Route path="/jobs" element={<Protected><JobsPage /></Protected>} />
      <Route path="/jobs/:id" element={<Protected><JobDetailPage /></Protected>} />
      <Route path="/applications" element={<Protected><ApplicationsPage /></Protected>} />
      <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
      <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />

      <Route path="/admin" element={<Protected adminOnly><AdminPage /></Protected>} />
      <Route path="/admin/jobs" element={<Protected adminOnly><AdminJobsPage /></Protected>} />
      <Route path="/admin/applications" element={<Protected adminOnly><AdminApplicationsPage /></Protected>} />
      <Route path="/admin/applications/:id" element={<Protected adminOnly><AdminApplicationDetailPage /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
