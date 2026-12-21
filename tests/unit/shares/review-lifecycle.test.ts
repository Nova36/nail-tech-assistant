import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetMembership,
  mockListGet,
  mockCountGet,
  mockShareGet,
  mockShareSet,
  mockResolveImageUrl,
} = vi.hoisted(() => ({
  mockGetMembership: vi.fn(),
  mockListGet: vi.fn(),
  mockCountGet: vi.fn(),
  mockShareGet: vi.fn(),
  mockShareSet: vi.fn(),
  mockResolveImageUrl: vi.fn(),
}));

const artistSharesCollection = {
  orderBy: vi.fn(() => ({
    limit: vi.fn(() => ({ get: mockListGet })),
  })),
  get: mockCountGet,
  doc: vi.fn(() => ({ get: mockShareGet, set: mockShareSet })),
};

vi.mock('@/lib/auth/access', () => ({
  getMembership: mockGetMembership,
}));

vi.mock('@/lib/firebase/server', () => ({
  createServerFirebaseAdmin: vi.fn(() => ({})),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn((name: string) => {
      if (name !== 'artistShares')
        throw new Error(`unexpected collection ${name}`);
      return artistSharesCollection;
    }),
  })),
}));

vi.mock('@/lib/designs/imageUrl', () => ({
  resolveImageUrl: mockResolveImageUrl,
}));

import {
  countUnreviewedArtistShares,
  getArtistShareCounts,
  listArtistShares,
  markArtistShareReviewed,
} from '@/lib/shares';

const admin = {
  uid: 'admin-1',
  email: 'nails.stormi@gmail.com',
  name: 'Stormi',
};
const member = { uid: 'member-1', email: 'member@example.com', name: null };

function doc(data: Record<string, unknown>) {
  return { data: () => data };
}

describe('artist share review lifecycle', () => {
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
    mockListGet.mockReset();
    mockCountGet.mockReset();
    mockShareGet
      .mockReset()
      .mockResolvedValue({ exists: true, data: () => ({}) });
    mockShareSet.mockReset().mockResolvedValue(undefined);
    mockResolveImageUrl
      .mockReset()
      .mockResolvedValue('https://example.test/share.png');
  });

  it('normalizes missing and legacy new statuses to unreviewed', async () => {
    mockListGet.mockResolvedValue({
      docs: [
        doc({ id: 'legacy-missing', imageStoragePath: 'a' }),
        doc({ id: 'legacy-new', status: 'new', imageStoragePath: 'b' }),
        doc({ id: 'reviewed', status: 'reviewed', imageStoragePath: 'c' }),
      ],
    });

    const shares = await listArtistShares(admin);

    expect(shares.map((share) => [share.id, share.status])).toEqual([
      ['legacy-missing', 'unreviewed'],
      ['legacy-new', 'unreviewed'],
      ['reviewed', 'reviewed'],
    ]);
  });

  it('marks an existing share reviewed with an admin-only server update', async () => {
    await markArtistShareReviewed(admin, 'share-1');

    expect(mockShareGet).toHaveBeenCalledOnce();
    expect(mockShareSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'reviewed',
        updatedAt: expect.any(String),
      }),
      { merge: true }
    );
  });

  it('counts missing and legacy statuses as unreviewed for notification badges', async () => {
    mockCountGet.mockResolvedValue({
      docs: [
        doc({ id: 'missing-status' }),
        doc({ id: 'legacy-new', status: 'new' }),
        doc({ id: 'done', status: 'reviewed' }),
      ],
    });

    await expect(getArtistShareCounts(admin)).resolves.toEqual({
      total: 3,
      unreviewed: 2,
      reviewed: 1,
    });
    await expect(countUnreviewedArtistShares(admin)).resolves.toBe(2);
  });

  it('rejects non-admin review updates before touching Firestore', async () => {
    mockGetMembership.mockResolvedValueOnce({
      uid: member.uid,
      email: member.email,
      status: 'approved',
      role: 'member',
      monthlyBudgetMicros: 1_000_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    await expect(markArtistShareReviewed(member, 'share-1')).rejects.toThrow(
      'admin access required'
    );
    expect(mockShareGet).not.toHaveBeenCalled();
    expect(mockShareSet).not.toHaveBeenCalled();
  });
});
