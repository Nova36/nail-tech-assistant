'use server';

import { revalidatePath } from 'next/cache';

import { getSessionForServerAction } from '@/lib/firebase/session';
import { markArtistShareReviewed } from '@/lib/shares';

export async function markArtistShareReviewedAction(
  formData: FormData
): Promise<void> {
  const session = await getSessionForServerAction();
  if (!session) throw new Error('sign in required');

  const shareId = String(formData.get('shareId') ?? '').trim();
  if (!shareId) throw new Error('share ID is required');

  await markArtistShareReviewed(session, shareId);
  revalidatePath('/admin/shares');
}
