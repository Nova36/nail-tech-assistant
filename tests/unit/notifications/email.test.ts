import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const API_KEY = 're_test_secret';
const FROM = 'Nail Tech Assistant <notifications@example.test>';
const RECIPIENT = 'nails.stormi@gmail.com';

async function loadEmailNotifications(): Promise<
  typeof import('../../../lib/notifications/email')
> {
  return import('../../../lib/notifications/email');
}

describe('email notifications', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('RESEND_API_KEY', API_KEY);
    vi.stubEnv('RESEND_FROM_EMAIL', FROM);
    vi.stubEnv('ADMIN_NOTIFICATION_EMAIL', RECIPIENT);
    vi.stubEnv('APP_URL', 'https://nail-tech-assistant.vercel.app');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sends a new access request to the configured admin', async () => {
    const { notifyAccessRequestCreated } = await loadEmailNotifications();

    await notifyAccessRequestCreated({
      id: 'access-request-123',
      email: 'new.user@example.com',
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'access-request:access-request-123',
        },
        signal: expect.any(AbortSignal),
      })
    );
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(request.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      from: FROM,
      to: [RECIPIENT],
      subject: 'New Nail Tech Assistant access request',
    });
    expect(payload.text).toContain('new.user@example.com');
    expect(payload.text).toContain('/admin/members');
  });

  it('sends an artist-share alert with escaped user content', async () => {
    const { notifyArtistShareCreated } = await loadEmailNotifications();

    await notifyArtistShareCreated({
      id: 'artist-share-123',
      designName: '<Spring>',
      submitterName: 'A < B',
      submitterEmail: 'artist@example.com',
      notes: 'Keep <this> & that',
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(request.body)) as Record<string, unknown>;
    expect(payload.subject).toBe('New nail design to review: <Spring>');
    expect(payload.text).toContain('Keep <this> & that');
    expect(payload.html).toContain('&lt;Spring&gt;');
    expect(payload.html).toContain('Keep &lt;this&gt; &amp; that');
    expect(payload.html).toContain('/admin/shares');
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject(
      {
        'Idempotency-Key': 'artist-share:artist-share-123',
      }
    );
  });

  it('does nothing when notification configuration is incomplete', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const { notifyAccessRequestCreated } = await loadEmailNotifications();

    await notifyAccessRequestCreated({
      id: 'access-request-123',
      email: 'new.user@example.com',
    });
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('swallows provider failures so the originating action is unaffected', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new Error('provider unavailable'));
    const { notifyArtistShareCreated } = await loadEmailNotifications();

    await expect(
      notifyArtistShareCreated({
        id: 'artist-share-123',
        designName: 'Classic French',
        submitterName: 'Stormi',
        submitterEmail: 'artist@example.com',
        notes: 'Short almond shape',
      })
    ).resolves.toBeUndefined();
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledTimes(1));
    expect(errorSpy.mock.calls[0]?.[1]).toEqual({
      event: 'artist_share_created',
      message: 'provider unavailable',
    });

    errorSpy.mockRestore();
  });
});
