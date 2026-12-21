import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetSession, mockMarkReviewed, mockRevalidatePath } = vi.hoisted(
  () => ({
    mockGetSession: vi.fn(),
    mockMarkReviewed: vi.fn(),
    mockRevalidatePath: vi.fn(),
  })
);

vi.mock('@/lib/firebase/session', () => ({
  getSessionForServerAction: mockGetSession,
}));

vi.mock('@/lib/shares', () => ({
  markArtistShareReviewed: mockMarkReviewed,
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

import { markArtistShareReviewedAction } from '@/app/(authenticated)/admin/shares/actions';

const session = {
  uid: 'admin-1',
  email: 'nails.stormi@gmail.com',
  name: 'Stormi',
};

describe('markArtistShareReviewedAction', () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockMarkReviewed.mockReset().mockResolvedValue(undefined);
    mockRevalidatePath.mockReset();
  });

  it('requires an authenticated session', async () => {
    mockGetSession.mockResolvedValueOnce(null);

    await expect(markArtistShareReviewedAction(new FormData())).rejects.toThrow(
      'sign in required'
    );
    expect(mockMarkReviewed).not.toHaveBeenCalled();
  });

  it('marks the requested share and revalidates the admin page', async () => {
    mockGetSession.mockResolvedValueOnce(session);
    const formData = new FormData();
    formData.set('shareId', 'share-1');

    await markArtistShareReviewedAction(formData);

    expect(mockMarkReviewed).toHaveBeenCalledWith(session, 'share-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/shares');
  });

  it('rejects a missing share ID', async () => {
    mockGetSession.mockResolvedValueOnce(session);

    await expect(markArtistShareReviewedAction(new FormData())).rejects.toThrow(
      'share ID is required'
    );
    expect(mockMarkReviewed).not.toHaveBeenCalled();
  });
});
