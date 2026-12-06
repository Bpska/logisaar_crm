import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage, { loginSchema } from './login-page';
import { useAuthStore } from '@/stores/auth';

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>staff-home</div>} />
          <Route path="/portal" element={<div>portal-home</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const loginResponse = (role: string) =>
  new Response(
    JSON.stringify({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: { id: '1', email: 'x@y.co', firstName: 'X', lastName: 'Y', organizationId: 'o', role, permissions: [] },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

describe('loginSchema', () => {
  it('rejects bad email and short password', () => {
    expect(loginSchema.safeParse({ email: 'nope', password: 'longenough' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'longenough' }).success).toBe(true);
  });
});

describe('LoginPage', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.getState().logout();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows validation errors and does not call the API', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the server error on failed login', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ statusCode: 401, error: 'Unauthorized', message: 'Invalid credentials' }), { status: 401 }));
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument();
  });

  it('routes staff to / and client role to /portal', async () => {
    fetchMock.mockResolvedValueOnce(loginResponse('admin'));
    const { unmount } = renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(screen.getByText('staff-home')).toBeInTheDocument());
    unmount();

    useAuthStore.getState().logout();
    fetchMock.mockResolvedValueOnce(loginResponse('client'));
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'c@b.co');
    await userEvent.type(screen.getByLabelText('Password'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(screen.getByText('portal-home')).toBeInTheDocument());
  });
});
