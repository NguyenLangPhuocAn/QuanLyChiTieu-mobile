import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { getApiStorageBaseUrl } from '../services/api';
import { loanReminder } from '../native/loanReminder';
import { loanReminderSession } from '../services/loanReminderSession';
import { loanDebtsService } from '../services/loanDebts';
import { offlineLoanDebtQueue } from '../services/offlineLoanDebtQueue';

export default function LoanReminderSession() {
  const { user, token, isRestoringSession, sessionRestoreError } = useAuth();
  const userId = user?.id;
  const server = getApiStorageBaseUrl();
  useEffect(() => {
    if (
      !loanReminder.isSupported ||
      isRestoringSession ||
      (!userId && sessionRestoreError)
    )
      return;
    const scope = userId && token ? { userId, server, token } : null;
    let active = true;
    const refresh = () => {
      if (scope) loanDebtsService.getAll(scope.token).catch(() => undefined);
    };
    const loaded = loanDebtsService.subscribe(change => {
      if (active) loanReminderSession.changed(change).catch(() => undefined);
    });
    const offline = offlineLoanDebtQueue.subscribe(() => {
      if (scope) loanReminderSession.sync(scope).catch(() => undefined);
    });
    loanReminderSession
      .set(scope)
      .catch(() => undefined)
      .then(() => {
        if (active) refresh();
      });
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      loaded();
      offline();
      foreground.remove();
    };
  }, [userId, token, server, isRestoringSession, sessionRestoreError]);
  return null;
}
