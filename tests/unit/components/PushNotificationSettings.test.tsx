import { readFileSync } from 'node:fs';

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PushNotificationSettings } from '@/components/notifications/PushNotificationSettings';

describe('PushNotificationSettings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('explains when push has not been configured for this deployment', async () => {
    render(<PushNotificationSettings />);

    await waitFor(() => {
      expect(
        screen.getByText(/not configured for this deployment/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /enable notifications/i })
    ).toBeNull();
  });

  it('uses the authenticated push subscription route contract', () => {
    const source = readFileSync(
      'components/notifications/PushNotificationSettings.tsx',
      'utf8'
    );
    expect(source).toContain("fetch('/api/push/subscriptions'");
    expect(source).toContain(
      "callSubscriptionEndpoint('POST', subscription.toJSON())"
    );
    expect(source).toContain("callSubscriptionEndpoint('DELETE'");
  });

  it('keeps the enable action on the signature gradient and disable action secondary', () => {
    const source = readFileSync(
      'components/notifications/PushNotificationSettings.tsx',
      'utf8'
    );
    expect(source).toContain("background: 'var(--gradient-signature)'");
    expect(source).toContain("'bg-primary text-primary-foreground");
    expect(source).toContain('active:translate-y-px');
    expect(source).toContain('disabled:cursor-not-allowed');
  });
});
