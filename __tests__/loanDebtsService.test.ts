jest.mock('../src/services/api', () => ({
  apiRequest: jest.fn(),
  getApiStorageBaseUrl: () => 'https://qa.invalid',
}));

import { apiRequest } from '../src/services/api';
import { loanDebtsService } from '../src/services/loanDebts';

describe('loanDebtsService', () => {
  beforeEach(() => jest.clearAllMocks());
  it('creates a ledger record through the dedicated endpoint', async () => {
    (apiRequest as jest.Mock).mockResolvedValue({ id: 1 });
    const payload = {
      person_name: 'An',
      type: 'BORROWED' as const,
      principal_amount: '100000',
      wallet_id: 2,
    };
    await loanDebtsService.create('token', payload);
    expect(apiRequest).toHaveBeenCalledWith('/loan-debts', {
      method: 'POST',
      token: 'token',
      body: payload,
    });
  });
  it('publishes full loads, filtered loads, payments and deletions without changing API results', async () => {
    const listener = jest.fn();
    const unsubscribe = loanDebtsService.subscribe(listener);
    const row = { id: 9, user_id: 7, status: 'OPEN' };
    jest.mocked(apiRequest).mockResolvedValueOnce([row]);
    await expect(loanDebtsService.getAll('account')).resolves.toEqual([row]);
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({
        server: 'https://qa.invalid',
        token: 'account',
        records: [row],
        replace: true,
      }),
    );
    jest.mocked(apiRequest).mockResolvedValueOnce([row]);
    await loanDebtsService.getAll('account', { status: 'OPEN' });
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ replace: false }),
    );
    jest.mocked(apiRequest).mockResolvedValueOnce({ ...row, status: 'PAID' });
    await loanDebtsService.addPayment('account', 9, {
      amount: '1000',
      wallet_id: 2,
    });
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ records: [{ ...row, status: 'PAID' }] }),
    );
    jest.mocked(apiRequest).mockResolvedValueOnce({ id: 9, deleted: true });
    await loanDebtsService.remove('account', 9);
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ removedId: 9 }),
    );
    unsubscribe();
  });
  it('never replaces a completed payment with an older in-flight list response', async () => {
    const listener = jest.fn();
    const unsubscribe = loanDebtsService.subscribe(listener);
    let resolve!: (rows: unknown) => void;
    jest.mocked(apiRequest).mockImplementationOnce(
      () =>
        new Promise(done => {
          resolve = done;
        }),
    );
    const pending = loanDebtsService.getAll('account');
    const paid = { id: 9, user_id: 7, status: 'PAID' };
    jest.mocked(apiRequest).mockResolvedValueOnce(paid);
    await loanDebtsService.addPayment('account', 9, {
      amount: '1000',
      wallet_id: 2,
    });
    const stale = [{ ...paid, status: 'OPEN' }];
    resolve(stale);
    await expect(pending).resolves.toEqual(stale);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ records: [paid] }),
    );
    unsubscribe();
  });
  it('does not emit failed requests or reverse a successful operation if an observer fails', async () => {
    const listener = jest.fn(() => {
      throw Error('Observer failed');
    });
    const unsubscribe = loanDebtsService.subscribe(listener);
    jest.mocked(apiRequest).mockRejectedValueOnce(Error('No network'));
    await expect(loanDebtsService.getAll('account')).rejects.toThrow(
      'No network',
    );
    expect(listener).not.toHaveBeenCalled();
    jest.mocked(apiRequest).mockResolvedValueOnce([]);
    await expect(loanDebtsService.getAll('account')).resolves.toEqual([]);
    unsubscribe();
  });
});
