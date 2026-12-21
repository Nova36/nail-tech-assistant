/** @vitest-environment node */

import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetSession, mockSave, mockRemove } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockSave: vi.fn(),
  mockRemove: vi.fn(),
}));

vi.mock('@/lib/firebase/session', () => ({ getSession: mockGetSession }));
vi.mock('@/lib/push/subscriptions', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/push/subscriptions')
  >('@/lib/push/subscriptions');
  return {
    ...actual,
    savePushSubscription: mockSave,
    removePushSubscription: mockRemove,
  };
});

import { DELETE, POST } from '@/app/api/push/subscriptions/route';

const URL = 'https://nail-tech.example.test/api/push/subscriptions';
const session = {
  uid: 'admin-1',
  email: 'nails.stormi@gmail.com',
  name: 'Stormi',
};
const payload = {
  endpoint: 'https://push.example.test/send/device-a',
  expirationTime: null,
  keys: { p256dh: 'BAbc123_-key', auth: 'auth123_-key' },
};

function request(method: 'POST' | 'DELETE', body?: unknown): NextRequest {
  return new NextRequest(
    new Request(URL, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  );
}

describe('/api/push/subscriptions', () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockSave
      .mockReset()
      .mockResolvedValue({ id: 'a'.repeat(64), endpoint: payload.endpoint });
    mockRemove.mockReset().mockResolvedValue(undefined);
  });

  it('POST requires authentication and persists a validated subscription', async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const unauthorized = await POST(request('POST', payload));
    expect(unauthorized.status).toBe(401);

    mockGetSession.mockResolvedValueOnce(session);
    const response = await POST(request('POST', payload));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      subscription: { endpoint: payload.endpoint },
    });
    expect(mockSave).toHaveBeenCalledWith(session, payload);
  });

  it('POST rejects malformed Web Push payloads before persistence', async () => {
    mockGetSession.mockResolvedValueOnce(session);
    const response = await POST(
      request('POST', { ...payload, endpoint: 'http://bad.test' })
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      ok: false,
      reason: 'invalid_subscription',
    });
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('DELETE removes only by the authenticated endpoint and returns idempotent success', async () => {
    mockGetSession.mockResolvedValueOnce(session);
    const response = await DELETE(
      request('DELETE', { endpoint: payload.endpoint })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mockRemove).toHaveBeenCalledWith(session, {
      endpoint: payload.endpoint,
    });
  });

  it('DELETE rejects invalid endpoints and unauthenticated callers', async () => {
    mockGetSession.mockResolvedValueOnce(session);
    const invalid = await DELETE(request('DELETE', { endpoint: 'not-a-url' }));
    expect(invalid.status).toBe(400);
    expect(mockRemove).not.toHaveBeenCalled();

    mockGetSession.mockResolvedValueOnce(null);
    const unauthorized = await DELETE(
      request('DELETE', { endpoint: payload.endpoint })
    );
    expect(unauthorized.status).toBe(401);
  });
});
