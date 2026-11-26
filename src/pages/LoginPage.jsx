import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Nav from '../components/Nav';

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          data?.non_field_errors?.[0] ||
            'Login failed — check your username and password.'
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
        <h1 className="text-3xl font-bold text-purple-900 dark:text-white">Log in</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-username" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Username
            </label>
            <input
              id="login-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={inputCls}
              autoComplete="username"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
              autoComplete="current-password"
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
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-300">
          No account?{' '}
          <Link to="/signup" className="font-medium text-purple-700 hover:underline dark:text-purple-400">
            Sign up
          </Link>
        </p>
      </main>
    </div>
  );
}
