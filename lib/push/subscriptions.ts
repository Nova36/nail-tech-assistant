import 'server-only';

import crypto from 'node:crypto';

import { getFirestore } from 'firebase-admin/firestore';

import { getMembership } from '@/lib/auth/access';
import { createServerFirebaseAdmin } from '@/lib/firebase/server';

import type { Session } from '@/lib/firebase/session';

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface StoredPushSubscription extends PushSubscriptionPayload {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export class PushSubscriptionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PushSubscriptionValidationError';
  }
}

function subscriptionId(userId: string, endpoint: string): string {
  return crypto
    .createHash('sha256')
    .update(`${userId}\u0000${endpoint}`)
    .digest('hex');
}

function isBase64Url(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_KEY_LENGTH &&
    BASE64URL_RE.test(value)
  );
}

export function validatePushSubscription(
  input: unknown
): PushSubscriptionPayload {
  if (!input || typeof input !== 'object') {
    throw new PushSubscriptionValidationError(
      'subscription body must be an object'
    );
  }
  const body = input as Record<string, unknown>;
  const endpoint =
    typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  if (!endpoint || endpoint.length > MAX_ENDPOINT_LENGTH) {
    throw new PushSubscriptionValidationError(
      'endpoint must be a valid HTTPS URL'
    );
  }
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    throw new PushSubscriptionValidationError(
      'endpoint must be a valid HTTPS URL'
    );
  }

  const rawKeys = body.keys;
  if (!rawKeys || typeof rawKeys !== 'object') {
    throw new PushSubscriptionValidationError(
      'keys.p256dh and keys.auth are required'
    );
  }
  const keys = rawKeys as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  if (!isBase64Url(p256dh) || !isBase64Url(auth)) {
    throw new PushSubscriptionValidationError(
      'keys.p256dh and keys.auth must be base64url strings'
    );
  }

  const expirationTime = body.expirationTime ?? null;
  if (
    expirationTime !== null &&
    (typeof expirationTime !== 'number' || !Number.isFinite(expirationTime))
  ) {
    throw new PushSubscriptionValidationError(
      'expirationTime must be a finite number or null'
    );
  }

  return { endpoint, expirationTime, keys: { p256dh, auth } };
}

async function requireAdmin(session: Session): Promise<void> {
  const membership = await getMembership(session);
  if (!membership || membership.role !== 'admin') {
    throw new Error('admin access required');
  }
}

export async function savePushSubscription(
  session: Session,
  input: unknown
): Promise<StoredPushSubscription> {
  await requireAdmin(session);
  const payload = validatePushSubscription(input);
  const id = subscriptionId(session.uid, payload.endpoint);
  const ref = getFirestore(createServerFirebaseAdmin())
    .collection('pushSubscriptions')
    .doc(id);
  const existing = await ref.get();
  const now = new Date().toISOString();
  const subscription: StoredPushSubscription = {
    id,
    userId: session.uid,
    ...payload,
    createdAt:
      typeof existing.data()?.createdAt === 'string'
        ? (existing.data()?.createdAt as string)
        : now,
    updatedAt: now,
  };
  await ref.set(subscription, { merge: true });
  return subscription;
}

export async function removePushSubscription(
  session: Session,
  input: unknown
): Promise<void> {
  await requireAdmin(session);
  const payload = validatePushSubscription({
    endpoint: (input as { endpoint?: unknown } | null)?.endpoint,
    keys: { p256dh: 'placeholder', auth: 'placeholder' },
    expirationTime: null,
  });
  const id = subscriptionId(session.uid, payload.endpoint);
  await getFirestore(createServerFirebaseAdmin())
    .collection('pushSubscriptions')
    .doc(id)
    .delete();
}

/**
 * Used by a trusted server-side push sender when a provider reports that a
 * subscription is stale or gone. This is intentionally not exposed to the
 * browser and deletes by the persisted record ID.
 */
export async function removeStalePushSubscription(
  subscriptionIdInput: string
): Promise<void> {
  const id = subscriptionIdInput.trim();
  if (!/^[a-f0-9]{64}$/.test(id)) {
    throw new Error('invalid push subscription ID');
  }
  await getFirestore(createServerFirebaseAdmin())
    .collection('pushSubscriptions')
    .doc(id)
    .delete();
}
