import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getMembership } from '@/lib/auth/access';
import { getSessionFromCookieString } from '@/lib/firebase/session';
import { listArtistShares } from '@/lib/shares';

import { markArtistShareReviewedAction } from './actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function ArtistSharesPage() {
  const session = await getSessionFromCookieString(
    (await cookies()).get('session')?.value
  );
  if (!session) redirect('/login');
  const membership = await getMembership(session);
  if (!membership || membership.role !== 'admin') redirect('/');
  const shares = await listArtistShares(session);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="space-y-3">
        <p className="font-body text-[11px] font-semibold uppercase tracking-[0.24em] text-primary">
          Studio administration
        </p>
        <h1 className="font-heading-display text-4xl font-light tracking-[-0.03em] text-foreground sm:text-5xl">
          Shared designs
        </h1>
        <p className="font-body text-sm text-muted-foreground">
          Designs and appointment notes sent directly to the nail artist.
        </p>
      </header>

      {shares.length === 0 ? (
        <div className="rounded-3xl border border-border bg-card p-8 font-body text-sm text-muted-foreground">
          No designs have been shared yet.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {shares.map((share) => (
            <article
              key={share.id}
              className="overflow-hidden rounded-3xl border border-border bg-card shadow-[0_14px_36px_rgba(61,53,48,0.08)]"
            >
              {share.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={share.imageUrl}
                  alt={share.designName}
                  className="aspect-square w-full bg-[color:rgb(240_235_227)] object-contain"
                />
              ) : (
                <div className="flex aspect-square items-center justify-center bg-[color:rgb(240_235_227)] font-body text-sm text-muted-foreground">
                  Image unavailable
                </div>
              )}
              <div className="space-y-4 p-5">
                <div>
                  <h2 className="font-heading-display text-2xl text-foreground">
                    {share.designName}
                  </h2>
                  <p className="mt-1 font-body text-xs text-muted-foreground">
                    {share.submitterName} · {share.submitterEmail}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="rounded-full bg-[color:rgb(201_169_110_/_0.18)] px-3 py-1 font-body text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground/75">
                    {share.status === 'reviewed' ? 'Reviewed' : 'Needs review'}
                  </span>
                  {share.status !== 'reviewed' ? (
                    <form action={markArtistShareReviewedAction}>
                      <input type="hidden" name="shareId" value={share.id} />
                      <button
                        type="submit"
                        className="min-h-10 rounded-lg border border-primary/30 px-3 font-body text-xs font-medium text-primary transition hover:bg-primary/5"
                      >
                        Mark reviewed
                      </button>
                    </form>
                  ) : null}
                </div>
                <div className="rounded-2xl bg-[color:rgb(240_235_227_/_0.72)] p-4">
                  <p className="font-body text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Notes
                  </p>
                  <p className="mt-2 whitespace-pre-wrap font-body text-sm leading-6 text-foreground">
                    {share.notes}
                  </p>
                </div>
                <time className="block font-body text-[11px] text-muted-foreground">
                  {new Intl.DateTimeFormat('en-US', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'America/Chicago',
                  }).format(new Date(share.createdAt))}
                </time>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
