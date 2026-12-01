import { NativeModules, Platform } from 'react-native';
import type { BillScope } from '../services/recurringBills';
import type { LoanDebt } from '../types/loanDebt';
import type { BillReminderState } from './billReminder';

export type LoanReminderState = BillReminderState;
type Bridge = {
  activate(owner: string | null): Promise<void>;
  sync(owner: string, payload: string): Promise<void>;
  invalidate(owner: string): Promise<void>;
  getState(owner: string): Promise<string>;
  save(
    owner: string,
    enabled: boolean,
    hour: number,
    minute: number,
  ): Promise<string>;
  validatedLink(owner: string, url: string): Promise<string | null>;
};
const bridge = NativeModules.LoanReminder as Bridge | undefined;
export const loanReminderOwner = (scope: BillScope) =>
  `${scope.server.replace(/\/+$/, '')}|${scope.userId}`;
const dueDate = (value?: string | null) => {
  const day = value?.slice(0, 10);
  if (!day || !/^20\d\d-\d\d-\d\d$|^21\d\d-\d\d-\d\d$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === day
    ? day
    : null;
};
// Keep only scheduling metadata; names, amounts and notes never cross this bridge.
export const loanReminderPayload = (scope: BillScope, records: LoanDebt[]) =>
  JSON.stringify({
    version: 1,
    loans: records.flatMap(record => {
      const date = dueDate(record.due_date);
      return Number.isSafeInteger(record.id) &&
        record.id > 0 &&
        record.user_id === scope.userId &&
        ['OPEN', 'OVERDUE'].includes(record.status) &&
        Number.isFinite(Number(record.remaining_amount)) &&
        Number(record.remaining_amount) > 0 &&
        date
        ? [{ id: String(record.id), dueDate: date, open: true }]
        : [];
    }),
  });
const requireBridge = () => {
  if (Platform.OS !== 'android' || !bridge)
    throw Error('Cần bản Android hỗ trợ nhắc khoản vay/nợ.');
  return bridge;
};
export const loanReminder = {
  isSupported: Platform.OS === 'android' && Boolean(bridge),
  activate: (scope: BillScope | null) =>
    requireBridge().activate(scope ? loanReminderOwner(scope) : null),
  sync: (scope: BillScope, records: LoanDebt[]) =>
    requireBridge().sync(
      loanReminderOwner(scope),
      loanReminderPayload(scope, records),
    ),
  invalidate: (scope: BillScope) =>
    requireBridge().invalidate(loanReminderOwner(scope)),
  state: async (scope: BillScope): Promise<LoanReminderState> =>
    JSON.parse(await requireBridge().getState(loanReminderOwner(scope))),
  save: async (
    scope: BillScope,
    enabled: boolean,
    hour: number,
    minute: number,
  ): Promise<LoanReminderState> =>
    JSON.parse(
      await requireBridge().save(
        loanReminderOwner(scope),
        enabled,
        hour,
        minute,
      ),
    ),
  validatedLink: (scope: BillScope, url: string) =>
    requireBridge().validatedLink(loanReminderOwner(scope), url),
};
