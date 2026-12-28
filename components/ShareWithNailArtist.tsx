'use client';

import { useActionState, useEffect, useRef } from 'react';

import {
  shareWithArtistAction,
  type ShareWithArtistState,
} from '@/app/(authenticated)/design/[designId]/share-actions';

const INITIAL_STATE: ShareWithArtistState = { status: 'idle' };

export function ShareWithNailArtist({
  designId,
  generationId,
}: {
  designId: string;
  generationId: string;
}) {
  const [state, action, pending] = useActionState(
    shareWithArtistAction,
    INITIAL_STATE
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === 'success') formRef.current?.reset();
  }, [state.status]);

  return (
    <details className="rounded-[24px] border border-border/70 bg-card/70 p-5 shadow-[0_14px_34px_rgba(61,53,48,0.07)]">
      <summary className="cursor-pointer list-none font-body text-sm font-semibold text-primary">
        Share with Nail Artist
      </summary>
      <form ref={formRef} action={action} className="mt-4 space-y-4">
        <input type="hidden" name="designId" value={designId} />
        <input type="hidden" name="generationId" value={generationId} />
        <label className="block space-y-2">
          <span className="font-body text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Notes for the artist
          </span>
          <textarea
            name="notes"
            required
            maxLength={2000}
            rows={4}
            placeholder="Tell Stormi what you like, what to change, or anything she should know before your appointment."
            className="w-full resize-y rounded-xl border border-border bg-white px-4 py-3 font-body text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-[color:rgb(107_63_94_/_0.16)]"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            style={{ background: 'var(--gradient-signature)' }}
            className="min-h-11 rounded-xl px-5 font-body text-sm font-semibold text-foreground shadow-[0_4px_12px_rgba(107,63,94,0.16)] transition-[filter,box-shadow,transform] hover:brightness-95 hover:shadow-[0_6px_16px_rgba(107,63,94,0.24)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100 disabled:hover:shadow-[0_4px_12px_rgba(107,63,94,0.16)]"
          >
            {pending ? 'Sharing…' : 'Send to Nail Artist'}
          </button>
          <p
            aria-live="polite"
            className={`font-body text-sm ${
              state.status === 'error'
                ? 'text-destructive'
                : 'text-muted-foreground'
            }`}
          >
            {state.status === 'idle' ? '' : state.message}
          </p>
        </div>
      </form>
    </details>
  );
}
