import { describe, expect, it } from 'vitest';

import manifest from '@/app/manifest';

describe('web app manifest', () => {
  it('declares an installable standalone Nail Tech Assistant app', () => {
    const value = manifest();
    expect(value.name).toBe('Nail Tech Assistant');
    expect(value.short_name).toBe('Nail Assistant');
    expect(value.start_url).toBe('/');
    expect(value.scope).toBe('/');
    expect(value.display).toBe('standalone');
    expect(value.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: '/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
        }),
        expect.objectContaining({
          src: '/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        }),
      ])
    );
  });
});
