import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '../lib/auth';
import { LogoMark, ErrorBlock } from '../components/ui';

function AuthForm({ mode }: { mode: 'signin' | 'signup' }) {
  const { signIn, signUp, homePath } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = mode === 'signin' ? await signIn(email, password) : await signUp(email, password, fullName);
      if (result.error) {
        setError(result.error);
      } else if (mode === 'signup') {
        navigate('/onboard', { replace: true });
      } else {
        navigate(homePath, { replace: true });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {mode === 'signup' && (
        <div>
          <label htmlFor="fullName" className="label">Full name</label>
          <input
            id="fullName"
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ada Lovelace"
            required
          />
        </div>
      )}
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input
          id="email"
          type="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          required
        />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <input
          id="password"
          type="password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
          minLength={8}
          required
        />
      </div>
      {error && <ErrorBlock message={error} />}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  );
}

function AuthCard({ mode }: { mode: 'signin' | 'signup' }) {
  const isSignin = mode === 'signin';
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ink-950 via-ink-900 to-brand-950 px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-3">
          <LogoMark />
          <span className="font-display text-xl font-bold text-white">SkillProof AI</span>
        </Link>
        <div className="card p-8">
          <h1 className="font-display text-2xl font-bold text-ink-900">
            {isSignin ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-1 text-sm text-ink-500">
            {isSignin
              ? 'Sign in to manage applications or view your skill proof.'
              : 'Create a candidate account to verify your skills and apply for jobs.'}
          </p>
          <div className="mt-6">
            <AuthForm mode={mode} />
          </div>
          <div className="mt-6 flex items-center justify-between text-sm text-ink-500">
            {isSignin ? (
              <Link to="/forgot-password" className="hover:text-ink-700">Forgot password?</Link>
            ) : <span />}
            {isSignin ? (
              <Link to="/signup" className="font-semibold text-brand-600 hover:text-brand-700">Create an account</Link>
            ) : (
              <Link to="/signin" className="font-semibold text-brand-600 hover:text-brand-700">Sign in</Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await resetPassword(email);
      if (result.error) setError(result.error);
      else setSent(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ink-950 via-ink-900 to-brand-950 px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-3">
          <LogoMark />
          <span className="font-display text-xl font-bold text-white">SkillProof AI</span>
        </Link>
        <div className="card p-8">
          <h1 className="font-display text-2xl font-bold text-ink-900">Reset your password</h1>
          {sent ? (
            <p className="mt-4 text-sm leading-relaxed text-ink-600">
              If an account exists for {email}, a password reset link has been sent. Check your inbox.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="reset-email" className="label">Email</label>
                <input
                  id="reset-email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  required
                />
              </div>
              {error && <ErrorBlock message={error} />}
              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
          )}
          <p className="mt-6 text-center text-sm text-ink-500">
            <Link to="/signin" className="font-semibold text-brand-600 hover:text-brand-700">Back to sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function SignInPage() {
  return <AuthCard mode="signin" />;
}

export function SignUpPage() {
  return <AuthCard mode="signup" />;
}

export { AuthProvider };
