import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GenerationErrorState } from '@/components/studio/GenerationErrorState';

describe('GenerationErrorState — budget_exceeded', () => {
  it('renders allowance-specific copy and only the adjust action', () => {
    const onAdjust = vi.fn();
    const onRetry = vi.fn();

    render(
      <GenerationErrorState
        errorCode="budget_exceeded"
        message="monthly budget exceeded"
        onAdjust={onAdjust}
        onRetry={onRetry}
      />
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/monthly allowance reached/i)).toBeInTheDocument();
    expect(
      screen.getByText(/allowance resets on the first day of next month/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /back to adjust/i })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
