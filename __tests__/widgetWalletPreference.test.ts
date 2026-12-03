import AsyncStorage from '@react-native-async-storage/async-storage';
import { widgetWalletPreference as preference } from '../src/services/widgetWalletPreference';
import type { Wallet } from '../src/types/wallet';
const scope = { userId: 1, server: 'http://qa.test' };
const wallets = [{ id: 7, currency: 'VND' }] as Wallet[];
beforeEach(async () => {
  await preference.activate(null);
  await preference.activate(scope);
});
it('persists a used wallet and keeps it for the same session', async () => {
  await preference.remember(scope, 7);
  await preference.activate(scope);
  expect(await preference.read(scope, wallets)).toBe(7);
});
it('keeps the same account choice across a cold JS runtime restore', async () => {
  await preference.remember(scope, 7);
  let restored!: typeof preference;
  jest.isolateModules(() => {
    // Recreate the JS module while retaining the same native storage backend.
    jest.doMock('@react-native-async-storage/async-storage', () => ({
      __esModule: true,
      default: AsyncStorage,
    }));
    restored =
      require('../src/services/widgetWalletPreference').widgetWalletPreference;
  });
  await restored.activate(scope);
  expect(await restored.read(scope, wallets)).toBe(7);
});
it.each([
  { userId: 2, server: scope.server },
  { userId: 1, server: 'http://other.test' },
])('erases the previous choice on scope change %j', async next => {
  await preference.remember(scope, 7);
  await preference.activate(next);
  await preference.activate(scope);
  expect(await preference.read(scope, wallets)).toBeNull();
});
it('erases the choice on logout and ignores a late save from the old account', async () => {
  await preference.remember(scope, 7);
  const logout = preference.activate(null);
  const late = preference.remember(scope, 7);
  await Promise.all([logout, late]);
  await preference.activate(scope);
  expect(await preference.read(scope, wallets)).toBeNull();
});
it('rejects a missing wallet rather than selecting a replacement', async () => {
  await preference.remember(scope, 7);
  expect(await preference.read(scope, [])).toBeNull();
  expect(await preference.read(scope, wallets)).toBeNull();
});
it('ignores a preference read completing after an account switch', async () => {
  await preference.remember(scope, 7);
  const reading = preference.read(scope, wallets);
  const switching = preference.activate({ ...scope, userId: 2 });
  expect(await reading).toBeNull();
  await switching;
});
it('treats invalid persisted JSON as no preference', async () => {
  await AsyncStorage.setItem('quan_ly_chi_tieu_widget_last_wallet_v1', '{');
  expect(await preference.read(scope, wallets)).toBeNull();
});

it('does not resurrect a choice after an immediate logout/login of the same account', async () => {
  await preference.remember(scope, 7);
  const logout = preference.activate(null);
  const login = preference.activate(scope);
  await Promise.all([logout, login]);
  expect(await preference.read(scope, wallets)).toBeNull();
});
it('clears choices even if switching away and back is faster than storage', async () => {
  await preference.remember(scope, 7);
  const away = preference.activate({ ...scope, userId: 2 });
  const back = preference.activate(scope);
  await Promise.all([away, back]);
  expect(await preference.read(scope, wallets)).toBeNull();
});
