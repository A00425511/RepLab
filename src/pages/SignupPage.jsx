import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Nav from '../components/Nav';

export default function SignupPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password1, setPassword1] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password1 !== password2) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/registration/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password1, password2 }),
      });
      const data = await res.json();
      if (!res.ok) {
        const firstFieldError = Object.values(data || {}).flat()[0];
        setError(
          typeof firstFieldError === 'string'
            ? firstFieldError
            : 'Sign up failed — check the form and try again.'
        );
        return;
      }
      if (data.access) localStorage.setItem('replab-access', data.access);
      if (data.refresh) localStorage.setItem('replab-refresh', data.refresh);
      navigate('/');
    } catch {
      setError('Could not reach the server. Is Django running?');
    } finally {
      setBusy(false);
    }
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
