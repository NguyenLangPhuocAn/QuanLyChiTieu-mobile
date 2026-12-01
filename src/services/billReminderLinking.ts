import { Linking } from 'react-native';
import type { LinkingOptions } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/AppNavigator';
import type { BillScope } from './recurringBills';
import { billReminder } from '../native/billReminder';
import { loanReminder } from '../native/loanReminder';
import { widgetLink } from './widgetLinking';
import { widgetScope } from './widgetSnapshot';
import { homeWidget } from '../native/homeWidget';

export const createBillReminderLinking = (
  scope: BillScope,
): LinkingOptions<RootStackParamList> => ({
  prefixes: ['quanlychitieu://'],
  config: {
    initialRouteName: 'Main',
    screens: { Main: 'home', RecurringBills: 'bills', LoanDebts: 'loans' },
  },
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    const quick = url ? widgetLink(scope, url) : null;
    if (quick)
      return (await homeWidget
        .validateLink(widgetScope(scope), url!)
        .catch(() => false))
        ? quick
        : null;
    if (
      url &&
      (url === 'quanlychitieu://loans' ||
        url.startsWith('quanlychitieu://loans?'))
    )
      return loanReminder.isSupported
        ? loanReminder.validatedLink(scope, url).catch(() => null)
        : null;
    return url && billReminder.isSupported
      ? billReminder.validatedLink(scope, url).catch(() => null)
      : null;
  },
  subscribe(listener) {
    let active = true;
    const subscription = Linking.addEventListener('url', ({ url }) => {
      const quick = widgetLink(scope, url);
      if (quick) {
        homeWidget
          .validateLink(widgetScope(scope), url)
          .then(valid => {
            if (active && valid) listener(quick);
          })
          .catch(() => undefined);
        return;
      }
      if (
        url === 'quanlychitieu://loans' ||
        url.startsWith('quanlychitieu://loans?')
      ) {
        if (loanReminder.isSupported)
          loanReminder
            .validatedLink(scope, url)
            .then(target => {
              if (active && target) listener(target);
            })
            .catch(() => undefined);
        return;
      }
      if (!billReminder.isSupported) return;
      billReminder
        .validatedLink(scope, url)
        .then(target => {
          if (active && target) listener(target);
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  },
});
