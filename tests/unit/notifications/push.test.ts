import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  sendNotificationMock,
  getFirestoreMock,
  createServerFirebaseAdminMock,
  removeStalePushSubscriptionMock,
} = vi.hoisted(() => ({
  sendNotificationMock: vi.fn(),
  getFirestoreMock: vi.fn(),
  createServerFirebaseAdminMock: vi.fn(() => ({ name: 'firebase-app' })),
  removeStalePushSubscriptionMock: vi.fn(),
}));

vi.mock('web-push', () => ({
  default: { sendNotification: sendNotificationMock },
}));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: getFirestoreMock }));
vi.mock('@/lib/firebase/server', () => ({
  createServerFirebaseAdmin: createServerFirebaseAdminMock,
}));
vi.mock('@/lib/push/subscriptions', () => ({
  removeStalePushSubscription: removeStalePushSubscriptionMock,
}));

async function loadPushNotifications(): Promise<
  typeof import('../../../lib/notifications/push')
> {
  return import('../../../lib/notifications/push');
}

describe('push notifications', () => {
  const getSubscriptionsMock = vi.fn();
  const collectionMock = vi.fn(() => ({ get: getSubscriptionsMock }));

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VAPID_PRIVATE_KEY', 'private-key');
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'public-key');
    vi.stubEnv('VAPID_SUBJECT', 'mailto:nails.stormi@gmail.com');
    vi.stubEnv('APP_URL', 'https://nail-tech-assistant.vercel.app');
    getFirestoreMock.mockReturnValue({ collection: collectionMock });
    getSubscriptionsMock.mockResolvedValue({
      docs: [
        {
          id: 'a'.repeat(64),
          data: () => ({
            endpoint: 'https://push.example/subscription-1',
            keys: { p256dh: 'p256dh', auth: 'auth' },
          }),
        },
      ],
    });
    sendNotificationMock.mockReset();
    sendNotificationMock.mockResolvedValue({ statusCode: 201 });
    getFirestoreMock.mockClear();
    collectionMock.mockClear();
    getSubscriptionsMock.mockClear();
    removeStalePushSubscriptionMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends a new access-request alert to stored subscriptions', async () => {
    const { notifyAccessRequestPushCreated } = await loadPushNotifications();

    await notifyAccessRequestPushCreated({
      id: 'access-request-123',
      email: 'new.user@example.com',
    });

    expect(collectionMock).toHaveBeenCalledWith('pushSubscriptions');
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    const [subscription, payload, options] =
      sendNotificationMock.mock.calls[0]!;
    expect(subscription).toEqual({
      endpoint: 'https://push.example/subscription-1',
      keys: { p256dh: 'p256dh', auth: 'auth' },
    });
    expect(JSON.parse(payload as string)).toMatchObject({
      title: 'New access request',
      body: 'new.user@example.com requested access to Nail Tech Assistant.',
      url: 'https://nail-tech-assistant.vercel.app/admin/members',
      eventId: 'access-request-123',
    });
    expect(options).toMatchObject({
      vapidDetails: {
        subject: 'mailto:nails.stormi@gmail.com',
        publicKey: 'public-key',
        privateKey: 'private-key',
      },
      timeout: 3000,
      TTL: 60,
    });
  });

  it('sends a share alert with the admin review URL', async () => {
    const { notifyArtistSharePushCreated } = await loadPushNotifications();

    await notifyArtistSharePushCreated({
      id: 'artist-share-123',
      designName: 'Spring chrome',
      submitterName: 'Stormi',
    });

    const payload = JSON.parse(
      sendNotificationMock.mock.calls[0]?.[1] as string
    ) as Record<string, string>;
    expect(payload).toMatchObject({
      title: 'New design to review',
      body: 'Stormi shared “Spring chrome” for review.',
      url: 'https://nail-tech-assistant.vercel.app/admin/shares',
      eventId: 'artist-share-123',
    });
  });

  it.each([404, 410])(
    'removes expired subscriptions on provider status %s without failing the originating action',
    async (statusCode) => {
      sendNotificationMock.mockRejectedValueOnce({ statusCode });
      const { notifyArtistSharePushCreated } = await loadPushNotifications();

      await expect(
        notifyArtistSharePushCreated({
          id: 'artist-share-123',
          designName: 'French',
          submitterName: 'Stormi',
        })
      ).resolves.toBeUndefined();
      expect(removeStalePushSubscriptionMock).toHaveBeenCalledWith(
        'a'.repeat(64)
      );
    }
  );

  it('stays dormant without complete VAPID configuration', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    const { notifyAccessRequestPushCreated } = await loadPushNotifications();

    await notifyAccessRequestPushCreated({
      id: 'access-request-123',
      email: 'new.user@example.com',
    });

    expect(getFirestoreMock).not.toHaveBeenCalled();
    expect(sendNotificationMock).not.toHaveBeenCalled();
  });
});
