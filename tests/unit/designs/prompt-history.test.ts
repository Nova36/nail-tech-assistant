import { describe, expect, it } from 'vitest';

import { buildPromptHistory } from '@/lib/designs/loadPromptHistory';

const design = {
  id: 'design-1',
  promptText: 'soft pink chrome',
  createdAt: '2026-08-24T10:00:00.000Z',
};

function generation(
  id: string,
  createdAt: string,
  requestJson: unknown,
  status: 'pending' | 'success' | 'failure' = 'success'
) {
  return {
    id,
    designId: design.id,
    userId: 'user-1',
    requestJson,
    resultStoragePath: status === 'success' ? `users/user-1/${id}.png` : null,
    nailSwatchStoragePath: null,
    providerResponseMetadata: null,
    status,
    errorCode: null,
    errorMessage: null,
    createdAt,
    updatedAt: createdAt,
  } as const;
}

describe('buildPromptHistory', () => {
  it('includes the initial prompt and labels generations/refinements chronologically', () => {
    const entries = buildPromptHistory({
      design,
      generations: [
        generation('gen-2', '2026-08-24T10:02:00.000Z', {
          promptText: 'soft pink chrome',
          chat: { message: 'Add a fine gold outline' },
        }),
        generation('gen-1', '2026-08-24T10:01:00.000Z', {
          promptText: 'soft pink chrome',
        }),
        generation(
          'gen-3',
          '2026-08-24T10:03:00.000Z',
          {
            chat: { message: 'Make the tips shorter' },
          },
          'failure'
        ),
        generation(
          'gen-4',
          '2026-08-24T10:04:00.000Z',
          { promptText: 'soft pink chrome' },
          'pending'
        ),
      ],
    });

    expect(
      entries.map(({ label, kind, generationId, status }) => ({
        label,
        kind,
        generationId,
        status,
      }))
    ).toEqual([
      {
        label: 'Initial prompt',
        kind: 'initial',
        generationId: 'gen-1',
        status: 'success',
      },
      {
        label: 'Refinement 1',
        kind: 'refinement',
        generationId: 'gen-2',
        status: 'success',
      },
      {
        label: 'Refinement 2',
        kind: 'refinement',
        generationId: 'gen-3',
        status: 'failure',
      },
      {
        label: 'Generation 2',
        kind: 'generation',
        generationId: 'gen-4',
        status: 'pending',
      },
    ]);
    expect(entries[0]?.promptText).toBe('soft pink chrome');
    expect(entries[1]?.promptText).toBe('Add a fine gold outline');
    expect(entries[2]?.promptText).toBe('Make the tips shorter');
  });

  it('falls back to the design prompt and keeps an empty initial prompt explicit', () => {
    const entries = buildPromptHistory({
      design: { ...design, promptText: null },
      generations: [
        generation('gen-1', '2026-08-24T10:01:00.000Z', {
          promptText: '   ',
        }),
      ],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0]?.promptText).toBeNull();
    expect(entries[0]?.generationId).toBe('gen-1');
    expect(entries[0]?.status).toBe('success');
  });

  it('includes an orphaned failed refinement turn when generation startup produced no row', () => {
    const entries = buildPromptHistory({
      design,
      generations: [
        generation('gen-1', '2026-08-24T10:01:00.000Z', {
          promptText: design.promptText,
        }),
      ],
      chatTurns: [
        {
          id: 'turn-failed',
          designId: design.id,
          userId: 'user-1',
          message: 'Try a brighter chrome finish',
          status: 'failed',
          generationId: null,
          createdAt: '2026-08-24T10:02:00.000Z',
        },
      ],
    });

    expect(entries.at(-1)).toMatchObject({
      id: 'turn-failed',
      label: 'Refinement 1',
      kind: 'refinement',
      status: 'failure',
      generationId: null,
      promptText: 'Try a brighter chrome finish',
    });
  });
});
