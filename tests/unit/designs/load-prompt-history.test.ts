import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockDesignGet, mockGenerationGet, mockChatTurnGet, mockCollection } =
  vi.hoisted(() => ({
    mockDesignGet: vi.fn(),
    mockGenerationGet: vi.fn(),
    mockChatTurnGet: vi.fn(),
    mockCollection: vi.fn(),
  }));

vi.mock('@/lib/firebase/server', () => ({
  createServerFirebaseAdmin: vi.fn(() => ({})),
}));
vi.mock('@/lib/firestore/converters', () => ({
  designConverter: {},
  generationConverter: {},
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({ collection: mockCollection })),
}));

import { loadDesignPromptHistory } from '@/lib/designs/loadPromptHistory';

const design = {
  id: 'design-1',
  userId: 'owner-1',
  promptText: 'initial prompt',
  createdAt: '2026-08-24T10:00:00.000Z',
};

function generation(id: string, userId = 'owner-1') {
  return {
    id,
    designId: design.id,
    userId,
    requestJson: { promptText: 'initial prompt' },
    status: 'success',
    resultStoragePath: `users/${userId}/${id}.png`,
    nailSwatchStoragePath: null,
    providerResponseMetadata: null,
    errorCode: null,
    errorMessage: null,
    createdAt: '2026-08-24T10:01:00.000Z',
    updatedAt: '2026-08-24T10:01:00.000Z',
  };
}

describe('loadDesignPromptHistory', () => {
  beforeEach(() => {
    mockDesignGet.mockReset();
    mockGenerationGet.mockReset();
    mockChatTurnGet.mockReset().mockResolvedValue({ docs: [] });
    mockCollection.mockReset().mockImplementation((name: string) => {
      if (name === 'designs') {
        return {
          doc: () => ({
            withConverter: () => ({ get: mockDesignGet }),
            collection: () => ({
              orderBy: () => ({ get: mockChatTurnGet }),
            }),
          }),
        };
      }
      if (name === 'generations') {
        return {
          where: () => ({ get: mockGenerationGet }),
        };
      }
      throw new Error(`unexpected collection ${name}`);
    });
  });

  it('returns the owner’s chronological history and filters malformed cross-user generations', async () => {
    mockDesignGet.mockResolvedValue({
      exists: true,
      data: () => design,
    });
    mockGenerationGet.mockResolvedValue({
      docs: [
        { id: 'gen-owner', data: () => generation('gen-owner') },
        { id: 'gen-other', data: () => generation('gen-other', 'other-user') },
      ],
    });

    const history = await loadDesignPromptHistory({
      designId: design.id,
      userId: design.userId,
    });

    expect(history?.map((entry) => entry.id)).toEqual(['design-1:initial']);
    expect(history?.[0]).toMatchObject({
      generationId: 'gen-owner',
      status: 'success',
    });
  });

  it('returns null for a missing or cross-user design without querying generations', async () => {
    mockDesignGet.mockResolvedValueOnce({
      exists: false,
      data: () => undefined,
    });
    await expect(
      loadDesignPromptHistory({ designId: design.id, userId: design.userId })
    ).resolves.toBeNull();
    expect(mockGenerationGet).not.toHaveBeenCalled();

    mockDesignGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ ...design, userId: 'other-user' }),
    });
    await expect(
      loadDesignPromptHistory({ designId: design.id, userId: design.userId })
    ).resolves.toBeNull();
    expect(mockGenerationGet).not.toHaveBeenCalled();
  });
});
