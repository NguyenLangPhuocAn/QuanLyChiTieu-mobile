import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import LoanReminderSettings from '../src/components/LoanReminderSettings';
import { loanReminder } from '../src/native/loanReminder';
import { requestFinancialReminderPermission } from '../src/native/financialReminder';
jest.mock('../src/native/loanReminder', () => ({
  loanReminder: { isSupported: true, state: jest.fn(), save: jest.fn() },
}));
jest.mock('../src/native/financialReminder', () => ({
  requestFinancialReminderPermission: jest.fn(),
}));
jest.mock('../src/services/loanReminderSession', () => ({
  loanReminderSession: { sync: jest.fn(async () => {}) },
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    require('react').useEffect(effect, [effect]),
}));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
const scope = { userId: 7, server: 'https://qa.invalid' };
const state = {
  enabled: false,
  hour: 20,
  minute: 0,
  permissionGranted: true,
  synced: true,
  nextAt: null,
};
let renderer: TestRenderer.ReactTestRenderer;
const control = (label: string) =>
  renderer.root
    .findAllByProps({ accessibilityLabel: label })
    .find(node => node.props.onValueChange || node.props.onPress)!;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loanReminder.state).mockResolvedValue(state);
  jest.mocked(requestFinancialReminderPermission).mockResolvedValue(true);
  jest
    .mocked(loanReminder.save)
    .mockImplementation(async (_, enabled, hour, minute) => ({
      ...state,
      enabled,
      hour,
      minute,
    }));
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});
const mount = () =>
  act(async () => {
    renderer = TestRenderer.create(<LoanReminderSettings scope={scope} />);
  });
it('defaults off at 20:00 and requires explicit opt-in', async () => {
  await mount();
  expect(control('Nhắc khoản vay/nợ đến hạn').props.value).toBe(false);
  expect(loanReminder.save).not.toHaveBeenCalled();
  await act(async () =>
    control('Nhắc khoản vay/nợ đến hạn').props.onValueChange(true),
  );
  expect(loanReminder.save).toHaveBeenCalledWith(scope, true, 20, 0);
});
it('does not enable after permission denial; disabling does not request permission', async () => {
  jest.mocked(requestFinancialReminderPermission).mockResolvedValue(false);
  await mount();
  await act(async () =>
    control('Nhắc khoản vay/nợ đến hạn').props.onValueChange(true),
  );
  expect(loanReminder.save).not.toHaveBeenCalled();
  await act(async () =>
    control('Nhắc khoản vay/nợ đến hạn').props.onValueChange(false),
  );
  expect(loanReminder.save).toHaveBeenCalledWith(scope, false, 20, 0);
  expect(requestFinancialReminderPermission).toHaveBeenCalledTimes(1);
});
it('saves both hour and minute from the time picker and ignores dismissal', async () => {
  await mount();
  await act(async () => control('Giờ nhắc khoản vay/nợ').props.onPress());
  const picker = renderer.root.find(
    node => node.type === ('DateTimePicker' as unknown),
  );
  await act(async () => picker.props.onChange({ type: 'dismissed' }));
  expect(loanReminder.save).not.toHaveBeenCalled();
  await act(async () => control('Giờ nhắc khoản vay/nợ').props.onPress());
  const date = new Date(2026, 11, 1, 18, 37);
  await act(async () =>
    renderer.root
      .find(node => node.type === ('DateTimePicker' as unknown))
      .props.onChange({ type: 'set' }, date),
  );
  expect(loanReminder.save).toHaveBeenCalledWith(scope, false, 18, 37);
});
