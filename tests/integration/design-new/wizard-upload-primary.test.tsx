import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const { mockCreateDesign, mockFetch } = vi.hoisted(() => ({
  mockCreateDesign: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock('@/app/(authenticated)/design/actions', () => ({
  createDesign: mockCreateDesign,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const refs = ['ref-1', 'ref-2', 'ref-3'].map((id) => ({
  id,
  userId: 'user-1',
  source: 'upload' as const,
  sourceUrl: null,
  storagePath: `users/user-1/references/${id}.jpg`,
  pinterestPinId: null,
  createdAt: '2026-08-24T00:00:00.000Z',
}));

let Wizard: typeof import('@/app/(authenticated)/design/new/Wizard').Wizard;

beforeAll(async () => {
  Wizard = (await import('@/app/(authenticated)/design/new/Wizard')).Wizard;
});

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  mockCreateDesign.mockReset();
  mockFetch.mockReset();
  let objectUrlIndex = 0;
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => `blob:upload-${++objectUrlIndex}`),
  });
  mockFetch
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, reference: refs[0] }))
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, reference: refs[1] }))
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, reference: refs[2] }))
    );
});

afterEach(() => {
  cleanup();
});

async function uploadFiles(
  user: ReturnType<typeof userEvent.setup>,
  files: File[],
  expectedCount: number
) {
  await user.upload(screen.getByLabelText(/upload reference/i), files);
  await waitFor(() => {
    const label = `${expectedCount} reference${expectedCount === 1 ? '' : 's'}`;
    expect(screen.getByText(label)).toBeInTheDocument();
  });
}

describe('Wizard — uploaded reference primary selection', () => {
  it('makes the first uploaded image primary and keeps it primary for later uploads', async () => {
    const user = userEvent.setup();
    render(<Wizard initialPins={[]} />);

    await uploadFiles(
      user,
      [
        new File(['first'], 'first.jpg', { type: 'image/jpeg' }),
        new File(['second'], 'second.jpg', { type: 'image/jpeg' }),
      ],
      2
    );
    await user.click(screen.getByRole('button', { name: /continue/i }));

    const initialCards = screen.getAllByRole('article');
    expect(within(initialCards[0]!).getByText('Primary')).toBeInTheDocument();
    expect(
      within(initialCards[1]!).getByRole('button', { name: /mark as primary/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /back/i }));
    await uploadFiles(
      user,
      [new File(['third'], 'third.jpg', { type: 'image/jpeg' })],
      3
    );
    await user.click(screen.getByRole('button', { name: /continue/i }));

    const cards = screen.getAllByRole('article');
    expect(within(cards[0]!).getByText('Primary')).toBeInTheDocument();
    expect(within(cards[1]!).queryByText('Primary')).not.toBeInTheDocument();
    expect(within(cards[2]!).queryByText('Primary')).not.toBeInTheDocument();
  });

  it('preserves an explicit primary choice when another image finishes uploading', async () => {
    const user = userEvent.setup();
    render(<Wizard initialPins={[]} />);

    await uploadFiles(
      user,
      [
        new File(['first'], 'first.jpg', { type: 'image/jpeg' }),
        new File(['second'], 'second.jpg', { type: 'image/jpeg' }),
      ],
      2
    );
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await user.click(screen.getByRole('button', { name: /mark as primary/i }));

    const selectedCards = screen.getAllByRole('article');
    expect(within(selectedCards[1]!).getByText('Primary')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /back/i }));
    await uploadFiles(
      user,
      [new File(['third'], 'third.jpg', { type: 'image/jpeg' })],
      3
    );
    await user.click(screen.getByRole('button', { name: /continue/i }));

    const cards = screen.getAllByRole('article');
    expect(within(cards[0]!).queryByText('Primary')).not.toBeInTheDocument();
    expect(within(cards[1]!).getByText('Primary')).toBeInTheDocument();
    expect(within(cards[2]!).queryByText('Primary')).not.toBeInTheDocument();
  });
});
