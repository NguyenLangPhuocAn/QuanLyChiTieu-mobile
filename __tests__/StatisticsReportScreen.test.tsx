import React from 'react';
import { Alert, Modal, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import StatisticsScreen from '../src/screens/home/StatisticsScreen';
import { statisticsService } from '../src/services/statistics';
import { dashboardCache } from '../src/services/dashboardCache';
let mockOffline = false;
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    token: 'test',
    user: { id: 1, email: 'owner@example.com', role: 'PREMIUM' },
    isOfflineSession: mockOffline,
  }),
}));
jest.mock('../src/services/dashboardCache', () => ({
  dashboardCache: { read: jest.fn() },
}));
jest.mock('../src/context/FinanceContext', () => {
  const transactions: unknown[] = [];
  return { useFinance: () => ({ transactions, preferredCurrency: 'VND' }) };
});
jest.mock('../src/services/statistics', () => ({
  statisticsService: {
    get: jest.fn().mockRejectedValue(new Error('offline')),
    previewReport: jest.fn().mockResolvedValue({
      period: 'month',
      periodLabel: 'tháng',
      range: { dateFrom: '01/10/2026', dateTo: '07/10/2026' },
      displayCurrency: 'VND',
      walletScope: 'Tất cả ví (1)',
      summary: {
        income: 1000000,
        expense: 200000,
        net: 800000,
        transactionCount: 2,
        receiptCount: 1,
        receiptItemCount: 2,
      },
      topExpenseCategories: [
        { category: 'Ăn uống', amount: 200000, count: 2, percent: 100 },
      ],
      sections: ['Tổng quan', 'Giao dịch', 'Hóa đơn'],
      methodology: 'Chỉ tính thu chi thông thường.',
    }),
    sendExcelReport: jest.fn(),
    exportReport: jest.fn(),
  },
}));
const service = jest.mocked(statisticsService);
let renderer: TestRenderer.ReactTestRenderer;
const field = (label: string) =>
  renderer.root.findByProps({ accessibilityLabel: label });
beforeEach(async () => {
  jest.clearAllMocks();
  mockOffline = false;
  jest.mocked(dashboardCache.read).mockResolvedValue(null);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await act(async () => {
    renderer = TestRenderer.create(
      <StatisticsScreen
        navigation={{ goBack: jest.fn() } as never}
        route={{ params: {} } as never}
      />,
    );
  });
  await act(async () => {
    await field('Tải báo cáo').props.onPress();
  });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.restoreAllMocks();
});
it('uses cached statistics offline without technical captions and suppresses false zero when cache is absent', async () => {
  await act(async () => renderer.unmount());
  service.get.mockClear();
  mockOffline = true;
  jest.mocked(dashboardCache.read).mockResolvedValueOnce({
    updatedAt: '2026-11-16T10:00:00.000Z',
    transactions: [{ id: 1 }],
  } as never);
  await act(async () => {
    renderer = TestRenderer.create(
      <StatisticsScreen navigation={{ goBack: jest.fn() } as never} route={{ params: {} } as never} />,
    );
  });
  expect(JSON.stringify(renderer.toJSON())).not.toContain('giao dịch đã tải trên máy');
  expect(service.get).not.toHaveBeenCalled();
  await act(async () => renderer.unmount());
  jest.mocked(dashboardCache.read).mockResolvedValueOnce(null);
  await act(async () => {
    renderer = TestRenderer.create(
      <StatisticsScreen navigation={{ goBack: jest.fn() } as never} route={{ params: {} } as never} />,
    );
  });
  const view = JSON.stringify(renderer.toJSON());
  expect(view).toContain('Chưa có giao dịch đã tải trên máy');
  expect(view).not.toContain('Số dư còn lại tháng này');
  expect(service.get).not.toHaveBeenCalled();
});
it('rejects an invalid email without submitting', async () => {
  await act(async () => {
    field('Chọn gửi qua email').props.onPress();
  });
  await act(async () => {
    field('Email nhận báo cáo').props.onChangeText('bad');
  });
  await act(async () => {
    await field('Gửi báo cáo Excel').props.onPress();
  });
  expect(service.sendExcelReport).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledWith(
    'Email chưa hợp lệ',
    expect.any(String),
  );
});
it('shows the report totals and top expense category before exporting', () => {
  const textNodes = renderer.root.findAllByType(Text);
  const visibleText = textNodes
    .map(node => JSON.stringify(node.props.children))
    .join(' ');
  const dataSummary = textNodes.find(node =>
    Array.isArray(node.props.children)
      ? node.props.children.join('') === '2 giao dịch · 1 hóa đơn'
      : false,
  );

  expect(dataSummary).toBeDefined();
  expect(visibleText).toContain('Ăn uống');
  expect(visibleText).not.toContain('Nội dung file Excel');
  expect(visibleText).not.toContain('Tổng quan · Giao dịch · Hóa đơn');
  expect(field('Chọn tải báo cáo').props.accessibilityState.selected).toBe(
    true,
  );
  expect(() => field('Email nhận báo cáo')).toThrow();
  expect(field('Tải PDF')).toBeDefined();
  expect(field('Tải Excel')).toBeDefined();
});
it('shows only email controls after choosing email delivery', async () => {
  await act(async () => {
    field('Chọn gửi qua email').props.onPress();
  });
  expect(field('Chọn gửi qua email').props.accessibilityState.selected).toBe(
    true,
  );
  expect(field('Email nhận báo cáo')).toBeDefined();
  expect(field('Gửi báo cáo Excel')).toBeDefined();
  expect(() => field('Tải PDF')).toThrow();
  expect(() => field('Tải Excel')).toThrow();
});
it('sends once and keeps the modal open while the report is pending', async () => {
  await act(async () => {
    field('Chọn gửi qua email').props.onPress();
  });
  let resolve!: (
    value: Awaited<ReturnType<typeof statisticsService.sendExcelReport>>,
  ) => void;
  service.sendExcelReport.mockImplementation(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  let pending!: Promise<unknown>;
  await act(async () => {
    const send = field('Gửi báo cáo Excel').props.onPress;
    pending = send();
    await send();
  });
  expect(service.sendExcelReport).toHaveBeenCalledTimes(1);
  const modal = renderer.root.findByType(Modal);
  await act(async () => {
    modal.props.onRequestClose();
  });
  expect(renderer.root.findByType(Modal).props.visible).toBe(true);
  await act(async () => {
    resolve({
      message: 'Đã tiếp nhận',
      filename: 'report.xlsx',
      mail: { accepted: true, delivered: false, devOnly: false },
    });
    await pending;
  });
  expect(renderer.root.findByType(Modal).props.visible).toBe(false);
});
it('does not claim email was sent when an older backend returns dev-only', async () => {
  await act(async () => {
    field('Chọn gửi qua email').props.onPress();
  });
  service.sendExcelReport.mockResolvedValue({
    message: 'dev',
    filename: 'report.xlsx',
    mail: { delivered: false, devOnly: true },
  });
  await act(async () => {
    await field('Gửi báo cáo Excel').props.onPress();
  });
  expect(Alert.alert).toHaveBeenCalledWith(
    'Chưa gửi báo cáo',
    expect.any(String),
  );
  expect(renderer.root.findByType(Modal).props.visible).toBe(true);
});
