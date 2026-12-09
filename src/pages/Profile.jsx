import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { apiRequest } from '../services/api.js';
import { getCsrfToken } from '../services/authService.js';
import MyInvites from '../components/MyInvites.jsx';

const inputCls =
  'w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 placeholder:text-neutral-400 focus:border-purple-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:focus:border-purple-400';

const btnPrimaryCls =
  'rounded bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50 dark:bg-purple-500 dark:text-neutral-950 dark:hover:bg-purple-400';

export default function Profile() {
  const { user, role, refreshUser } = useAuth();

  // --- Edit profile ---
  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Fill the form once the session user loads (and after a save refreshes it).
  useEffect(() => {
    if (user) {
      setFirstName(user.first_name || '');
      setLastName(user.last_name || '');
      setBio(user.bio || '');
    }
  }, [user]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileMsg('');
    setProfileError('');
    setSavingProfile(true);
    try {
      const csrfToken = await getCsrfToken();
      // First / last name live on the Django user.
      await apiRequest('/api/auth/user/', {
        method: 'PATCH',
        body: { first_name: firstName.trim(), last_name: lastName.trim() },
        csrfToken,
      });
      // Bio lives on the profile.
      await apiRequest(`/api/profiles/${user.profileId}/`, {
        method: 'PATCH',
        body: { bio: bio.trim() },
        csrfToken,
      });
      await refreshUser();
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileError(err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  // --- Change password ---
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword1, setNewPassword1] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  async function handleChangePassword(e) {
    e.preventDefault();
    setPasswordMsg('');
    setPasswordError('');
    if (newPassword1 !== newPassword2) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const csrfToken = await getCsrfToken();
      await apiRequest('/api/auth/password/change/', {
        method: 'POST',
        body: {
          old_password: oldPassword,
          new_password1: newPassword1,
          new_password2: newPassword2,
        },
        csrfToken,
      });
      setOldPassword('');
      setNewPassword1('');
      setNewPassword2('');
      setPasswordMsg('Password changed.');
    } catch (err) {
      const data = err.data || {};
      const detail =
        data.new_password1?.join(' ') ||
        data.new_password2?.join(' ') ||
        data.old_password?.join(' ') ||
        data.detail ||
        err.message;
      setPasswordError(detail || 'Could not change password.');
    } finally {
      setSavingPassword(false);
    }
  }

  // --- Quick links (role-aware) ---
  const dashboardPath =
    role === 'coach'
      ? '/coach/dashboard'
      : role === 'admin'
        ? '/admin/dashboard'
        : '/athlete/dashboard';

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold text-purple-900 dark:text-white">My Profile</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
          View and update your RepLab account.
        </p>
      </header>

      {role === 'athlete' && <MyInvites />}

      {/* Account information (read-only) */}
      <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          Account Information
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">User ID</dt>
            <dd className="mt-0.5 text-neutral-900 dark:text-white">{user?.pk}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Username</dt>
            <dd className="mt-0.5 text-neutral-900 dark:text-white">{user?.username}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Email</dt>
            <dd className="mt-0.5 text-neutral-900 dark:text-white">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Account Role</dt>
            <dd className="mt-0.5 capitalize text-neutral-900 dark:text-white">{role}</dd>
          </div>
        </dl>
      </section>

      {/* Edit profile */}
      <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          Edit Profile
        </h2>
        <form onSubmit={handleSaveProfile} className="mt-3 space-y-4">
          <div>
            <label htmlFor="profile-first-name" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              First Name
            </label>
            <input
              id="profile-first-name"
              type="text"
              className={inputCls}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
            />
          </div>
          <div>
            <label htmlFor="profile-last-name" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Last Name
            </label>
            <input
              id="profile-last-name"
              type="text"
              className={inputCls}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last name"
            />
          </div>
          <div>
            <label htmlFor="profile-bio" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Biography
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              className={inputCls}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell your athletes a little about yourself…"
            />
          </div>
          {profileError && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {profileError}
            </p>
          )}
          {profileMsg && (
            <p role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
              {profileMsg}
            </p>
          )}
          <button type="submit" disabled={savingProfile} className={btnPrimaryCls}>
            {savingProfile ? 'Saving…' : 'Save Profile'}
          </button>
        </form>
      </section>

      {/* Change password */}
      <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          Change Password
        </h2>
        <form onSubmit={handleChangePassword} className="mt-3 space-y-4">
          <div>
            <label htmlFor="profile-old-password" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Current Password
            </label>
            <input
              id="profile-old-password"
              type="password"
              className={inputCls}
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              placeholder="Current password"
              autoComplete="current-password"
              required
            />
          </div>
          <div>
            <label htmlFor="profile-new-password1" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              New Password
            </label>
            <input
              id="profile-new-password1"
              type="password"
              className={inputCls}
              value={newPassword1}
              onChange={(e) => setNewPassword1(e.target.value)}
              placeholder="New password"
              autoComplete="new-password"
              required
            />
          </div>
          <div>
            <label htmlFor="profile-new-password2" className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Confirm New Password
            </label>
            <input
              id="profile-new-password2"
              type="password"
              className={inputCls}
              value={newPassword2}
              onChange={(e) => setNewPassword2(e.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              required
            />
          </div>
          {passwordError && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {passwordError}
            </p>
          )}
          {passwordMsg && (
            <p role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
              {passwordMsg}
            </p>
          )}
          <button type="submit" disabled={savingPassword} className={btnPrimaryCls}>
            {savingPassword ? 'Changing…' : 'Change Password'}
          </button>
        </form>
      </section>

      {/* Quick links */}
      <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
          Quick Links
        </h2>
        <nav className="mt-3 flex flex-wrap gap-2" aria-label="Profile quick links">
          <Link
            to={dashboardPath}
            className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
          >
            Dashboard
          </Link>
          {role === 'athlete' && (
            <>
              <Link
                to="/athlete/today"
                className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
              >
                Today
              </Link>
              <Link
                to="/athlete/history"
                className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
              >
                History
              </Link>
            </>
          )}
          {role === 'coach' && (
            <>
              <Link
                to="/coach/athletes"
                className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
              >
                Athletes
              </Link>
              <Link
                to="/coach/programs"
                className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
              >
                Programs
              </Link>
            </>
          )}
          {(role === 'athlete' || role === 'coach') && (
            <Link
              to="/schedule"
              className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
            >
              Schedule
            </Link>
          )}
          <Link
            to="/exercises"
            className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
          >
            Exercises
          </Link>
          <Link
            to="/checkout"
            className="rounded bg-purple-50 px-3 py-1.5 text-sm font-medium text-purple-900 hover:bg-purple-100 dark:bg-neutral-800 dark:text-purple-300 dark:hover:bg-neutral-700"
          >
            Checkout
          </Link>
        </nav>
      </section>

      <p className="mt-6">
        <Link
          to="/dashboard"
          className="text-sm font-medium text-purple-700 hover:underline dark:text-purple-400"
        >
          ← Back to Dashboard
        </Link>
      </p>
    </main>
  );
}
