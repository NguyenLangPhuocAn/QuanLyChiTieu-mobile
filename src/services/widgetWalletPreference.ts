import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Wallet } from '../types/wallet';

type Scope = { userId: number; server: string };
const KEY = 'quan_ly_chi_tieu_widget_last_wallet_v1';
const owner = (scope: Scope) => JSON.stringify([scope.server, scope.userId]);
let current: string | null | undefined;
let revision = 0;
let pending: Promise<unknown> = Promise.resolve();
const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
  const result = pending.catch(() => undefined).then(operation);
  pending = result.catch(() => undefined);
  return result;
};

export const widgetWalletPreference = {
  // A cold restore keeps the same owner's choice; account changes/logout erase it.
  activate(scope: Scope | null): Promise<void> {
    const next = scope ? owner(scope) : null;
    if (current === next) return pending.then(() => undefined);
    const previous = current;
    current = next;
    const version = ++revision;
    return enqueue(async () => {
      // Queue order ensures a logout/switch erases the old choice even if a
      // same-account login arrives before this asynchronous removal finishes.
      if (next === null || (previous !== undefined && previous !== next)) {
        await AsyncStorage.removeItem(KEY);
        return;
      }
      const raw = await AsyncStorage.getItem(KEY);
      if (version !== revision) return;
      let stored: { owner?: string } | null = null;
      try {
        stored = raw ? JSON.parse(raw) : null;
      } catch {
        /* Discard a damaged preference, never block sign-in. */
      }
      if (!next || stored?.owner !== next) await AsyncStorage.removeItem(KEY);
    });
  },
  read(scope: Scope, wallets: Wallet[]): Promise<number | null> {
    const version = revision;
    return enqueue(async () => {
      if (current !== owner(scope) || version !== revision) return null;
      const raw = await AsyncStorage.getItem(KEY);
      if (current !== owner(scope) || version !== revision) return null;
      try {
        const stored = raw ? JSON.parse(raw) : null;
        if (
          stored?.owner === current &&
          wallets.some(w => w.id > 0 && w.id === stored.walletId)
        )
          return stored.walletId as number;
      } catch {
        /* Treat invalid storage as no selection. */
      }
      await AsyncStorage.removeItem(KEY);
      return null;
    });
  },
  remember(scope: Scope, walletId: number): Promise<void> {
    const version = revision;
    return enqueue(async () => {
      if (
        current !== owner(scope) ||
        version !== revision ||
        !Number.isSafeInteger(walletId) ||
        walletId <= 0
      )
        return;
      await AsyncStorage.setItem(
        KEY,
        JSON.stringify({ owner: current, walletId }),
      );
    });
  },
};
