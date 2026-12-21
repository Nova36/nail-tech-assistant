'use client';

import { useActionState, useEffect, useRef, useState } from 'react';

import { loginAction, type LoginActionState } from './actions';

const initialState: LoginActionState = { status: 'idle' };

type GoogleSignInState =
  | { status: 'idle' }
  | { status: 'signing_in' }
  | { status: 'requested' }
  | { status: 'error'; message: string };

function BrandMark() {
  return (
    <svg
      viewBox="0 0 240 80"
      aria-hidden="true"
      className="h-auto w-[168px]"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g transform="translate(8, 4)">
        <rect x="5" y="0" width="14" height="9" rx="2" fill="#D4A5A8" />
        <rect x="8" y="9" width="8" height="7" fill="#6B3F5E" />
        <polygon
          points="3,16 0,22 0,68 12,72 24,68 24,22 21,16"
          fill="#6B3F5E"
        />
        <polygon
          points="12,18 21,22 24,68 12,72"
          fill="rgba(250,247,242,0.1)"
        />
      </g>
      <text
        x="36"
        y="42"
        fill="#6B3F5E"
        fontFamily="'Fraunces',Georgia,serif"
        fontSize="18"
        fontWeight="400"
      >
        Nail
      </text>
      <text
        x="36"
        y="63"
        fill="#6B3F5E"
        fontFamily="'Fraunces',Georgia,serif"
        fontSize="18"
        fontWeight="400"
      >
        Tech Assistant
      </text>
    </svg>
  );
}

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(
    (currentState: LoginActionState, formData: FormData) =>
      loginAction(currentState, formData),
    initialState
  );
  const [email, setEmail] = useState('');
  const [googleState, setGoogleState] = useState<GoogleSignInState>({
    status: 'idle',
  });
  const sentHeadingRef = useRef<HTMLHeadingElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.status === 'sent') {
      localStorage.setItem('emailForSignIn', email.trim());
      sentHeadingRef.current?.focus();
      return;
    }

    if (state.status === 'rejected') {
      emailInputRef.current?.focus();
    }
  }, [email, state.status]);

  async function signInWithGoogle(): Promise<void> {
    setGoogleState({ status: 'signing_in' });

    try {
      const { getAuth, GoogleAuthProvider, signInWithPopup, signOut } =
        await import('firebase/auth');
      const { createBrowserFirebaseClient } =
        await import('@/lib/firebase/client');

      const auth = getAuth(createBrowserFirebaseClient());
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, provider);
      const idToken = await credential.user.getIdToken();
      const response = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        credentials: 'include',
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        await signOut(auth).catch(() => undefined);

        if (response.status === 403 && payload?.error === 'not_allowed') {
          setGoogleState({ status: 'requested' });
          return;
        }

        setGoogleState({
          status: 'error',
          message:
            payload?.message ??
            'Could not establish a session. Please try again.',
        });
        return;
      }

      window.location.replace('/');
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user') {
        setGoogleState({ status: 'idle' });
        return;
      }

      const message =
        code === 'auth/popup-blocked'
          ? 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.'
          : code === 'auth/network-request-failed'
            ? 'A network error blocked Google sign-in. Check your connection and try again.'
            : 'Google sign-in could not be completed. Please try again.';
      setGoogleState({ status: 'error', message });
    }
  }

  return (
    <section className="relative overflow-hidden rounded-[28px] border border-[color:rgb(212_203_197_/_0.7)] bg-background/85 shadow-[0_20px_60px_rgba(61,53,48,0.14)] backdrop-blur-sm">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(135deg,rgba(232,213,224,0.88)_0%,rgba(201,180,201,0.55)_40%,rgba(212,168,176,0.4)_70%,rgba(232,201,160,0.45)_100%)]"
      />
      <div className="absolute inset-x-8 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(201,169,110,0.9),transparent)]" />

      <div className="relative flex flex-col gap-8 px-7 py-8 sm:px-10 sm:py-10">
        <div className="flex flex-col items-center gap-5 text-center">
          <div className="rounded-full bg-background/80 p-4 shadow-[0_8px_24px_rgba(61,53,48,0.08)] ring-1 ring-[color:rgb(212_203_197_/_0.8)]">
            <BrandMark />
          </div>
          <div className="space-y-3">
            <p className="font-body text-[11px] font-medium uppercase tracking-[0.28em] text-muted-foreground">
              Private Studio Access
            </p>
            <h1 className="font-heading-display text-4xl font-light tracking-[-0.03em] text-foreground sm:text-[44px]">
              Welcome <span className="italic text-primary">back.</span>
            </h1>
            <p className="mx-auto max-w-sm font-body text-sm leading-6 text-muted-foreground">
              Continue with Google or a secure email link to enter your curated
              nail design studio.
            </p>
          </div>
        </div>

        {state.status === 'sent' ||
        state.status === 'requested' ||
        googleState.status === 'requested' ? (
          <div className="rounded-[24px] border border-[color:rgb(201_169_110_/_0.35)] bg-background/90 p-6 text-center shadow-[0_12px_32px_rgba(61,53,48,0.08)]">
            <p className="mb-3 font-body text-[11px] font-medium uppercase tracking-[0.24em] text-primary">
              {state.status === 'sent'
                ? 'Sign-In Link Sent'
                : 'Request Received'}
            </p>
            <h2
              ref={sentHeadingRef}
              tabIndex={-1}
              className="font-heading-display text-3xl font-normal text-foreground outline-none"
            >
              {state.status === 'sent'
                ? 'Check your inbox'
                : 'Approval pending'}
            </h2>
            <p className="mt-4 font-body text-sm leading-6 text-muted-foreground">
              {state.status === 'sent'
                ? 'Check your email for a secure sign-in link. The link expires in about an hour.'
                : 'The studio owner will review your request. Once approved, return here and sign in again.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <button
              type="button"
              disabled={googleState.status === 'signing_in' || pending}
              onClick={() => void signInWithGoogle()}
              className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-[color:rgb(212_203_197_/_0.95)] bg-white px-4 py-3 font-body text-sm font-medium text-foreground shadow-[0_1px_3px_rgba(61,53,48,0.06)] transition hover:bg-background focus:outline-none focus:ring-2 focus:ring-[color:rgb(107_63_94_/_0.18)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
                <path
                  fill="#4285F4"
                  d="M21.6 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.38a4.6 4.6 0 0 1-2 3.02v2.53h3.24c1.9-1.75 2.98-4.33 2.98-7.39Z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 4.98-.9 6.63-2.38l-3.24-2.53c-.9.6-2.05.96-3.39.96-2.61 0-4.83-1.77-5.62-4.14H3.03v2.61A10 10 0 0 0 12 22Z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.38 13.91A6.02 6.02 0 0 1 6.07 12c0-.66.11-1.3.31-1.91V7.48H3.03A10 10 0 0 0 2 12c0 1.61.39 3.14 1.03 4.52l3.35-2.61Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.95c1.47 0 2.79.5 3.82 1.5l2.88-2.88A9.65 9.65 0 0 0 12 2a10 10 0 0 0-8.97 5.48l3.35 2.61C7.17 7.72 9.39 5.95 12 5.95Z"
                />
              </svg>
              {googleState.status === 'signing_in'
                ? 'Signing in…'
                : 'Continue with Google'}
            </button>

            <div aria-live="polite" className="min-h-6">
              {googleState.status === 'error' ? (
                <p className="font-body text-sm text-destructive">
                  {googleState.message}
                </p>
              ) : null}
            </div>

            <div className="flex items-center gap-3" aria-hidden="true">
              <div className="h-px flex-1 bg-[color:rgb(212_203_197_/_0.8)]" />
              <span className="font-body text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                Or use email
              </span>
              <div className="h-px flex-1 bg-[color:rgb(212_203_197_/_0.8)]" />
            </div>

            <form action={formAction} className="space-y-5">
              <div className="space-y-2">
                <label
                  htmlFor="email"
                  className="block font-body text-[12px] font-medium uppercase tracking-[0.18em] text-muted-foreground"
                >
                  Email
                </label>
                <input
                  ref={emailInputRef}
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-[color:rgb(212_203_197_/_0.95)] bg-white px-4 py-3 font-body text-[15px] text-foreground shadow-[0_1px_3px_rgba(61,53,48,0.06)] outline-none transition focus:border-primary focus:ring-2 focus:ring-[color:rgb(107_63_94_/_0.18)]"
                  placeholder="you@example.com"
                />
              </div>

              <div aria-live="polite" className="min-h-6">
                {state.status === 'rejected' ? (
                  <p className="font-body text-sm text-destructive">
                    {state.message}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={pending || googleState.status === 'signing_in'}
                className="flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 font-body text-sm font-medium tracking-[0.08em] text-primary-foreground transition hover:bg-[color:rgb(91_50_79)] focus:outline-none focus:ring-2 focus:ring-[color:rgb(107_63_94_/_0.28)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pending ? 'Checking access…' : 'Continue with Email'}
              </button>

              <p className="text-center font-body text-[12px] leading-5 text-muted-foreground">
                Every new account requires studio-owner approval.
              </p>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
