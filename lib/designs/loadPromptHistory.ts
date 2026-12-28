import 'server-only';

import { getFirestore } from 'firebase-admin/firestore';

import { createServerFirebaseAdmin } from '@/lib/firebase/server';
import { designConverter } from '@/lib/firestore/converters';

import type { Design, Generation, GenerationStatus } from '@/lib/types';

export type PromptHistoryEntryKind = 'initial' | 'generation' | 'refinement';

export type PromptHistoryEntryStatus = GenerationStatus | 'draft';

export type PromptHistoryEntry = {
  /** Stable key for the detail UI: `${designId}:initial` or generation ID. */
  id: string;
  label: string;
  kind: PromptHistoryEntryKind;
  promptText: string | null;
  generationId: string | null;
  status: PromptHistoryEntryStatus;
  createdAt: string;
  imageUrl?: string | null;
};

export type PromptHistoryChatTurn = {
  id: string;
  designId: string;
  userId: string;
  message: string;
  status: 'pending' | 'success' | 'failed';
  generationId: string | null;
  createdAt: string;
};

type ChatRequest = {
  message?: unknown;
};

type GenerationRequest = {
  promptText?: unknown;
  chat?: ChatRequest;
};

function requestData(value: unknown): GenerationRequest {
  return value && typeof value === 'object' ? (value as GenerationRequest) : {};
}

function promptString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function compareCreatedAt(left: Generation, right: Generation): number {
  const byTime = left.createdAt.localeCompare(right.createdAt);
  return byTime === 0 ? left.id.localeCompare(right.id) : byTime;
}

function isRefinementGeneration(generation: Generation): boolean {
  return Boolean(
    promptString(requestData(generation.requestJson).chat?.message)
  );
}

/**
 * Purely derives the chronological prompt history from a design and its
 * generation records. Every persisted generation is represented, including
 * pending and failed attempts, so the detail view does not imply an attempt
 * never happened merely because it produced no image.
 */
export function buildPromptHistory(input: {
  design: Pick<Design, 'id' | 'promptText' | 'createdAt'>;
  generations: Generation[];
  chatTurns?: PromptHistoryChatTurn[];
}): PromptHistoryEntry[] {
  const generations = [...input.generations].sort(compareCreatedAt);
  // The first non-refinement generation is the execution of the initial
  // prompt. Merge its identity/status into the root so the UI has one card for
  // the initial result instead of duplicate "Initial" cards.
  const rootGeneration = generations.find(
    (generation) => !isRefinementGeneration(generation)
  );
  const entries: PromptHistoryEntry[] = [
    {
      id: `${input.design.id}:initial`,
      label: 'Initial prompt',
      kind: 'initial',
      promptText: input.design.promptText,
      generationId: rootGeneration?.id ?? null,
      status: rootGeneration?.status ?? 'draft',
      createdAt: input.design.createdAt,
    },
  ];

  const generationIdsWithEmbeddedRefinement = new Set(
    generations
      .filter(isRefinementGeneration)
      .map((generation) => generation.id)
  );
  const events = [
    ...generations.map((generation) => ({
      createdAt: generation.createdAt,
      generation,
    })),
    ...(input.chatTurns ?? [])
      .filter(
        (turn) =>
          !generationIdsWithEmbeddedRefinement.has(turn.generationId ?? '')
      )
      .map((turn) => ({ createdAt: turn.createdAt, turn })),
  ].sort((left, right) => {
    const byTime = left.createdAt.localeCompare(right.createdAt);
    if (byTime !== 0) return byTime;
    // A generation with its embedded chat message is the canonical event;
    // orphaned turn records fill only the gaps left by failed startup.
    return 'generation' in left ? -1 : 1;
  });

  let baseGenerationNumber = rootGeneration ? 1 : 0;
  let refinementNumber = 0;
  for (const event of events) {
    if ('turn' in event) {
      refinementNumber += 1;
      entries.push({
        id: event.turn.id,
        label: `Refinement ${refinementNumber}`,
        kind: 'refinement',
        promptText: promptString(event.turn.message),
        generationId: event.turn.generationId,
        status: event.turn.status === 'failed' ? 'failure' : event.turn.status,
        createdAt: event.turn.createdAt,
      });
      continue;
    }

    const generation = event.generation;
    if (generation.id === rootGeneration?.id) {
      continue;
    }
    const request = requestData(generation.requestJson);
    const refinementMessage = promptString(request.chat?.message);
    if (refinementMessage) {
      refinementNumber += 1;
      entries.push({
        id: generation.id,
        label: `Refinement ${refinementNumber}`,
        kind: 'refinement',
        promptText: refinementMessage,
        generationId: generation.id,
        status: generation.status,
        createdAt: generation.createdAt,
      });
      continue;
    }

    baseGenerationNumber += 1;
    entries.push({
      id: generation.id,
      label:
        baseGenerationNumber === 1
          ? 'Initial generation'
          : `Generation ${baseGenerationNumber}`,
      kind: 'generation',
      promptText: promptString(request.promptText) ?? input.design.promptText,
      generationId: generation.id,
      status: generation.status,
      createdAt: generation.createdAt,
    });
  }

  return entries;
}

/**
 * Loads prompt history only after verifying the design belongs to `userId`.
 * Generation rows are filtered by the same owner as a defense-in-depth check
 * against malformed or migrated records.
 */
export async function loadDesignPromptHistory(input: {
  designId: string;
  userId: string;
}): Promise<PromptHistoryEntry[] | null> {
  const db = getFirestore(createServerFirebaseAdmin());
  const designSnap = await db
    .collection('designs')
    .doc(input.designId)
    .withConverter(designConverter)
    .get();

  if (!designSnap.exists) return null;
  const design = designSnap.data();
  if (!design || design.userId !== input.userId) return null;

  const generationSnapshot = await db
    .collection('generations')
    .where('designId', '==', input.designId)
    .get();
  const chatTurnSnapshot = await db
    .collection('designs')
    .doc(input.designId)
    .collection('chat_turns')
    .orderBy('createdAt', 'asc')
    .get();
  const generations = generationSnapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as Omit<Generation, 'id'>) }))
    .filter(
      (generation): generation is Generation =>
        generation.userId === input.userId &&
        generation.designId === input.designId
    );
  const chatTurns = chatTurnSnapshot.docs
    .map((doc) => ({
      id: doc.id,
      ...(doc.data() as Omit<PromptHistoryChatTurn, 'id'>),
    }))
    .filter(
      (turn): turn is PromptHistoryChatTurn =>
        turn.userId === input.userId && turn.designId === input.designId
    );

  return buildPromptHistory({ design, generations, chatTurns });
}
