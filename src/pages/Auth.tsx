import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '../lib/auth';
import { LogoMark, ErrorBlock } from '../components/ui';

function AuthForm({ mode }: { mode: 'signin' | 'signup' }) {
  const { signIn, signUp } = useAuth();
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
        navigate('/dashboard', { replace: true });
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
              ? 'Sign in to view your Skill Authenticity reports.'
              : 'Get verifiable, explainable proof of your real skills.'}
          </p>
          <div className="mt-6">
            <AuthForm mode={mode} />
          </div>
          <p className="mt-6 text-center text-sm text-ink-500">
            {isSignin ? (
              <>New here? <Link to="/signup" className="font-semibold text-brand-600 hover:text-brand-700">Create an account</Link></>
            ) : (
              <>Already have an account? <Link to="/signin" className="font-semibold text-brand-600 hover:text-brand-700">Sign in</Link></>
            )}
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
