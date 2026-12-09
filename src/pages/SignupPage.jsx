import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Nav from '../components/Nav';

// Adapted for PR #4 (Mo's auth): registration goes through the shared
// AuthContext, which fetches the CSRF token and posts to
// /api/auth/registration/ with it. No token is saved to localStorage —
// auth rides on the cookie dj-rest-auth sets, and the context keeps the
// session + role in sync for ProtectedRoute.
// Requires PR #4 merged (src/context, src/hooks/useAuth, src/services).
export default function SignupPage() {
  const { register, isAuthenticated, isLoading, busy } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password1, setPassword1] = useState('');
  const [password2, setPassword2] = useState('');
  const [role, setRole] = useState('athlete');
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password1 !== password2) {
      setError('Passwords do not match.');
      return;
    }
    try {
      await register({
        username: username.trim(),
        email,
        password1,
        password2,
        role,
      });
    } catch (err) {
      const firstFieldError = err.data
        ? Object.values(err.data).flat()[0]
        : null;
      setError(
        typeof firstFieldError === 'string'
          ? firstFieldError
          : err.message || 'Sign up failed — check the form and try again.'
      );
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white dark:bg-neutral-950">
        <Nav />
        <main className="mx-auto max-w-md px-4 py-16">
          <p role="status" className="text-neutral-600 dark:text-neutral-300">
            Checking your session…
          </p>
        </main>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const inputCls =
    'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';

  return (
    <div className="min-h-screen bg-white dark:bg-neutral-950">
      <Nav />
      <main className="mx-auto max-w-md px-4 py-16">
        <h1 className="text-3xl font-bold text-purple-900 dark:text-white">Sign up</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <span className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              I am signing up as
            </span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account type">
              {[
                { value: 'coach', label: "I'm a coach" },
                { value: 'athlete', label: "I'm an athlete" },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={role === option.value}
                  disabled={busy}
                  onClick={() => setRole(option.value)}
                  className={
                    role === option.value
                      ? 'rounded border border-purple-700 bg-purple-700 px-4 py-2.5 font-semibold text-white dark:border-purple-500 dark:bg-purple-500 dark:text-neutral-950'
                      : 'rounded border border-neutral-300 px-4 py-2.5 font-medium text-neutral-700 hover:border-purple-700 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-purple-400'
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              {role === 'coach'
                ? 'Coaches create an organization and subscribe to a plan.'
                : 'Athletes join an organization by accepting a coach invite.'}
            </p>
          </div>
          <div>
            <label htmlFor="signup-username" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Username
            </label>
            <input
              id="signup-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={inputCls}
              autoComplete="username"
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="signup-email" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
              autoComplete="email"
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="signup-password1" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Password
            </label>
            <input
              id="signup-password1"
              type="password"
              required
              value={password1}
              onChange={(e) => setPassword1(e.target.value)}
              className={inputCls}
              autoComplete="new-password"
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="signup-password2" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Confirm password
            </label>
            <input
              id="signup-password2"
              type="password"
              required
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              className={inputCls}
              autoComplete="new-password"
              disabled={busy}
            />
          </div>
          {error && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded bg-purple-700 px-4 py-2.5 font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400"
          >
            {busy ? 'Creating account…' : 'Sign up'}
          </button>
        </form>
        <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-purple-700 hover:underline dark:text-purple-400">
            Log in
          </Link>
        </p>
      </main>
    </div>
  );
}
