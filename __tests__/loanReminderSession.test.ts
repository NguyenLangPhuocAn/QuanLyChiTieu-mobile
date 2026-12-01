import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loanReminder,
  loanReminderOwner,
  loanReminderPayload,
} from '../src/native/loanReminder';
import { loanReminderSession } from '../src/services/loanReminderSession';
import { loanDebtsCache } from '../src/services/loanDebtsCache';
import { offlineLoanDebtQueue } from '../src/services/offlineLoanDebtQueue';
import type { LoanDebt } from '../src/types/loanDebt';
jest.mock('../src/services/api', () => ({
  ...jest.requireActual('../src/services/api'),
  getApiStorageBaseUrl: () => 'https://qa.invalid',
}));
jest.mock('../src/native/loanReminder', () => ({
  ...jest.requireActual('../src/native/loanReminder'),
  loanReminder: {
    isSupported: true,
    activate: jest.fn(async () => {}),
    sync: jest.fn(async () => {}),
    invalidate: jest.fn(async () => {}),
  },
}));
const a = { userId: 7, server: 'https://qa.invalid', token: 'account-a' };
const b = { userId: 8, server: 'https://qa.invalid', token: 'account-b' };
const loan: LoanDebt = {
  id: 42,
  user_id: 7,
  person_name: 'Minh Anh',
  type: 'BORROWED',
  principal_amount: 123456,
  remaining_amount: 123456,
  settled_amount: 0,
  currency: 'VND',
  due_date: '2026-12-10T00:00:00.000Z',
  note: 'Nội dung riêng tư',
  opening_wallet_id: 3,
  opening_transaction_id: 5,
  status: 'OPEN',
  payments: [],
};
beforeEach(async () => {
  jest.restoreAllMocks();
  await loanReminderSession.set(null);
  await Promise.all(
    [a, b].flatMap(scope => [
      AsyncStorage.removeItem(`loan-debts:v1:${scope.server}:${scope.userId}`),
      AsyncStorage.removeItem(
        `offline-loan-debts:v1:${scope.server}:${scope.userId}`,
      ),
    ]),
  );
  jest.clearAllMocks();
});
it('mirrors only open borrowed/lent scheduling metadata, never names, notes or amounts', () => {
  const text = loanReminderPayload(a, [
    loan,
    { ...loan, id: 43, type: 'LENT', status: 'OVERDUE' },
    { ...loan, id: 44, status: 'PAID' },
    { ...loan, id: 45, remaining_amount: 0 },
    { ...loan, id: 46, due_date: null },
    { ...loan, id: 47, user_id: 8 },
    { ...loan, id: 48, due_date: '2026-02-30' },
  ]);
  expect(JSON.parse(text).loans).toEqual([
    { id: '42', dueDate: '2026-12-10', open: true },
    { id: '43', dueDate: '2026-12-10', open: true },
  ]);
  expect(text).not.toMatch(/Minh Anh|riêng tư|123456/);
  expect(loanReminderOwner({ ...a, server: a.server + '/' })).toBe(
    loanReminderOwner(a),
  );
  expect(loanReminderOwner(b)).not.toBe(loanReminderOwner(a));
});
it('hydrates cached data, applies offline due edits, and reverts discarded edits', async () => {
  await loanDebtsCache.save(a.userId, [loan]);
  await loanReminderSession.set(a);
  await offlineLoanDebtQueue.update(a.userId, loan, {
    person_name: loan.person_name,
    due_date: '2026-12-15',
    note: null,
  });
  await loanReminderSession.sync(a);
  expect(jest.mocked(loanReminder.sync).mock.calls.at(-1)![1][0].due_date).toBe(
    '2026-12-15',
  );
  await offlineLoanDebtQueue.discard(
    a.userId,
    await offlineLoanDebtQueue.preview(a.userId),
  );
  await loanReminderSession.sync(a);
  expect(jest.mocked(loanReminder.sync).mock.calls.at(-1)![1][0].due_date).toBe(
    loan.due_date,
  );
});
it('tracks creation, partial loads, payment and deletion while preserving other loans', async () => {
  await loanDebtsCache.save(a.userId, [loan]);
  await loanReminderSession.set(a);
  await loanReminderSession.changed({
    ...a,
    records: [{ ...loan, id: 43 }],
    replace: false,
  });
  expect(jest.mocked(loanReminder.sync).mock.calls.at(-1)![1]).toHaveLength(2);
  await loanReminderSession.changed({
    ...a,
    records: [{ ...loan, status: 'PAID', remaining_amount: 0 }],
    replace: false,
  });
  const rows = jest.mocked(loanReminder.sync).mock.calls.at(-1)![1];
  expect(
    JSON.parse(loanReminderPayload(a, rows)).loans.map(
      (x: { id: string }) => x.id,
    ),
  ).toEqual(['43']);
  await loanReminderSession.changed({
    ...a,
    records: [],
    replace: false,
    removedId: 43,
  });
  expect(
    JSON.parse(
      loanReminderPayload(
        a,
        jest.mocked(loanReminder.sync).mock.calls.at(-1)![1],
      ),
    ).loans,
  ).toEqual([]);
});
it('ignores other accounts, servers and late work after sign-out', async () => {
  await loanDebtsCache.save(a.userId, [loan]);
  await loanReminderSession.set(a);
  jest.mocked(loanReminder.sync).mockClear();
  await loanReminderSession.changed({ ...b, records: [loan], replace: true });
  await loanReminderSession.changed({
    ...a,
    server: 'https://other.invalid',
    records: [],
    replace: true,
  });
  expect(loanReminder.sync).not.toHaveBeenCalled();
  let resolve!: (
    value: Awaited<ReturnType<typeof offlineLoanDebtQueue.list>>,
  ) => void;
  jest.spyOn(offlineLoanDebtQueue, 'list').mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  const pending = loanReminderSession.sync(a);
  await Promise.resolve();
  await Promise.resolve();
  await loanReminderSession.set(null);
  resolve([]);
  await pending;
  expect(loanReminder.activate).toHaveBeenLastCalledWith(null);
  expect(loanReminder.sync).not.toHaveBeenCalled();
});
it('invalidates stale native data when reading the offline queue fails', async () => {
  await loanReminderSession.set(a);
  jest
    .spyOn(offlineLoanDebtQueue, 'list')
    .mockRejectedValueOnce(Error('Unreadable queue'));
  await expect(loanReminderSession.sync(a)).rejects.toThrow('Unreadable queue');
  expect(loanReminder.invalidate).toHaveBeenCalledWith(a);
});
