import { loanReminder, loanReminderOwner } from '../native/loanReminder';
import { loanDebtsCache } from './loanDebtsCache';
import { offlineLoanDebtQueue } from './offlineLoanDebtQueue';
import type { LoanDebt } from '../types/loanDebt';
import type { LoanDebtChange } from './loanDebts';
import type { BillScope } from './recurringBills';

export type LoanReminderScope = BillScope & { token: string };
let revision = 0;
let syncRevision = 0;
let current: LoanReminderScope | null = null;
let records: LoanDebt[] = [];
let ready: Promise<void> = Promise.resolve();
const matches = (scope: BillScope) =>
  current && loanReminderOwner(scope) === loanReminderOwner(current);
export const loanReminderSession = {
  async set(scope: LoanReminderScope | null) {
    const version = ++revision;
    syncRevision++;
    current = scope;
    records = [];
    if (!loanReminder.isSupported) return;
    ready = loanReminder.activate(scope).then(async () => {
      if (!scope) return;
      const cached = await loanDebtsCache.read(scope.userId);
      if (version === revision) records = cached?.records ?? [];
    });
    try {
      await ready;
      if (scope && version === revision) await this.sync(scope);
    } catch (error) {
      if (scope && version === revision)
        await loanReminder.invalidate(scope).catch(() => undefined);
      throw error;
    }
  },
  async changed(change: LoanDebtChange) {
    const scope = current;
    const version = revision;
    if (
      !scope ||
      change.token !== scope.token ||
      change.server !== scope.server
    )
      return;
    await ready;
    if (version !== revision) return;
    const incoming = change.records.filter(row => row.user_id === scope.userId);
    const ids = new Set(incoming.map(row => row.id));
    records = change.replace
      ? incoming
      : records
          .filter(row => row.id !== change.removedId && !ids.has(row.id))
          .concat(incoming);
    await this.sync(scope);
    if (version === revision) await loanDebtsCache.save(scope.userId, records);
  },
  async sync(scope: BillScope) {
    if (!loanReminder.isSupported || !matches(scope)) return;
    const version = revision;
    const request = ++syncRevision;
    try {
      await ready;
      const changes = await offlineLoanDebtQueue.list(scope.userId);
      if (version === revision && request === syncRevision)
        await loanReminder.sync(
          scope,
          offlineLoanDebtQueue.apply(records, changes),
        );
    } catch (error) {
      if (version === revision && request === syncRevision)
        await loanReminder.invalidate(scope).catch(() => undefined);
      throw error;
    }
  },
};
