import { apiRequest, getApiStorageBaseUrl } from './api';
import type {
  CreateLoanDebtPayload,
  CreateLoanDebtPaymentPayload,
  LoanDebt,
  LoanDebtStatus,
  LoanDebtType,
  UpdateLoanDebtPayload,
} from '../types/loanDebt';

export type LoanDebtChange = {
  server: string;
  token: string;
  records: LoanDebt[];
  replace: boolean;
  removedId?: number;
};
const listeners = new Set<(change: LoanDebtChange) => void>();
let mutationRevision = 0;
const request = <T>(
  path: string,
  options: NonNullable<Parameters<typeof apiRequest>[1]>,
) => {
  const server = getApiStorageBaseUrl();
  const revision = mutationRevision;
  return apiRequest<T>(path, options).then(result => {
    // A late read must not rearm a loan after a completed payment or deletion.
    if (options.method === 'GET' && revision !== mutationRevision)
      return result;
    if (options.method !== 'GET') mutationRevision++;
    const row = result as LoanDebt & { deleted?: boolean };
    const change: LoanDebtChange = {
      server,
      token: options.token ?? '',
      records: Array.isArray(result) ? result : row?.user_id ? [row] : [],
      replace: path === '/loan-debts' && options.method === 'GET',
      removedId:
        options.method === 'DELETE' && row?.deleted ? row.id : undefined,
    };
    // Notification/cache observers must never undo a successful API operation.
    listeners.forEach(listener => {
      try {
        listener(change);
      } catch {}
    });
    return result;
  });
};
const buildQuery = (filter?: {
  type?: LoanDebtType;
  status?: LoanDebtStatus;
}) => {
  const params = new URLSearchParams();
  if (filter?.type) params.set('type', filter.type);
  if (filter?.status) params.set('status', filter.status);
  return params.toString() ? `?${params.toString()}` : '';
};

export const loanDebtsService = {
  subscribe(listener: (change: LoanDebtChange) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  createQuickEntry(
    token: string,
    payload: CreateLoanDebtPayload & { client_request_id: string },
  ) {
    return request<LoanDebt>('/loan-debts/quick-entry', {
      method: 'POST',
      token,
      body: payload,
    });
  },
  getAll(
    token: string,
    filter?: { type?: LoanDebtType; status?: LoanDebtStatus },
  ) {
    return request<LoanDebt[]>(`/loan-debts${buildQuery(filter)}`, {
      method: 'GET',
      token,
    });
  },
  getOne(token: string, id: number) {
    return request<LoanDebt>(`/loan-debts/${id}`, {
      method: 'GET',
      token,
    });
  },
  create(token: string, payload: CreateLoanDebtPayload) {
    return request<LoanDebt>('/loan-debts', {
      method: 'POST',
      token,
      body: payload,
    });
  },
  update(token: string, id: number, payload: UpdateLoanDebtPayload) {
    return request<LoanDebt>(`/loan-debts/${id}`, {
      method: 'PUT',
      token,
      body: payload,
    });
  },
  remove(token: string, id: number) {
    return request<{ id: number; deleted: boolean }>(`/loan-debts/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  addPayment(token: string, id: number, payload: CreateLoanDebtPaymentPayload) {
    return request<LoanDebt>(`/loan-debts/${id}/payments`, {
      method: 'POST',
      token,
      body: payload,
    });
  },
  removePayment(token: string, id: number, paymentId: number) {
    return request<LoanDebt>(`/loan-debts/${id}/payments/${paymentId}`, {
      method: 'DELETE',
      token,
    });
  },
};
