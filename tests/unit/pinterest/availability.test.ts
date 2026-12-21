import { describe, expect, it } from 'vitest';

import { isPinterestBoardsEnabled } from '@/lib/pinterest/availability';

describe('isPinterestBoardsEnabled', () => {
  it('disables the preserved integration in production by default', () => {
    expect(isPinterestBoardsEnabled('production', undefined)).toBe(false);
  });

  it('allows an explicit production re-enable override', () => {
    expect(isPinterestBoardsEnabled('production', 'true')).toBe(true);
  });

  it('keeps the integration available in local development', () => {
    expect(isPinterestBoardsEnabled('development', undefined)).toBe(true);
  });
});
