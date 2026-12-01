import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { FinanceProvider } from './src/context/FinanceContext';
import AppUpdateManager from './src/components/AppUpdateManager';
import BillReminderSession from './src/components/BillReminderSession';
import LoanReminderSession from './src/components/LoanReminderSession';
import OfflineSessionSync from './src/components/OfflineSessionSync';
import HomeWidgetSession from './src/components/HomeWidgetSession';
import PlanningSyncSession from './src/components/PlanningSyncSession';
import AppNoticeHost from './src/components/AppNotice';

const AccountWorkspace = () => {
  const { user } = useAuth();
  return (
    <FinanceProvider ownerKey={user?.id ?? 'anonymous'}>
      <BillReminderSession />
      <LoanReminderSession />
      <OfflineSessionSync />
      <HomeWidgetSession />
      <PlanningSyncSession />
      <AppNavigator />
      <AppNoticeHost />
    </FinanceProvider>
  );
};

const App = () => {
  return (
    <SafeAreaProvider style={styles.provider}>
      <AuthProvider>
        <AppUpdateManager>
          <AccountWorkspace />
        </AppUpdateManager>
      </AuthProvider>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  provider: {
    flex: 1,
  },
});

export default App;
