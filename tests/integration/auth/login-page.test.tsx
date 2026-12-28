import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockCreateBrowserFirebaseClient,
  mockGetAuth,
  mockGoogleProviderParameters,
  mockLoginAction,
  mockSignInWithPopup,
  mockSignOut,
} = vi.hoisted(() => ({
  mockCreateBrowserFirebaseClient: vi.fn(),
  mockGetAuth: vi.fn(),
  mockGoogleProviderParameters: vi.fn(),
  mockLoginAction: vi.fn(),
  mockSignInWithPopup: vi.fn(),
  mockSignOut: vi.fn(),
}));

vi.mock('@/app/(auth)/login/actions', () => ({
  loginAction: mockLoginAction,
}));

vi.mock('@/lib/firebase/client', () => ({
  createBrowserFirebaseClient: mockCreateBrowserFirebaseClient,
}));

vi.mock('firebase/auth', () => ({
  getAuth: mockGetAuth,
  GoogleAuthProvider: vi.fn().mockImplementation(() => ({
    setCustomParameters: mockGoogleProviderParameters,
  })),
  signInWithPopup: mockSignInWithPopup,
  signOut: mockSignOut,
}));

import LoginPage from '@/app/(auth)/login/page';

describe('LoginPage — access request UX', () => {
  beforeEach(() => {
    mockLoginAction.mockReset();
    mockCreateBrowserFirebaseClient.mockReset();
    mockGetAuth.mockReset();
    mockGoogleProviderParameters.mockReset();
    mockSignInWithPopup.mockReset();
    mockSignOut.mockReset();
    mockCreateBrowserFirebaseClient.mockReturnValue({ name: 'client-app' });
    mockGetAuth.mockReturnValue({ name: 'client-auth' });
    mockSignOut.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('offers Google as a verified sign-in method', () => {
    render(<LoginPage />);

    expect(
      screen.getByRole('button', { name: /continue with google/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /continue with email/i })
    ).toBeInTheDocument();
  });

  it('creates a pending approval state for an unapproved Google account', async () => {
    const getIdToken = vi.fn().mockResolvedValue('verified-google-id-token');
    mockSignInWithPopup.mockResolvedValue({ user: { getIdToken } });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: vi.fn().mockResolvedValue({
        error: 'not_allowed',
        message: 'This account is awaiting approval or has been suspended.',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    render(<LoginPage />);
    await user.click(
      screen.getByRole('button', { name: /continue with google/i })
    );

    expect(
      await screen.findByRole('heading', { name: /approval pending/i })
    ).toBeInTheDocument();
    expect(mockGoogleProviderParameters).toHaveBeenCalledWith({
      prompt: 'select_account',
    });
    expect(getIdToken).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'verified-google-id-token' }),
      credentials: 'include',
    });
    expect(mockSignOut).toHaveBeenCalledWith({ name: 'client-auth' });
  });

  it('shows the approval-pending state when the action returns requested', async () => {
    mockLoginAction.mockResolvedValueOnce({ status: 'requested' });
    const user = userEvent.setup();

    render(<LoginPage />);
    await user.type(screen.getByLabelText(/email/i), 'guest@example.com');
    await user.click(
      screen.getByRole('button', { name: /continue with email/i })
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /approval pending/i })
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/studio owner will review your request/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(mockLoginAction).toHaveBeenCalledTimes(1);
  });

  it('keeps the form visible and announces a rejected access request', async () => {
    mockLoginAction.mockResolvedValueOnce({
      status: 'rejected',
      message: 'Only the configured email can sign in.',
    });
    const user = userEvent.setup();

    render(<LoginPage />);
    await user.type(screen.getByLabelText(/email/i), 'blocked@example.com');
    await user.click(
      screen.getByRole('button', { name: /continue with email/i })
    );

    expect(
      await screen.findByText(/only the configured email can sign in/i)
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /continue with email/i })
    ).toBeInTheDocument();
  });
});
