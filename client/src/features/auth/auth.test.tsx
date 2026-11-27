import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@wandermatch/shared';
import { ToastProvider } from '@/components/common';
import { ApiError } from '@/lib/api';
import { RequireAuth } from '@/routes/guards';
import LoginPage, { safeNext } from './LoginPage';
import RegisterPage from './RegisterPage';

const auth = {
  user: null as Me | null,
  loading: false,
  emailDelivery: 'smtp' as const,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  setUser: vi.fn(),
  reload: vi.fn(),
};
vi.mock('./AuthContext', () => ({ useAuth: () => auth, useMe: () => auth.user }));

const me = (overrides: Partial<Me> = {}) =>
  ({
    id: 'u1',
    name: 'Asha Rao',
    email: 'asha@example.com',
    onboardingCompleted: true,
    emailVerified: true,
    role: 'USER',
    ...overrides,
  }) as Me;

function Where() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/trips/:id" element={<p>Private trip</p>} />
          </Route>
          <Route path="*" element={<Where />} />
        </Routes>
        <Routes>
          <Route path="/login" element={<Where />} />
          <Route path="*" element={null} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = null;
  auth.loading = false;
});

describe('LoginPage', () => {
  it('shows validation messages and does not call the API for an empty form', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('rejects a malformed email address', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'Travel@123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('shows the server error when sign-in is rejected and lets the user try again', async () => {
    auth.login.mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.'));
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'Wrong@12345');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
  });

  it('signs in with normalised credentials and goes to the dashboard', async () => {
    auth.login.mockResolvedValueOnce(me());
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(screen.getByLabelText('Email'), '  Asha@Example.com ');
    await user.type(screen.getByLabelText('Password'), 'Travel@123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'));
    expect(auth.login).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'Travel@123' });
  });

  it('returns to the page named in ?next=, but only for same-site paths', async () => {
    auth.login.mockResolvedValueOnce(me());
    const user = userEvent.setup();
    renderAt('/login?next=%2Fmatches%3Fscope%3Dactive');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'Travel@123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/matches?scope=active'));
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('/trips')).toBe('/trips');
  });

  it('sends people who have not finished onboarding to the wizard', async () => {
    auth.login.mockResolvedValueOnce(me({ onboardingCompleted: false }));
    const user = userEvent.setup();
    renderAt('/login?next=%2Ftrips');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'Travel@123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/onboarding'));
  });

  it('toggles password visibility accessibly', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
  });
});

describe('RegisterPage', () => {
  const adultDob = '1996-04-12';
  const fill = async (
    user: ReturnType<typeof userEvent.setup>,
    opts: { dob?: string; password?: string; terms?: boolean } = {},
  ) => {
    await user.type(screen.getByLabelText('Full name'), 'Asha Rao');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), opts.password ?? 'Travel@123');
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: opts.dob ?? adultDob } });
    if (opts.terms !== false) await user.click(screen.getByRole('checkbox'));
  };

  it('requires every field and the terms checkbox', async () => {
    const user = userEvent.setup();
    renderAt('/register');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Name must be at least 2 characters')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(screen.getByText('Use the format YYYY-MM-DD')).toBeInTheDocument();
    expect(screen.getByText('You must accept the Terms and Privacy Policy')).toBeInTheDocument();
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('enforces the 18+ rule and password strength before calling the API', async () => {
    const user = userEvent.setup();
    renderAt('/register');
    const year = new Date().getUTCFullYear() - 16;
    await fill(user, { dob: `${year}-01-15`, password: 'onlyletters' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('You must be at least 18 years old to use WanderMatch')).toBeInTheDocument();
    expect(screen.getByText('Password must include at least one letter and one number')).toBeInTheDocument();
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('will not submit until the terms are accepted', async () => {
    const user = userEvent.setup();
    renderAt('/register');
    await fill(user, { terms: false });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('You must accept the Terms and Privacy Policy')).toBeInTheDocument();
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('shows a duplicate-email error from the server next to the email field', async () => {
    auth.register.mockRejectedValueOnce(
      new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Try signing in instead.'),
    );
    const user = userEvent.setup();
    renderAt('/register');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true'));
    expect(
      screen.getAllByText('An account with this email already exists. Try signing in instead.').length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
  });

  it('creates the account, shows the server message and continues to onboarding', async () => {
    auth.register.mockResolvedValueOnce({
      user: me({ onboardingCompleted: false, emailVerified: false }),
      message: 'Account created. We sent a verification link to your email.',
    });
    const user = userEvent.setup();
    renderAt('/register');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/onboarding'));
    expect(auth.register).toHaveBeenCalledWith({
      name: 'Asha Rao',
      email: 'asha@example.com',
      password: 'Travel@123',
      dateOfBirth: adultDob,
      acceptTerms: true,
    });
    expect(screen.getByText('Account created. We sent a verification link to your email.')).toBeInTheDocument();
  });

  it('links to the terms and privacy policy', () => {
    renderAt('/register');
    expect(screen.getByRole('link', { name: 'Terms of use' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy');
  });
});

describe('RequireAuth', () => {
  it('redirects guests to the login page and remembers where they were going', async () => {
    renderAt('/trips/abc123?tab=expenses');
    expect(screen.queryByText('Private trip')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/login?next=%2Ftrips%2Fabc123%3Ftab%3Dexpenses');
  });

  it('shows a loading state while the session is being resolved, without flashing protected content', () => {
    auth.loading = true;
    renderAt('/trips/abc123');
    expect(screen.getByRole('status')).toHaveTextContent('Loading WanderMatch');
    expect(screen.queryByText('Private trip')).not.toBeInTheDocument();
  });

  it('renders the protected page for a signed-in user', () => {
    auth.user = me();
    renderAt('/trips/abc123');
    expect(screen.getByText('Private trip')).toBeInTheDocument();
  });
});
