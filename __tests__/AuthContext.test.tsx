import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { widgetWalletPreference } from '../src/services/widgetWalletPreference';
import { authService } from '../src/services/auth';
import * as api from '../src/services/api';
import type { AuthUser } from '../src/types/auth';

jest.mock('../src/services/auth', () => ({
  authService: {
    login: jest.fn(),
    getProfile: jest.fn(),
    logout: jest.fn().mockResolvedValue({}),
    updateProfile: jest.fn(),
  },
}));
const profile: AuthUser = {
  id: 1,
  email: 'one@example.test',
  role: 'BASIC',
  wallet_count: 0,
  profile_setup_completed: true,
};
const login = {
  message: 'ok',
  token: 'initial',
  accessToken: 'initial',
  refreshToken: 'refresh',
  expiresIn: 600,
};
let current!: ReturnType<typeof useAuth>;
const Probe = () => {
  current = useAuth();
  return null;
};
let renderer: ReactTestRenderer.ReactTestRenderer;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.removeItem('quan_ly_chi_tieu_auth_session');
  jest.mocked(authService.login).mockResolvedValue(login);
  jest.mocked(authService.getProfile).mockResolvedValue(profile);
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
});
afterEach(async () => {
  await act(() => renderer.unmount());
  jest.restoreAllMocks();
});

it('does not resurrect a login that finishes after sign out', async () => {
  let resolve!: (value: typeof login) => void;
  jest.mocked(authService.login).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  let pending!: Promise<void>;
  let rejected!: Promise<void>;
  await act(async () => {
    pending = current.signIn('one@example.test', 'password');
    rejected = pending.catch(() => undefined);
  });
  await act(() => current.signOut());
  await act(async () => {
    resolve(login);
    await rejected;
  });
  expect(current.user).toBeNull();
  expect(current.token).toBeNull();
  expect(
    await AsyncStorage.getItem('quan_ly_chi_tieu_auth_session'),
  ).toBeNull();
});

it('does not restore an older access token after profile loading refreshes it', async () => {
  // Remount with a spy so the test can simulate the real API refresh callback.
  await act(() => renderer.unmount());
  const configure = jest.spyOn(api, 'configureAuthSession');
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
  jest.mocked(authService.getProfile).mockImplementationOnce(async () => {
    configure.mock.calls.at(-1)?.[0]?.onTokens({
      accessToken: 'renewed',
      refreshToken: 'renewed-refresh',
      expiresIn: 600,
    });
    return profile;
  });
  await act(async () => current.signIn('one@example.test', 'password'));
  expect(current.token).toBe('renewed');
  expect(current.refreshToken).toBe('renewed-refresh');
});

it('ignores an old profile update after switching accounts', async () => {
  await act(async () => current.signIn('one@example.test', 'password'));
  let resolve!: (value: AuthUser) => void;
  jest.mocked(authService.updateProfile).mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  let settled!: Promise<void>;
  await act(async () => {
    settled = current
      .updateProfile({ full_name: 'Old' })
      .catch(() => undefined);
  });
  await act(() => current.signOut());
  jest
    .mocked(authService.getProfile)
    .mockResolvedValueOnce({ ...profile, id: 2 });
  await act(async () => current.signIn('two@example.test', 'password'));
  await act(async () => {
    resolve({ ...profile, full_name: 'Old' });
    await settled;
  });
  expect(current.user?.id).toBe(2);
});

it('keeps a stored session during a server outage and restores it on retry', async () => {
  await act(() => renderer.unmount());
  const stored = JSON.stringify({
    accessToken: 'saved',
    refreshToken: 'saved-refresh',
    accessTokenExpiresAt: Date.now() + 600000,
  });
  await AsyncStorage.setItem('quan_ly_chi_tieu_auth_session', stored);
  jest
    .mocked(authService.getProfile)
    .mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
  expect(current.sessionRestoreError).toContain('Không kết nối được');
  expect(current.user).toBeNull();
  expect(await AsyncStorage.getItem('quan_ly_chi_tieu_auth_session')).toBe(
    stored,
  );
  await act(async () => {
    await current.retryRestoreSession();
  });
  expect(current.sessionRestoreError).toBeNull();
  expect(current.user?.id).toBe(1);
  expect(current.token).toBe('saved');
});

const remountStored = async (stored: unknown) => {
  await act(() => renderer.unmount());
  await AsyncStorage.setItem(
    'quan_ly_chi_tieu_auth_session',
    JSON.stringify(stored),
  );
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
};

it('finishes restoration and shows login after discarding a session from another backend', async () => {
  await remountStored({
    accessToken: 'old-server-token',
    refreshToken: 'old-refresh',
    accessTokenExpiresAt: Date.now() + 600000,
    server: 'https://different-backend.invalid',
    user: profile,
  });
  expect(current.user).toBeNull();
  expect(current.token).toBeNull();
  expect(current.isRestoringSession).toBe(false);
  expect(current.isLoading).toBe(false);
});
it('opens a verified local profile before a slow/offline API, even if its access token is expired', async () => {
  let fail!: (error: Error) => void;
  jest.mocked(authService.getProfile).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  await remountStored({
    accessToken: 'saved',
    refreshToken: 'saved-refresh',
    accessTokenExpiresAt: 1,
    user: profile,
    server: api.getApiBaseUrl(),
  });
  expect(current.isAuthenticated).toBe(true);
  expect(current.isRestoringSession).toBe(false);
  expect(current.isOfflineSession).toBe(true);
  await act(async () => fail(new TypeError('Failed to fetch')));
  expect(current.user?.id).toBe(1);
  expect(current.sessionRestoreError).toBeNull();
  await act(async () => {
    expect(await current.retryRestoreSession()).toBe(true);
  });
  expect(current.isOfflineSession).toBe(false);
});
it('never reuses another backend profile or restores local access after a confirmed auth rejection', async () => {
  await remountStored({
    accessToken: 'saved',
    refreshToken: 'refresh',
    accessTokenExpiresAt: 1,
    user: profile,
    server: 'https://other.invalid',
  });
  expect(current.user).toBeNull();
  jest
    .mocked(authService.getProfile)
    .mockRejectedValueOnce(new api.ApiError('revoked', 401));
  await remountStored({
    accessToken: 'saved',
    refreshToken: 'refresh',
    accessTokenExpiresAt: 1,
    user: profile,
    server: api.getApiBaseUrl(),
  });
  expect(current.user).toBeNull();
  expect(current.isAuthenticated).toBe(false);
  expect(
    await AsyncStorage.getItem('quan_ly_chi_tieu_auth_session'),
  ).toBeNull();
});
it('sign out removes both credentials and the offline profile', async () => {
  await act(async () => current.signIn('one@example.test', 'password'));
  expect(
    JSON.parse((await AsyncStorage.getItem('quan_ly_chi_tieu_auth_session'))!)
      .user.id,
  ).toBe(1);
  await act(() => current.signOut());
  expect(current.user).toBeNull();
  expect(
    await AsyncStorage.getItem('quan_ly_chi_tieu_auth_session'),
  ).toBeNull();
});

it('clears the last widget wallet when signing out', async () => {
  await act(async () => current.signIn('one@example.test', 'password'));
  const scope = { userId: profile.id, server: api.getApiStorageBaseUrl() };
  await widgetWalletPreference.remember(scope, 7);
  expect(await widgetWalletPreference.read(scope, [{ id: 7 }] as never)).toBe(
    7,
  );
  await act(async () => current.signOut());
  await widgetWalletPreference.activate(scope);
  expect(
    await widgetWalletPreference.read(scope, [{ id: 7 }] as never),
  ).toBeNull();
});

it('activates the widget owner before authenticated child effects can read the preference', async () => {
  const order: string[] = [];
  const original = widgetWalletPreference.activate;
  const activation = jest
    .spyOn(widgetWalletPreference, 'activate')
    .mockImplementation(scope => {
      if (scope) order.push('activate');
      return original(scope);
    });
  const Child = () => {
    const { user } = useAuth();
    React.useEffect(() => {
      if (user) order.push('child');
    }, [user]);
    return null;
  };
  await act(async () =>
    renderer.update(
      <AuthProvider>
        <Probe />
        <Child />
      </AuthProvider>,
    ),
  );
  await act(async () => current.signIn('one@example.test', 'password'));
  expect(order.indexOf('activate')).toBeGreaterThanOrEqual(0);
  expect(order.indexOf('activate')).toBeLessThan(order.indexOf('child'));
  activation.mockRestore();
});
