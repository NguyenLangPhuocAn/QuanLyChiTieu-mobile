import { ApiError } from '../api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { offlineLoanCreateQueue } from '../offlineLoanCreateQueue';
import { loanDebtsService } from '../loanDebts';
import { walletsService } from '../wallets';
import { offlineWalletQueue } from '../offlineWalletQueue';
import type { Wallet } from '../../types/wallet';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock('../loanDebts', () => ({
  loanDebtsService: { createQuickEntry: jest.fn() },
}));
jest.mock('../wallets', () => ({ walletsService: { getAll: jest.fn() } }));
jest.mock('../offlineWalletQueue', () => ({
  offlineWalletQueue: { list: jest.fn() },
}));
const storage = new Map<string, string>();
const wallet = {
  id: 2,
  name: 'Ví gia đình',
  currency: 'VND',
  wallet_type: 'BANK',
  balance: 500000,
} as Wallet;
const payload = {
  person_name: 'Anh Minh',
  type: 'BORROWED' as const,
  principal_amount: '200000',
  wallet_id: 2,
  transaction_date: '2026-11-24',
  client_request_id: 'loan_20261124_abcdef123456',
};
let serverBalance = 500000;
beforeEach(() => {
  serverBalance = 500000;
  storage.clear();
  jest.clearAllMocks();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async key => storage.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    storage.set(key, value);
  });
  jest.mocked(offlineWalletQueue.list).mockResolvedValue([]);
  jest
    .mocked(walletsService.getAll)
    .mockImplementation(async () => [{ ...wallet, balance: serverBalance }]);
  jest
    .mocked(loanDebtsService.createQuickEntry)
    .mockImplementation(async (_token, body) => {
      serverBalance +=
        (body.type === 'LENT' ? -1 : 1) * Number(body.principal_amount);
      return { id: 5 } as never;
    });
});

it('keeps one durable request and rejects different content under the same key', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  expect(await offlineLoanCreateQueue.list(7)).toHaveLength(1);
  await expect(
    offlineLoanCreateQueue.enqueue(
      7,
      { ...payload, principal_amount: '300000' },
      wallet,
    ),
  ).rejects.toThrow('nội dung khác');
});

it('does not send before reviewed sync and repeats the persisted request after a lost reply', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  expect(loanDebtsService.createQuickEntry).not.toHaveBeenCalled();
  jest
    .mocked(loanDebtsService.createQuickEntry)
    .mockRejectedValueOnce(Error('Mất phản hồi'));
  const expected = await offlineLoanCreateQueue.preview(7);
  expect(
    (
      await offlineLoanCreateQueue.sync(
        'session',
        7,
        expected,
        { 2: wallet },
        () => true,
      )
    ).pending,
  ).toBe(1);
  expect(
    (
      await offlineLoanCreateQueue.sync(
        'session',
        7,
        expected,
        { 2: wallet },
        () => true,
      )
    ).synced,
  ).toBe(1);
  expect(
    jest
      .mocked(loanDebtsService.createQuickEntry)
      .mock.calls.map(call => call[1].client_request_id),
  ).toEqual([payload.client_request_id, payload.client_request_id]);
  expect(await offlineLoanCreateQueue.list(7)).toHaveLength(0);
});

it('keeps the request for review when its wallet changed on the server', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  jest
    .mocked(walletsService.getAll)
    .mockResolvedValue([{ ...wallet, currency: 'USD' }]);
  const result = await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    () => true,
  );
  expect(result.needsReview).toBe(1);
  expect(loanDebtsService.createQuickEntry).not.toHaveBeenCalled();
});

it('does not send money after the reviewed wallet balance changes', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  jest
    .mocked(walletsService.getAll)
    .mockResolvedValue([{ ...wallet, balance: 480000 }]);
  const result = await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    () => true,
  );
  expect(result.needsReview).toBe(1);
  expect(loanDebtsService.createQuickEntry).not.toHaveBeenCalled();
});

it('keeps the local draft when the server wallet disappeared', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  jest.mocked(walletsService.getAll).mockResolvedValue([]);
  const result = await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: null },
    () => true,
  );
  expect(result.needsReview).toBe(1);
  expect(await offlineLoanCreateQueue.list(7)).toHaveLength(1);
  expect(loanDebtsService.createQuickEntry).not.toHaveBeenCalled();
});

it('stops before sending when the account changes during wallet refresh', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  const current = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
  const result = await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    current,
  );
  expect(result.pending).toBe(1);
  expect(loanDebtsService.createQuickEntry).not.toHaveBeenCalled();
});

it('checks the reviewed revision before discarding', async () => {
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  await expect(offlineLoanCreateQueue.discard(7, [])).rejects.toThrow(
    'thay đổi',
  );
  expect(await offlineLoanCreateQueue.list(7)).toHaveLength(1);
});

it.each(['LENT', 'BORROWED'] as const)(
  'R2-05 syncs two %s items on the same wallet and still detects outside changes',
  async type => {
    let balance = 500000;
    jest
      .mocked(walletsService.getAll)
      .mockImplementation(async () => [{ ...wallet, balance }]);
    jest
      .mocked(loanDebtsService.createQuickEntry)
      .mockImplementation(async (_token, body) => {
        balance +=
          (body.type === 'LENT' ? -1 : 1) * Number(body.principal_amount);
        return { id: 5 } as never;
      });
    for (const [n, name] of [
      [1, 'Nguyễn Minh'],
      [2, 'Trần Lan'],
    ] as const)
      await offlineLoanCreateQueue.enqueue(
        7,
        {
          ...payload,
          type,
          person_name: name,
          principal_amount: '10000',
          client_request_id: 'loan_sinh_hoat_0000000' + n,
        },
        wallet,
      );
    expect(
      await offlineLoanCreateQueue.sync(
        'session',
        7,
        await offlineLoanCreateQueue.preview(7),
        { 2: wallet },
        () => true,
      ),
    ).toEqual({ synced: 2, pending: 0, needsReview: 0 });
    expect(loanDebtsService.createQuickEntry).toHaveBeenCalledTimes(2);
    expect(balance).toBe(type === 'LENT' ? 480000 : 520000);
  },
);

it('R2-05 stops when another change alters the wallet between two own writes', async () => {
  let calls = 0;
  jest.mocked(walletsService.getAll).mockImplementation(async () => {
    calls++;
    return [{ ...wallet, balance: calls === 1 ? 500000 : 485000 }];
  });
  jest
    .mocked(loanDebtsService.createQuickEntry)
    .mockResolvedValue({ id: 5 } as never);
  for (const n of [1, 2])
    await offlineLoanCreateQueue.enqueue(
      7,
      {
        ...payload,
        type: 'LENT',
        principal_amount: '10000',
        client_request_id: 'loan_ngoai_bien_000000' + n,
      },
      wallet,
    );
  const result = await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    () => true,
  );
  expect(loanDebtsService.createQuickEntry).toHaveBeenCalledTimes(1);
  expect(result.needsReview).toBe(1);
});

it('R2-05 handles an idempotent replay after a lost reply before sending the next item', async () => {
  let balance = 500000,
    lost = true;
  const created = new Set<string>();
  jest
    .mocked(walletsService.getAll)
    .mockImplementation(async () => [{ ...wallet, balance }]);
  jest
    .mocked(loanDebtsService.createQuickEntry)
    .mockImplementation(async (_token, body) => {
      if (!created.has(body.client_request_id!)) {
        created.add(body.client_request_id!);
        balance -= 10000;
      }
      if (lost) {
        lost = false;
        throw Error('Mất phản hồi');
      }
      return { id: 5 } as never;
    });
  for (const n of [1, 2])
    await offlineLoanCreateQueue.enqueue(
      7,
      {
        ...payload,
        type: 'LENT',
        principal_amount: '10000',
        client_request_id: 'loan_mat_phan_hoi_00000' + n,
      },
      wallet,
    );
  await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    () => true,
  );
  expect(balance).toBe(490000);
  expect(
    await offlineLoanCreateQueue.sync(
      'session',
      7,
      await offlineLoanCreateQueue.preview(7),
      { 2: { ...wallet, balance } },
      () => true,
    ),
  ).toEqual({ synced: 2, pending: 0, needsReview: 0 });
  expect(balance).toBe(480000);
  expect(created.size).toBe(2);
});

it('R2-05 leaves the old queue pending when the account changes during a rejected request', async () => {
  let active = true;
  await offlineLoanCreateQueue.enqueue(7, payload, wallet);
  jest
    .mocked(loanDebtsService.createQuickEntry)
    .mockImplementation(async () => {
      active = false;
      throw new ApiError('Phiên đã thay đổi', 409);
    });
  await offlineLoanCreateQueue.sync(
    'session',
    7,
    await offlineLoanCreateQueue.preview(7),
    { 2: wallet },
    () => active,
  );
  expect((await offlineLoanCreateQueue.list(7))[0]).toMatchObject({
    status: 'PENDING',
    attempts: 1,
  });
});
