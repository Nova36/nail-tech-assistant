import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { PushNotificationSettings } from '@/components/notifications/PushNotificationSettings';
import {
  GENERATION_CREDIT_MICROS,
  getCurrentUsage,
  getMembership,
  listAccessRequests,
} from '@/lib/auth/access';
import { getSessionFromCookieString } from '@/lib/firebase/session';

import { updateMemberAction } from './actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function dollars(micros: number): string {
  return (micros / 1_000_000).toFixed(2);
}

export default async function MembersPage() {
  const session = await getSessionFromCookieString(
    (await cookies()).get('session')?.value
  );
  if (!session) redirect('/login');
  const membership = await getMembership(session);
  if (!membership || membership.role !== 'admin') redirect('/');

  const requests = await listAccessRequests(session);
  const usages = await Promise.all(
    requests.map((request) =>
      request.memberUid
        ? getCurrentUsage(request.memberUid)
        : Promise.resolve(null)
    )
  );

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
        <p className="font-body text-[11px] font-semibold uppercase tracking-[0.24em] text-primary">
          Studio administration
        </p>
        <h1 className="font-heading-display text-4xl font-light tracking-[-0.03em] text-foreground sm:text-5xl">
          Member access
        </h1>
        <p className="max-w-2xl font-body text-sm leading-6 text-muted-foreground">
          Approve new accounts, suspend access, and set each member&apos;s
          monthly AI allowance. One generation credit reserves $0.08, so a $1.00
          allowance provides 12 generations.
        </p>
      </header>

      <PushNotificationSettings />

      <section className="overflow-hidden rounded-3xl border border-[color:rgb(212_203_197_/_0.75)] bg-card shadow-[0_16px_40px_rgba(61,53,48,0.08)]">
        <div className="grid gap-px bg-[color:rgb(212_203_197_/_0.65)]">
          {requests.length === 0 ? (
            <p className="bg-card p-8 font-body text-sm text-muted-foreground">
              No access requests yet.
            </p>
          ) : (
            requests.map((request, index) => {
              const usage = usages[index];
              const possibleGenerations = Math.floor(
                request.monthlyBudgetMicros / GENERATION_CREDIT_MICROS
              );
              return (
                <article
                  key={request.id}
                  className="grid gap-5 bg-card p-6 lg:grid-cols-[1fr_auto] lg:items-center"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-body text-base font-semibold text-foreground">
                        {request.email}
                      </h2>
                      <span className="rounded-full bg-[color:rgb(107_63_94_/_0.10)] px-2.5 py-1 font-body text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
                        {request.role}
                      </span>
                      <span className="rounded-full bg-[color:rgb(201_169_110_/_0.18)] px-2.5 py-1 font-body text-[10px] font-semibold uppercase tracking-[0.12em] text-foreground/75">
                        {request.status}
                      </span>
                    </div>
                    <p className="font-body text-xs text-muted-foreground">
                      {usage?.generationCount ?? 0} of {possibleGenerations}{' '}
                      generation credits used this month · $
                      {dollars(usage?.chargedMicros ?? 0)} reserved
                    </p>
                  </div>

                  <form
                    action={updateMemberAction}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <input type="hidden" name="requestId" value={request.id} />
                    <label className="space-y-1 font-body text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                      Monthly USD
                      <input
                        name="monthlyBudgetDollars"
                        type="number"
                        min="0.08"
                        max="1.00"
                        step="0.01"
                        defaultValue={dollars(request.monthlyBudgetMicros)}
                        className="block min-h-10 w-28 rounded-lg border border-[color:rgb(212_203_197_/_0.95)] bg-white px-3 text-sm font-normal tracking-normal text-foreground outline-none focus:border-primary"
                      />
                    </label>
                    <label className="space-y-1 font-body text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                      Access
                      <select
                        name="status"
                        defaultValue={request.status}
                        className="block min-h-10 rounded-lg border border-[color:rgb(212_203_197_/_0.95)] bg-white px-3 text-sm font-normal normal-case tracking-normal text-foreground outline-none focus:border-primary"
                      >
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                        <option value="suspended">Suspended</option>
                        <option value="denied">Denied</option>
                      </select>
                    </label>
                    <button
                      type="submit"
                      style={{ background: 'var(--gradient-signature)' }}
                      className="min-h-10 rounded-lg px-4 font-body text-sm font-semibold text-foreground shadow-[0_4px_12px_rgba(107,63,94,0.16)] transition-[filter,box-shadow,transform] hover:brightness-95 hover:shadow-[0_6px_16px_rgba(107,63,94,0.24)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100 disabled:hover:shadow-[0_4px_12px_rgba(107,63,94,0.16)]"
                    >
                      Save
                    </button>
                  </form>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
