'use client';

import { useEffect, useState } from 'react';

type NotificationState =
  | 'checking'
  | 'unsupported'
  | 'install_required'
  | 'unconfigured'
  | 'disabled'
  | 'enabling'
  | 'enabled'
  | 'disabling'
  | 'blocked'
  | 'error';

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';

function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const legacyStandalone = (navigator as Navigator & { standalone?: boolean })
    .standalone;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    legacyStandalone === true
  );
}

function detectState(): NotificationState {
  if (!VAPID_PUBLIC_KEY) return 'unconfigured';
  if (isAppleMobileDevice() && !isStandaloneApp()) return 'install_required';
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator) ||
    typeof PushManager === 'undefined' ||
    typeof Notification === 'undefined'
  ) {
    return 'unsupported';
  }
  return 'checking';
}

function decodeVapidKey(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function registerPushWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

async function callSubscriptionEndpoint(
  method: 'POST' | 'DELETE',
  body: unknown
): Promise<void> {
  const response = await fetch('/api/push/subscriptions', {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error('Notification preferences could not be saved.');
  }
}

export function PushNotificationSettings() {
  // Keep the server and first client render identical; browser capability is
  // resolved after hydration because navigator/window do not exist on SSR.
  const [state, setState] = useState<NotificationState>('checking');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    const capability = detectState();
    if (capability !== 'checking') {
      setState(capability);
      return;
    }

    void registerPushWorker()
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (!cancelled) setState(subscription ? 'enabled' : 'disabled');
      })
      .catch(() => {
        if (!cancelled) {
          setState('error');
          setMessage('Notifications could not be checked. Please try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function enableNotifications(): Promise<void> {
    setMessage('');
    const capability = detectState();
    if (capability === 'install_required' || capability === 'unconfigured') {
      setState(capability);
      return;
    }
    if (capability === 'unsupported') {
      setState('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      setState('blocked');
      return;
    }

    setState('enabling');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState('blocked');
        return;
      }
      const registration = await registerPushWorker();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(VAPID_PUBLIC_KEY) as BufferSource,
      });
      await callSubscriptionEndpoint('POST', subscription.toJSON());
      setState('enabled');
    } catch (error) {
      setState('error');
      setMessage(
        error instanceof Error
          ? error.message
          : 'Notifications could not be enabled. Please try again.'
      );
    }
  }

  async function disableNotifications(): Promise<void> {
    setMessage('');
    setState('disabling');
    try {
      const registration = await registerPushWorker();
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await callSubscriptionEndpoint('DELETE', {
          endpoint: subscription.endpoint,
        });
        await subscription.unsubscribe();
      }
      setState('disabled');
    } catch (error) {
      setState('error');
      setMessage(
        error instanceof Error
          ? error.message
          : 'Notifications could not be disabled. Please try again.'
      );
    }
  }

  const busy = state === 'enabling' || state === 'disabling';
  const unavailable =
    state === 'unsupported' ||
    state === 'install_required' ||
    state === 'unconfigured';

  return (
    <section
      aria-labelledby="notification-settings-heading"
      data-component="PushNotificationSettings"
      className="rounded-3xl border border-[color:rgb(212_203_197_/_0.75)] bg-card p-6 shadow-[0_12px_28px_rgba(61,53,48,0.06)]"
    >
      <div className="space-y-2">
        <p className="font-body text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Admin notifications
        </p>
        <h2
          id="notification-settings-heading"
          className="font-heading-display text-2xl font-light text-foreground"
        >
          Approval and share alerts
        </h2>
        <p className="max-w-2xl font-body text-sm leading-6 text-muted-foreground">
          Get a push notification when a new member requests access or someone
          shares a design with the studio.
        </p>
      </div>

      <div aria-live="polite" className="mt-4 space-y-3">
        {state === 'install_required' ? (
          <p className="font-body text-sm leading-6 text-foreground">
            On iPad, first use Share → Add to Home Screen, then open the Home
            Screen app and enable notifications here.
          </p>
        ) : null}
        {state === 'unconfigured' ? (
          <p className="font-body text-sm leading-6 text-muted-foreground">
            Push notifications are not configured for this deployment yet.
          </p>
        ) : null}
        {state === 'unsupported' ? (
          <p className="font-body text-sm leading-6 text-muted-foreground">
            This browser does not support secure web push notifications. Try
            Android Chrome or an iPad Home Screen app.
          </p>
        ) : null}
        {state === 'blocked' ? (
          <p className="font-body text-sm leading-6 text-destructive">
            Notifications are blocked. Allow them for this site in your browser
            settings, then try again.
          </p>
        ) : null}
        {message ? (
          <p className="font-body text-sm leading-6 text-destructive">
            {message}
          </p>
        ) : null}
      </div>

      {!unavailable && state !== 'checking' ? (
        <button
          type="button"
          onClick={() =>
            void (state === 'enabled'
              ? disableNotifications()
              : enableNotifications())
          }
          disabled={busy}
          style={
            state === 'enabled'
              ? undefined
              : { background: 'var(--gradient-signature)' }
          }
          className={[
            'mt-5 min-h-11 rounded-xl px-5 font-body text-sm font-semibold shadow-[0_6px_16px_rgba(107,63,94,0.2)] transition-[filter,box-shadow,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100',
            state === 'enabled'
              ? 'bg-primary text-primary-foreground hover:bg-[color:rgb(91_50_79)]'
              : 'text-foreground hover:brightness-95 hover:shadow-[0_8px_20px_rgba(107,63,94,0.28)] active:translate-y-px',
          ].join(' ')}
        >
          {state === 'enabled'
            ? busy
              ? 'Disabling…'
              : 'Disable notifications'
            : busy
              ? 'Enabling…'
              : 'Enable notifications'}
        </button>
      ) : null}
    </section>
  );
}
