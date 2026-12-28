'use server';

import { requestOrCheckAccess } from '@/lib/auth/access';
import { env } from '@/lib/env';

export type LoginActionState =
  | { status: 'idle' }
  | { status: 'sent' }
  | { status: 'requested' }
  | {
      status: 'rejected';
      message: string;
      reason?: 'not_allowed' | 'invalid_format';
    };

export async function loginAction(
  prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState>;
export async function loginAction(
  formData: FormData
): Promise<LoginActionState>;
export async function loginAction(
  prevStateOrFormData: FormData | LoginActionState,
  maybeFormData?: FormData
): Promise<LoginActionState> {
  const formData =
    prevStateOrFormData instanceof FormData
      ? prevStateOrFormData
      : maybeFormData;

  if (!(formData instanceof FormData)) {
    return {
      status: 'rejected',
      message: 'Please enter a valid email address.',
      reason: 'invalid_format',
    };
  }

  const email = String(formData.get('email') ?? '').trim();
  const gate = await requestOrCheckAccess(email);

  if (!gate.ok) {
    return {
      status: 'rejected',
      message: 'Please enter a valid email address.',
      reason: 'invalid_format',
    };
  }

  if (gate.status === 'pending') return { status: 'requested' };
  if (gate.status === 'suspended' || gate.status === 'denied') {
    return {
      status: 'rejected',
      message: 'Only the configured email can sign in.',
    };
  }

  try {
    const { getAuth, sendSignInLinkToEmail, connectAuthEmulator } =
      await import('firebase/auth');
    const { createBrowserFirebaseClient } =
      await import('@/lib/firebase/client');
    const app = createBrowserFirebaseClient();
    const auth = getAuth(app);

    const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    if (emulatorHost) {
      try {
        connectAuthEmulator(auth, `http://${emulatorHost}`, {
          disableWarnings: true,
        });
      } catch {
        // Already connected on a prior request — connectAuthEmulator throws
        // if the auth instance is reused after first configuration. Safe to
        // ignore; the existing connection remains valid.
      }
    }

    await sendSignInLinkToEmail(auth, email, {
      url: `${env.APP_URL}/login/finish`,
      handleCodeInApp: true,
    });

    return { status: 'sent' };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : String(error);
    console.error('[loginAction] sendSignInLinkToEmail failed', {
      code,
      message,
      continueUrl: `${env.APP_URL}/login/finish`,
    });
    return {
      status: 'rejected',
      message: 'Could not send the sign-in link. Please try again.',
    };
  }
}
