import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';

// AdminAthletePayments — for each athlete in an org, show the fee and
// whether they have paid it. "Paid" means a completed Payment exists where
// the payer is that athlete, the recipient is the org owner, and the
// organization is that org.
//
// Data comes from GET /api/organizations/<id>/athlete-payments/ (org owner /
// org coaches only). PaymentViewSet itself stays owner-only — this endpoint
// is the admin's read view, so no permission rule is weakened.
//
// Already wired as a section on SubscribePage (the org is selected there).
// It also works standalone on the coach dashboard:
//   import AdminAthletePayments from './AdminAthletePayments';
//   <AdminAthletePayments organizationId={orgId} organizationName={orgName} />
export default function AdminAthletePayments({ organizationId, organizationName }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!organizationId) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    apiRequest(`/api/organizations/${organizationId}/athlete-payments/`)
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : data.results || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load athlete payments.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [organizationId]);

  if (!organizationId) return null;

  const paidCount = rows.filter((r) => r.paid).length;

  return (
    <section className="mt-6 rounded border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
        Athlete payments{organizationName ? ` — ${organizationName}` : ''}
      </h2>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
        Who has paid the athlete fee, and who hasn&apos;t.
      </p>

      {loading && (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">Loading…</p>
      )}
      {!loading && error && (
        <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}
      {!loading && !error && rows.length === 0 && (
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300">
          No active athletes in this organization yet.
        </p>
      )}
      {!loading && !error && rows.length > 0 && (
        <>
          <p className="mt-3 text-sm font-medium text-neutral-700 dark:text-neutral-300">
            {paidCount} of {rows.length} athlete{rows.length === 1 ? '' : 's'} paid.
          </p>
          <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="bg-neutral-50 text-xs text-neutral-500 dark:bg-neutral-900">
                <tr>
                  <th className="px-4 py-2 font-medium">Athlete</th>
                  <th className="font-medium">Fee</th>
                  <th className="font-medium">Status</th>
                  <th className="font-medium">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-700 dark:divide-neutral-800 dark:text-neutral-300">
                {rows.map((r) => (
                  <tr key={r.athlete_id}>
                    <td className="px-4 py-3">
                      <span className="font-medium text-neutral-900 dark:text-white">{r.username}</span>
                      <span className="block text-xs text-neutral-500 dark:text-neutral-400">{r.email}</span>
                    </td>
                    <td>${parseFloat(r.fee || 0).toFixed(2)}</td>
                    <td>
                      {r.paid ? (
                        <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-950 dark:text-green-300">
                          Paid
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Not paid
                        </span>
                      )}
                    </td>
                    <td>
                      {r.paid ? (
                        <>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            ${parseFloat(r.amount || 0).toFixed(2)}
                          </span>
                          <span className="block text-xs text-neutral-500 dark:text-neutral-400">
                            {r.payment_date ? new Date(r.payment_date).toLocaleDateString() : ''}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
