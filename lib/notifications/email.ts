import 'server-only';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 3_000;

interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

export interface AccessRequestNotification {
  id: string;
  email: string;
  adminUrl?: string;
}

export interface ArtistShareNotification {
  id: string;
  designName: string;
  submitterName: string;
  submitterEmail: string;
  notes: string;
  adminUrl?: string;
}

function notificationConfig(): {
  apiKey: string;
  from: string;
  recipient: string;
} | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const recipient = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (!apiKey || !from || !recipient) return null;
  return { apiKey, from, recipient };
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character] ?? character
  );
}

function appUrl(path: string): string | undefined {
  const base = process.env.APP_URL?.trim().replace(/\/$/, '');
  return base ? `${base}${path}` : undefined;
}

function subjectPart(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 160);
}

async function sendEmail(
  event: string,
  idempotencyKey: string,
  message: EmailMessage
): Promise<void> {
  const config = notificationConfig();
  if (!config) return;

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      body: JSON.stringify({
        from: config.from,
        to: [config.recipient],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });

    if (!response.ok) {
      console.error('[email notification] provider rejected message', {
        event,
        status: response.status,
      });
    }
  } catch (error) {
    // Notifications are deliberately best-effort. A provider outage must not
    // turn a successful access request or share submission into a failure.
    console.error('[email notification] provider request failed', {
      event,
      message: error instanceof Error ? error.message : 'unknown error',
    });
  }
}

/**
 * Alert for a newly persisted access request.
 * The caller should invoke this only after its Firestore create succeeds.
 */
export function notifyAccessRequestCreated(
  request: AccessRequestNotification
): Promise<void> {
  const adminUrl = request.adminUrl ?? appUrl('/admin/members');
  const safeEmail = escapeHtml(request.email);
  const safeAdminUrl = adminUrl ? escapeHtml(adminUrl) : null;
  const linkText = adminUrl ? `\nReview requests: ${adminUrl}` : '';
  const linkHtml = safeAdminUrl
    ? `<p><a href="${safeAdminUrl}">Review access requests</a></p>`
    : '';

  return sendEmail('access_request_created', `access-request:${request.id}`, {
    subject: 'New Nail Tech Assistant access request',
    text: `A new account requested access: ${request.email}.${linkText}`,
    html: `<p>A new account requested access:</p><p><strong>${safeEmail}</strong></p>${linkHtml}`,
  });
}

/**
 * Alert for a newly persisted artist share.
 * The caller should invoke this only after its Firestore create succeeds.
 */
export function notifyArtistShareCreated(
  share: ArtistShareNotification
): Promise<void> {
  const adminUrl = share.adminUrl ?? appUrl('/admin/shares');
  const safeDesignName = escapeHtml(share.designName);
  const safeSubmitterName = escapeHtml(share.submitterName);
  const safeSubmitterEmail = escapeHtml(share.submitterEmail);
  const safeNotes = escapeHtml(share.notes).replace(/\n/g, '<br />');
  const safeAdminUrl = adminUrl ? escapeHtml(adminUrl) : null;
  const linkText = adminUrl ? `\nReview submission: ${adminUrl}` : '';
  const linkHtml = safeAdminUrl
    ? `<p><a href="${safeAdminUrl}">Review this submission</a></p>`
    : '';

  return sendEmail('artist_share_created', `artist-share:${share.id}`, {
    subject: `New nail design to review: ${subjectPart(share.designName)}`,
    text: [
      `A new design was shared by ${share.submitterName} (${share.submitterEmail}).`,
      `Design: ${share.designName}`,
      `Notes: ${share.notes}`,
      linkText.trim(),
    ]
      .filter(Boolean)
      .join('\n'),
    html: `<p>A new design was shared by <strong>${safeSubmitterName}</strong> (${safeSubmitterEmail}).</p><p><strong>Design:</strong> ${safeDesignName}</p><p><strong>Notes:</strong><br />${safeNotes}</p>${linkHtml}`,
  });
}
