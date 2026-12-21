import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockAccessRequestsGet,
  mockArtistSharesGet,
  mockCollection,
  mockGetMembership,
} = vi.hoisted(() => ({
  mockAccessRequestsGet: vi.fn(),
  mockArtistSharesGet: vi.fn(),
  mockCollection: vi.fn(),
  mockGetMembership: vi.fn(),
}));

vi.mock('@/lib/firebase/server', () => ({
  createServerFirebaseAdmin: vi.fn(() => ({ name: 'admin-app' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({ collection: mockCollection })),
}));

vi.mock('@/lib/auth/access', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/access')>();
  return { ...actual, getMembership: mockGetMembership };
});

import { countPendingAccessRequests } from '@/lib/auth/access';
import { countUnreviewedArtistShares } from '@/lib/shares';

describe('admin navigation counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMembership.mockResolvedValue({ role: 'admin' });
    mockCollection.mockImplementation((name: string) => {
      if (name === 'accessRequests') {
        return {
          where: vi.fn().mockReturnValue({ get: mockAccessRequestsGet }),
        };
      }
      return { get: mockArtistSharesGet };
    });
  });

  it('counts only pending access requests', async () => {
    mockAccessRequestsGet.mockResolvedValue({ size: 2 });

    await expect(countPendingAccessRequests()).resolves.toBe(2);
    expect(mockCollection).toHaveBeenCalledWith('accessRequests');
  });

  it('counts unreviewed shares while preserving legacy share statuses', async () => {
    mockArtistSharesGet.mockResolvedValue({
      docs: [
        { data: () => ({ status: 'unreviewed' }) },
        { data: () => ({ status: 'reviewed' }) },
        { data: () => ({ status: 'new' }) },
      ],
    });

    await expect(
      countUnreviewedArtistShares({
        uid: 'admin-uid',
        email: 'nails.stormi@gmail.com',
        name: 'Stormi',
      })
    ).resolves.toBe(2);
    expect(mockGetMembership).toHaveBeenCalledOnce();
    expect(mockCollection).toHaveBeenCalledWith('artistShares');
  });
});
