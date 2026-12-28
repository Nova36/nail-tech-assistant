import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const serviceWorker = readFileSync('public/sw.js', 'utf8');

describe('push service worker', () => {
  it('handles push payloads and displays a notification', () => {
    expect(serviceWorker).toContain("addEventListener('push'");
    expect(serviceWorker).toContain('self.registration.showNotification');
  });

  it('focuses an existing app window or opens the notification URL', () => {
    expect(serviceWorker).toContain("addEventListener('notificationclick'");
    expect(serviceWorker).toContain('matchAll({ type:');
    expect(serviceWorker).toContain('self.clients.openWindow(targetUrl)');
  });
});
