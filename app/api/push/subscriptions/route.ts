import { NextResponse, type NextRequest } from 'next/server';

import { getSession } from '@/lib/firebase/session';
import {
  PushSubscriptionValidationError,
  removePushSubscription,
  savePushSubscription,
  validatePushSubscription,
} from '@/lib/push/subscriptions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new PushSubscriptionValidationError(
      'request body must be valid JSON'
    );
  }
}

function errorResponse(error: unknown): NextResponse {
  if (error instanceof PushSubscriptionValidationError) {
    return NextResponse.json(
      { ok: false, reason: 'invalid_subscription', message: error.message },
      { status: 400 }
    );
  }
  if (error instanceof Error && error.message === 'admin access required') {
    return NextResponse.json(
      { ok: false, reason: 'forbidden', message: 'admin access required' },
      { status: 403 }
    );
  }
  console.error('[api/push/subscriptions] request failed', error);
  return NextResponse.json(
    {
      ok: false,
      reason: 'server_error',
      message: 'Could not save push subscription.',
    },
    { status: 500 }
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await getSession(req);
  if (!session?.uid) {
    return NextResponse.json(
      { ok: false, reason: 'unauthorized', message: 'sign in required' },
      { status: 401 }
    );
  }

  try {
    const body = await readJson(req);
    // Validate before persistence so malformed browser payloads never reach
    // the admin SDK. savePushSubscription repeats this check as its boundary.
    const payload = validatePushSubscription(body);
    const saved = await savePushSubscription(session, payload);
    return NextResponse.json(
      { ok: true, subscription: { id: saved.id, endpoint: saved.endpoint } },
      { status: 200 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await getSession(req);
  if (!session?.uid) {
    return NextResponse.json(
      { ok: false, reason: 'unauthorized', message: 'sign in required' },
      { status: 401 }
    );
  }

  try {
    const body = await readJson(req);
    const endpoint = (body as { endpoint?: unknown } | null)?.endpoint;
    // DELETE only needs the endpoint, but validate it with the same strict URL
    // rules used for POST and never accept a client-supplied record ID.
    validatePushSubscription({
      endpoint,
      keys: { p256dh: 'placeholder', auth: 'placeholder' },
      expirationTime: null,
    });
    await removePushSubscription(session, { endpoint });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
