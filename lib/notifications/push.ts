import 'server-only';

import { getFirestore } from 'firebase-admin/firestore';
import webPush from 'web-push';

import { createServerFirebaseAdmin } from '@/lib/firebase/server';
import {
  removeStalePushSubscription,
  type PushSubscriptionPayload,
} from '@/lib/push/subscriptions';

const PUSH_SUBSCRIPTIONS_COLLECTION = 'pushSubscriptions';
const PUSH_TIMEOUT_MS = 3_000;

export interface AccessRequestPushNotification {
  id: string;
  email: string;
  adminUrl?: string;
}

export interface ArtistSharePushNotification {
  id: string;
  designName: string;
  submitterName: string;
  adminUrl?: string;
}

interface PushMessage {
  title: string;
  body: string;
  url: string;
  eventId: string;
}

function pushConfig(): {
  subject: string;
  publicKey: string;
  privateKey: string;
} | null {
  const subject = process.env.VAPID_SUBJECT?.trim();
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!subject || !publicKey || !privateKey) return null;
  return { subject, publicKey, privateKey };
}

function appUrl(path: string): string {
  const base = process.env.APP_URL?.trim().replace(/\/$/, '');
  return base ? `${base}${path}` : path;
}

function readSubscription(snapshot: {
  data: () => Record<string, unknown> | undefined;
}): Pick<PushSubscriptionPayload, 'endpoint' | 'keys'> | null {
  const data = snapshot.data() as
    | (Partial<PushSubscriptionPayload> & {
        subscription?: Partial<PushSubscriptionPayload>;
      })
    | undefined;
  const candidate = data?.subscription ?? data;
  if (
    !candidate ||
    typeof candidate.endpoint !== 'string' ||
    !candidate.endpoint ||
    !candidate.keys ||
    typeof candidate.keys.p256dh !== 'string' ||
    typeof candidate.keys.auth !== 'string' ||
    !candidate.keys.p256dh ||
    !candidate.keys.auth
  ) {
    return null;
  }
  return {
    endpoint: candidate.endpoint,
    keys: {
      p256dh: candidate.keys.p256dh,
      auth: candidate.keys.auth,
    },
  };
}

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error('push provider timeout')),
      PUSH_TIMEOUT_MS
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function deliverToSubscription(
  subscriptionId: string,
  subscription: Pick<PushSubscriptionPayload, 'endpoint' | 'keys'>,
  message: PushMessage,
  config: NonNullable<ReturnType<typeof pushConfig>>
): Promise<void> {
  try {
    await withTimeout(
      Promise.resolve(
        webPush.sendNotification(
          subscription,
          JSON.stringify({
            type: 'nail-tech-assistant',
            title: message.title,
            body: message.body,
            url: message.url,
            eventId: message.eventId,
          }),
          {
            vapidDetails: config,
            timeout: PUSH_TIMEOUT_MS,
            TTL: 60,
          }
        )
      )
    );
  } catch (error) {
    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : null;
    if (statusCode === 404 || statusCode === 410) {
      try {
        await removeStalePushSubscription(subscriptionId);
      } catch (deleteError) {
        console.error(
          '[push notification] expired subscription cleanup failed',
          {
            subscriptionId,
            message:
              deleteError instanceof Error
                ? deleteError.message
                : 'unknown error',
          }
        );
      }
      return;
    }

    console.error('[push notification] delivery failed', {
      subscriptionId,
      statusCode,
      message: error instanceof Error ? error.message : 'unknown error',
    });
  }
}

async function sendPushMessage(message: PushMessage): Promise<void> {
  const config = pushConfig();
  if (!config) return;

  try {
    await withTimeout(
      (async () => {
        const snapshot = await getFirestore(createServerFirebaseAdmin())
          .collection(PUSH_SUBSCRIPTIONS_COLLECTION)
          .get();
        await Promise.all(
          snapshot.docs.flatMap((doc) => {
            const subscription = readSubscription(doc);
            return subscription
              ? [deliverToSubscription(doc.id, subscription, message, config)]
              : [];
          })
        );
      })()
    );
  } catch (error) {
    // Push is best-effort and must never turn a persisted request/share into a
    // failed user action, including if Firestore is unavailable.
    console.error('[push notification] dispatch failed', {
      message: error instanceof Error ? error.message : 'unknown error',
    });
  }
}

export function notifyAccessRequestPushCreated(
  request: AccessRequestPushNotification
): Promise<void> {
  return sendPushMessage({
    eventId: request.id,
    title: 'New access request',
    body: `${request.email} requested access to Nail Tech Assistant.`,
    url: request.adminUrl ?? appUrl('/admin/members'),
  });
}

export function notifyArtistSharePushCreated(
  share: ArtistSharePushNotification
): Promise<void> {
  return sendPushMessage({
    eventId: share.id,
    title: 'New design to review',
    body: `${share.submitterName} shared “${share.designName}” for review.`,
    url: share.adminUrl ?? appUrl('/admin/shares'),
  });
}
