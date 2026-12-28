'use server';

import { getSessionForServerAction } from '@/lib/firebase/session';
import { createArtistShare } from '@/lib/shares';

export type ShareWithArtistState =
  | { status: 'idle' }
  | { status: 'success'; message: string }
  | { status: 'error'; message: string };

export async function shareWithArtistAction(
  _previousState: ShareWithArtistState,
  formData: FormData
): Promise<ShareWithArtistState> {
  const session = await getSessionForServerAction();
  if (!session) return { status: 'error', message: 'Sign in required.' };

  try {
    await createArtistShare({
      session,
      designId: String(formData.get('designId') ?? ''),
      generationId: String(formData.get('generationId') ?? ''),
      notes: String(formData.get('notes') ?? ''),
    });
    return {
      status: 'success',
      message: 'Shared with your nail artist.',
    };
  } catch (error) {
    return {
      status: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'Could not share this design. Please try again.',
    };
  }
}
