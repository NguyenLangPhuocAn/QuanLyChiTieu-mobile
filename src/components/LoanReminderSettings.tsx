import React, { useCallback, useState } from 'react';
import {
  Linking,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { HandCoins } from 'lucide-react-native';
import { Colors } from '../constants/Colors';
import { loanReminder, type LoanReminderState } from '../native/loanReminder';
import { requestFinancialReminderPermission } from '../native/financialReminder';
import { loanReminderSession } from '../services/loanReminderSession';
import type { BillScope } from '../services/recurringBills';

export default function LoanReminderSettings({ scope }: { scope: BillScope }) {
  const [state, setState] = useState<LoanReminderState | null>(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setState(null);
      if (loanReminder.isSupported)
        loanReminderSession
          .sync(scope)
          .then(() => loanReminder.state(scope))
          .then(value => {
            if (active) {
              setState(value);
              setError(null);
            }
          })
          .catch(() => {
            if (active)
              setError('Chưa tải được lời nhắc. Hãy mở lại màn hình.');
          });
      return () => {
        active = false;
      };
    }, [scope]),
  );
  const save = async (enabled: boolean, hour: number, minute: number) => {
    if (busy || !state) return;
    setBusy(true);
    try {
      if (enabled && !(await requestFinancialReminderPermission())) {
        setError(
          'Chưa có quyền thông báo. Bạn vẫn xem khoản vay/nợ trong ứng dụng.',
        );
        return;
      }
      await loanReminderSession.sync(scope);
      setState(await loanReminder.save(scope, enabled, hour, minute));
      setError(null);
    } catch {
      setError('Chưa lưu được lời nhắc. Kiểm tra quyền thông báo và thử lại.');
    } finally {
      setBusy(false);
    }
  };
  if (!loanReminder.isSupported) return null;
  const time = new Date();
  time.setHours(state?.hour ?? 20, state?.minute ?? 0, 0, 0);
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.icon}>
          <HandCoins size={20} color="#D87219" />
        </View>
        <View style={styles.grow}>
          <Text style={styles.title}>Nhắc khoản vay/nợ đến hạn</Text>
          <Text style={styles.detail}>
            Trước hạn 3 ngày, 1 ngày và đúng ngày. Chỉ nhắc khoản chưa trả xong.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Nhắc khoản vay/nợ đến hạn"
          value={state?.enabled ?? false}
          disabled={busy || !state}
          trackColor={{ false: '#E9D6C4', true: '#FFD9AC' }}
          thumbColor={state?.enabled ? Colors.primary : '#FFFFFF'}
          ios_backgroundColor="#E9D6C4"
          onValueChange={enabled =>
            save(enabled, state?.hour ?? 20, state?.minute ?? 0)
          }
        />
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Giờ nhắc khoản vay/nợ"
        disabled={busy || !state}
        onPress={() => setPicker(true)}
        style={styles.time}
      >
        <Text style={styles.title}>Giờ nhắc</Text>
        <Text style={styles.title}>
          {String(state?.hour ?? 20).padStart(2, '0')}:
          {String(state?.minute ?? 0).padStart(2, '0')}
        </Text>
      </TouchableOpacity>
      {picker && (
        <DateTimePicker
          value={time}
          mode="time"
          is24Hour
          onChange={(event, value) => {
            setPicker(false);
            if (event.type === 'set' && value)
              save(
                state?.enabled ?? false,
                value.getHours(),
                value.getMinutes(),
              );
          }}
        />
      )}
      {state?.enabled && !state.permissionGranted ? (
        <Text style={styles.error}>
          Thông báo đang bị chặn trong Cài đặt Android.
        </Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {error || (state?.enabled && !state.permissionGranted) ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => Linking.openSettings()}
        >
          <Text style={styles.link}>Mở cài đặt thông báo</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: '#F0D6C1',
    backgroundColor: '#FFFDFC',
    padding: 14,
    borderRadius: 8,
    gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#FFF0E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1 },
  title: { color: '#4A2B1A', fontSize: 16, fontWeight: '900' },
  detail: { color: '#8B6548', fontSize: 12, lineHeight: 18, marginTop: 5 },
  time: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  error: { color: '#BA3527', lineHeight: 20 },
  link: {
    color: '#AB570F',
    minHeight: 44,
    textAlignVertical: 'center',
    fontWeight: '700',
  },
});
