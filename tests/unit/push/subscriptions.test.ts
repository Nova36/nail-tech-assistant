import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetMembership, mockRefGet, mockRefSet, mockRefDelete, mockDoc } =
  vi.hoisted(() => ({
    mockGetMembership: vi.fn(),
    mockRefGet: vi.fn(),
    mockRefSet: vi.fn(),
    mockRefDelete: vi.fn(),
    mockDoc: vi.fn(),
  }));

const collection = { doc: mockDoc };

vi.mock('@/lib/auth/access', () => ({
  getMembership: mockGetMembership,
}));
vi.mock('@/lib/firebase/server', () => ({
  createServerFirebaseAdmin: vi.fn(() => ({})),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn((name: string) => {
      if (name !== 'pushSubscriptions')
        throw new Error(`unexpected collection ${name}`);
      return collection;
    }),
  })),
}));

import {
  removePushSubscription,
  removeStalePushSubscription,
  savePushSubscription,
  validatePushSubscription,
} from '@/lib/push/subscriptions';

const admin = {
  uid: 'admin-1',
  email: 'nails.stormi@gmail.com',
  name: 'Stormi',
};
const member = { uid: 'member-1', email: 'member@example.com', name: null };

const validPayload = {
  endpoint: 'https://push.example.test/send/device-a',
  expirationTime: null,
  keys: {
    p256dh: 'BAbc123_-key',
    auth: 'auth123_-key',
  },
};

describe('push subscription persistence', () => {
  beforeEach(() => {
    mockGetMembership.mockReset().mockResolvedValue({
      uid: admin.uid,
      email: admin.email,
      status: 'approved',
      role: 'admin',
      monthlyBudgetMicros: 1_000_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    mockRefGet
      .mockReset()
      .mockResolvedValue({ exists: false, data: () => undefined });
    mockRefSet.mockReset().mockResolvedValue(undefined);
    mockRefDelete.mockReset().mockResolvedValue(undefined);
    mockDoc.mockReset().mockImplementation((id: string) => {
      void id;
      return { get: mockRefGet, set: mockRefSet, delete: mockRefDelete };
    });
  });

  it('validates and normalizes a standards Web Push payload', () => {
    expect(
      validatePushSubscription({
        ...validPayload,
        endpoint: ` ${validPayload.endpoint} `,
      })
    ).toEqual(validPayload);
    expect(() =>
      validatePushSubscription({
        ...validPayload,
        endpoint: 'http://insecure.test/sub',
      })
    ).toThrow(/HTTPS URL/);
    expect(() =>
      validatePushSubscription({
        ...validPayload,
        keys: { p256dh: 'bad key', auth: 'ok' },
      })
    ).toThrow(/base64url/);
  });

  it('stores multiple admin devices independently and updates the same endpoint idempotently', async () => {
    const first = await savePushSubscription(admin, validPayload);
    const second = await savePushSubscription(admin, {
      ...validPayload,
      endpoint: 'https://push.example.test/send/device-b',
    });

    expect(first.id).not.toBe(second.id);
    expect(mockDoc).toHaveBeenCalledTimes(2);
    expect(mockRefSet).toHaveBeenCalledTimes(2);
    expect(mockRefSet.mock.calls[0]?.[0]).toMatchObject({
      userId: admin.uid,
      endpoint: validPayload.endpoint,
    });
  });

  it('requires an approved admin for save and unsubscribe', async () => {
    mockGetMembership.mockResolvedValueOnce({
      uid: member.uid,
      email: member.email,
      status: 'approved',
      role: 'member',
      monthlyBudgetMicros: 1_000_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await expect(savePushSubscription(member, validPayload)).rejects.toThrow(
      'admin access required'
    );
    expect(mockRefSet).not.toHaveBeenCalled();

    mockGetMembership.mockResolvedValueOnce(null);
    await expect(removePushSubscription(admin, validPayload)).rejects.toThrow(
      'admin access required'
    );
    expect(mockRefDelete).not.toHaveBeenCalled();
  });

  it('removes an owned endpoint and supports trusted stale-record cleanup', async () => {
    await removePushSubscription(admin, { endpoint: validPayload.endpoint });
    expect(mockRefDelete).toHaveBeenCalledOnce();

    await removeStalePushSubscription(
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    );
    expect(mockRefDelete).toHaveBeenCalledTimes(2);
    await expect(
      removeStalePushSubscription('not-a-document-id')
    ).rejects.toThrow('invalid push subscription ID');
  });
});
