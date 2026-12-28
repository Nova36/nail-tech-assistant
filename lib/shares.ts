import 'server-only';

import crypto from 'node:crypto';

import { getFirestore } from 'firebase-admin/firestore';

import { getMembership } from '@/lib/auth/access';
import { resolveImageUrl } from '@/lib/designs/imageUrl';
import { createServerFirebaseAdmin } from '@/lib/firebase/server';
import { generationPath } from '@/lib/firebase/storage';
import { notifyArtistShareCreated } from '@/lib/notifications/email';
import { notifyArtistSharePushCreated } from '@/lib/notifications/push';

import type { Session } from '@/lib/firebase/session';

export interface ArtistShare {
  id: string;
  designId: string;
  designName: string;
  generationId: string;
  imageStoragePath: string;
  submitterUid: string;
  submitterName: string;
  submitterEmail: string;
  notes: string;
  status: 'unreviewed' | 'reviewed';
  createdAt: string;
  updatedAt: string;
}

function normalizeArtistShare(data: Record<string, unknown>): ArtistShare {
  // Older documents either have no status or use the pre-lifecycle `new`
  // value. Treat both as unreviewed while keeping the persisted shape forward
  // compatible with the explicit review lifecycle.
  return {
    ...data,
    status: data.status === 'reviewed' ? 'reviewed' : 'unreviewed',
  } as ArtistShare;
}

async function requireAdmin(session: Session): Promise<void> {
  const membership = await getMembership(session);
  if (!membership || membership.role !== 'admin') {
    throw new Error('admin access required');
  }
}

export interface ArtistShareView extends ArtistShare {
  imageUrl: string | null;
}

function displayName(session: Session): string {
  if (session.name?.trim()) return session.name.trim();
  const local = session.email.split('@')[0] ?? session.email;
  return local
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export async function createArtistShare(input: {
  session: Session;
  designId: string;
  generationId: string;
  notes: string;
}): Promise<ArtistShare> {
  const membership = await getMembership(input.session);
  if (!membership) throw new Error('approved membership required');

  const designId = input.designId.trim();
  const generationId = input.generationId.trim();
  const notes = input.notes.trim();
  if (!designId || !generationId) throw new Error('design image required');
  if (!notes) throw new Error('Please add a note for the nail artist.');
  if (notes.length > 2000)
    throw new Error('Notes must be 2,000 characters or fewer.');

  const store = getFirestore(createServerFirebaseAdmin());
  const [designSnapshot, generationSnapshot] = await Promise.all([
    store.collection('designs').doc(designId).get(),
    store.collection('generations').doc(generationId).get(),
  ]);
  const design = designSnapshot.data();
  const generation = generationSnapshot.data();
  if (!designSnapshot.exists || design?.userId !== input.session.uid) {
    throw new Error('design not found');
  }
  if (
    !generationSnapshot.exists ||
    generation?.userId !== input.session.uid ||
    generation?.designId !== designId ||
    generation?.status !== 'success' ||
    typeof generation?.resultStoragePath !== 'string' ||
    ![
      generationPath(input.session.uid, generationId, 'png'),
      generationPath(input.session.uid, generationId, 'jpg'),
    ].includes(generation.resultStoragePath)
  ) {
    throw new Error('generated image not found');
  }

  const now = new Date().toISOString();
  const share: ArtistShare = {
    id: crypto.randomUUID(),
    designId,
    designName:
      typeof design.name === 'string' && design.name.trim()
        ? design.name.trim()
        : 'Untitled design',
    generationId,
    imageStoragePath: generation.resultStoragePath,
    submitterUid: input.session.uid,
    submitterName: displayName(input.session),
    submitterEmail: input.session.email,
    notes,
    status: 'unreviewed',
    createdAt: now,
    updatedAt: now,
  };
  await store.collection('artistShares').doc(share.id).create(share);
  await Promise.all([
    notifyArtistShareCreated({
      id: share.id,
      designName: share.designName,
      submitterName: share.submitterName,
      submitterEmail: share.submitterEmail,
      notes: share.notes,
    }),
    notifyArtistSharePushCreated({
      id: share.id,
      designName: share.designName,
      submitterName: share.submitterName,
    }),
  ]);
  return share;
}

export async function listArtistShares(
  session: Session
): Promise<ArtistShareView[]> {
  await requireAdmin(session);

  const snapshot = await getFirestore(createServerFirebaseAdmin())
    .collection('artistShares')
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get();
  const shares = snapshot.docs.map((doc) =>
    normalizeArtistShare(doc.data() as Record<string, unknown>)
  );
  const imageUrls = await Promise.all(
    shares.map((share) => resolveImageUrl(share.imageStoragePath))
  );
  return shares.map((share, index) => ({
    ...share,
    imageUrl: imageUrls[index] ?? null,
  }));
}

export async function markArtistShareReviewed(
  session: Session,
  shareId: string
): Promise<void> {
  await requireAdmin(session);
  const normalizedId = shareId.trim();
  if (!normalizedId) throw new Error('share ID is required');

  const shareRef = getFirestore(createServerFirebaseAdmin())
    .collection('artistShares')
    .doc(normalizedId);
  const snapshot = await shareRef.get();
  if (!snapshot.exists) throw new Error('artist share not found');

  await shareRef.set(
    {
      status: 'reviewed',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function getArtistShareCounts(session: Session): Promise<{
  total: number;
  unreviewed: number;
  reviewed: number;
}> {
  await requireAdmin(session);
  const snapshot = await getFirestore(createServerFirebaseAdmin())
    .collection('artistShares')
    .get();
  let unreviewed = 0;
  let reviewed = 0;
  for (const doc of snapshot.docs) {
    if (
      normalizeArtistShare(doc.data() as Record<string, unknown>).status ===
      'reviewed'
    ) {
      reviewed += 1;
    } else {
      unreviewed += 1;
    }
  }
  return { total: unreviewed + reviewed, unreviewed, reviewed };
}

export async function countUnreviewedArtistShares(
  session: Session
): Promise<number> {
  const counts = await getArtistShareCounts(session);
  return counts.unreviewed;
}
