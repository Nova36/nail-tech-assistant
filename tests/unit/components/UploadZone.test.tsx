import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UploadZone } from '@/components/studio/UploadZone';

const { mockFetch, mockCreateObjectURL, mockRevokeObjectURL } = vi.hoisted(
  () => ({
    mockFetch: vi.fn(),
    mockCreateObjectURL: vi.fn(),
    mockRevokeObjectURL: vi.fn(),
  })
);

const reference = (id: string) => ({
  id,
  userId: 'user-1',
  source: 'upload' as const,
  sourceUrl: null,
  storagePath: `users/user-1/references/${id}.jpg`,
  pinterestPinId: null,
  createdAt: '2026-08-24T00:00:00.000Z',
});

function responseFor(id: string) {
  return new Response(JSON.stringify({ ok: true, reference: reference(id) }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('UploadZone — multiple reference uploads', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    mockCreateObjectURL.mockReset();
    mockRevokeObjectURL.mockReset();
    mockCreateObjectURL.mockImplementation((file: File) => `blob:${file.name}`);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: mockCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: mockRevokeObjectURL,
    });
  });

  it('accepts multiple files and uploads them in selection order', async () => {
    mockFetch
      .mockResolvedValueOnce(responseFor('ref-1'))
      .mockResolvedValueOnce(responseFor('ref-2'));
    const onAdd = vi.fn();
    const user = userEvent.setup();

    render(<UploadZone onAdd={onAdd} />);
    const input = screen.getByLabelText(/upload reference/i);
    const first = new File(['first'], 'first.jpg', { type: 'image/jpeg' });
    const second = new File(['second'], 'second.jpg', {
      type: 'image/jpeg',
    });

    await user.upload(input, [first, second]);

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(2));
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(onAdd.mock.calls[0]?.[0].id).toBe('ref-1');
    expect(onAdd.mock.calls[1]?.[0].id).toBe('ref-2');
    expect(onAdd.mock.calls[0]?.[1]).toBe('blob:first.jpg');
    expect(onAdd.mock.calls[1]?.[1]).toBe('blob:second.jpg');
  });

  it('continues uploading valid files after an oversized file', async () => {
    mockFetch.mockResolvedValueOnce(responseFor('ref-valid'));
    const onAdd = vi.fn();
    const onError = vi.fn();
    const user = userEvent.setup();

    render(<UploadZone onAdd={onAdd} onError={onError} />);
    const input = screen.getByLabelText(/upload reference/i);
    const oversized = new File(
      [new Uint8Array(10 * 1024 * 1024 + 1)],
      'large.jpg',
      {
        type: 'image/jpeg',
      }
    );
    const valid = new File(['valid'], 'valid.jpg', { type: 'image/jpeg' });

    await user.upload(input, [oversized, valid]);

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(onError).toHaveBeenCalledWith('file_too_large', 'max 10 MB');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
