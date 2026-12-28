import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockShareWithArtistAction } = vi.hoisted(() => ({
  mockShareWithArtistAction: vi.fn(),
}));

vi.mock('@/app/(authenticated)/design/[designId]/share-actions', () => ({
  shareWithArtistAction: mockShareWithArtistAction,
}));

import { ShareWithNailArtist } from '@/components/ShareWithNailArtist';

describe('ShareWithNailArtist', () => {
  beforeEach(() => {
    mockShareWithArtistAction.mockReset();
  });

  it('submits the design and generation IDs with notes and shows success', async () => {
    mockShareWithArtistAction.mockResolvedValueOnce({
      status: 'success',
      message: 'Shared with your nail artist.',
    });
    const user = userEvent.setup();

    render(
      <ShareWithNailArtist designId="design-1" generationId="generation-1" />
    );
    await user.click(screen.getByText(/share with nail artist/i));
    const notes = screen.getByLabelText(/notes for the artist/i);
    await user.type(notes, 'Please keep the gold accent.');
    await user.click(
      screen.getByRole('button', { name: /send to nail artist/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/shared with your nail artist/i)
      ).toBeInTheDocument();
    });
    expect(mockShareWithArtistAction).toHaveBeenCalledTimes(1);
    const submitted = mockShareWithArtistAction.mock.calls[0]?.[1] as FormData;
    expect(submitted.get('designId')).toBe('design-1');
    expect(submitted.get('generationId')).toBe('generation-1');
    expect(submitted.get('notes')).toBe('Please keep the gold accent.');
  });

  it('uses the signature gradient with accessible interaction states', async () => {
    render(
      <ShareWithNailArtist designId="design-1" generationId="generation-1" />
    );
    await userEvent.setup().click(screen.getByText(/share with nail artist/i));

    const button = screen.getByRole('button', {
      name: /send to nail artist/i,
    });
    expect(button.getAttribute('style')).toContain('var(--gradient-signature)');
    expect(button.className).toContain('focus-visible:ring-2');
    expect(button.className).toContain('disabled:opacity-60');
  });

  it('resets the notes field after a successful share', async () => {
    mockShareWithArtistAction.mockResolvedValueOnce({
      status: 'success',
      message: 'Shared with your nail artist.',
    });
    const user = userEvent.setup();

    render(
      <ShareWithNailArtist designId="design-1" generationId="generation-1" />
    );
    await user.click(screen.getByText(/share with nail artist/i));
    const notes = screen.getByLabelText(/notes for the artist/i);
    await user.type(notes, 'Reset me after sending.');
    await user.click(
      screen.getByRole('button', { name: /send to nail artist/i })
    );

    await waitFor(() => {
      expect(notes).toHaveValue('');
    });
  });

  it('shows an action error when sharing fails', async () => {
    mockShareWithArtistAction.mockResolvedValueOnce({
      status: 'error',
      message: 'Sign in required.',
    });
    const user = userEvent.setup();

    render(
      <ShareWithNailArtist designId="design-1" generationId="generation-1" />
    );
    await user.click(screen.getByText(/share with nail artist/i));
    const notes = screen.getByLabelText(/notes for the artist/i);
    await user.type(notes, 'Keep this note for retry.');
    await user.click(
      screen.getByRole('button', { name: /send to nail artist/i })
    );

    expect(await screen.findByText(/sign in required/i)).toBeInTheDocument();
    expect(notes).toBeInTheDocument();
  });

  it('disables the submit button and shows sharing copy while the action is pending', async () => {
    let resolveAction: (value: {
      status: 'success';
      message: string;
    }) => void = () => {};
    mockShareWithArtistAction.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAction = resolve;
      })
    );
    const user = userEvent.setup();

    render(
      <ShareWithNailArtist designId="design-1" generationId="generation-1" />
    );
    await user.click(screen.getByText(/share with nail artist/i));
    await user.type(
      screen.getByLabelText(/notes for the artist/i),
      'Pending note'
    );
    await user.click(
      screen.getByRole('button', { name: /send to nail artist/i })
    );

    expect(
      await screen.findByRole('button', { name: /sharing/i })
    ).toBeDisabled();

    resolveAction({
      status: 'success',
      message: 'Shared with your nail artist.',
    });
    await waitFor(() => {
      expect(
        screen.getByText(/shared with your nail artist/i)
      ).toBeInTheDocument();
    });
  });
});
