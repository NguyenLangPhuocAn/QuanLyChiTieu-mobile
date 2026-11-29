import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CheckCircle2,
  CircleAlert,
  CloudOff,
  Trash2,
} from 'lucide-react-native';

export type NoticeAction = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};
export type NoticeTone = 'info' | 'warning' | 'error' | 'danger';
type Dialog = {
  id: number;
  title: string;
  message?: string;
  actions: NoticeAction[];
  tone: NoticeTone;
};
type Toast = { id: number; message: string };
type Listener = {
  dialog: (dialog: Dialog) => void;
  toast: (toast: Toast) => void;
};

let host: Listener | null = null;
let nextId = 1;

// Thông báo theo giao diện của app. Khi chưa có AppNoticeHost (ví dụ màn
// widget chạy riêng) thì quay về hộp thoại hệ thống để không mất thông báo.
export const appNotice = {
  dialog(
    title: string,
    message?: string,
    actions?: NoticeAction[],
    tone: NoticeTone = 'info',
  ) {
    const list = actions?.length ? actions : [{ text: 'Đóng' }];
    if (!host) {
      Alert.alert(title, message, list);
      return;
    }
    host.dialog({ id: nextId++, title, message, actions: list, tone });
  },
  toast(message: string) {
    if (!host) return;
    host.toast({ id: nextId++, message });
  },
};

const toneIcon = (tone: NoticeTone) => {
  switch (tone) {
    case 'warning':
      return { Icon: CircleAlert, color: '#D97706', bg: '#FEF3C7' };
    case 'error':
      return { Icon: CloudOff, color: '#B34338', bg: '#FDE7E4' };
    case 'danger':
      return { Icon: Trash2, color: '#B34338', bg: '#FDE7E4' };
    default:
      return { Icon: CheckCircle2, color: '#F78305', bg: '#FFE8D1' };
  }
};

export default function AppNoticeHost() {
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<Dialog[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    host = {
      dialog: dialog => setQueue(items => [...items, dialog]),
      toast: next => setToast(next),
    };
    return () => {
      host = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start(() => setToast(current => (current?.id === toast.id ? null : current)));
    }, 2600);
  }, [toast, fade]);

  // Chờ hộp chọn đồng bộ (hoặc hộp khác) đóng hẳn rồi mới mở hộp mới; mở
  // chồng lên một Modal đang đóng dễ làm hộp mới không hiện.
  const [shownId, setShownId] = useState<number | null>(null);
  useEffect(() => {
    const next = queue[0];
    if (!next) {
      setShownId(null);
      return;
    }
    if (shownId === next.id) return;
    const wait = setTimeout(() => setShownId(next.id), 350);
    return () => clearTimeout(wait);
  }, [queue, shownId]);
  const dialog = queue[0]?.id === shownId ? queue[0] : undefined;
  const close = (action?: NoticeAction) => {
    setQueue(items => items.slice(1));
    setShownId(null);
    action?.onPress?.();
  };
  const cancel = dialog?.actions.find(item => item.style === 'cancel');
  const { Icon, color, bg } = toneIcon(dialog?.tone ?? 'info');

  return (
    <>
      <Modal
        visible={Boolean(dialog)}
        transparent
        animationType="fade"
        onRequestClose={() => close(cancel)}
      >
        <View style={styles.scrim}>
          {dialog ? (
            <View style={styles.card}>
              <View style={[styles.icon, { backgroundColor: bg }]}>
                <Icon size={26} color={color} />
              </View>
              <Text style={styles.title}>{dialog.title}</Text>
              {dialog.message ? (
                <Text style={styles.message}>{dialog.message}</Text>
              ) : null}
              <View
                style={[
                  styles.actions,
                  dialog.actions.length > 2 && styles.actionsColumn,
                ]}
              >
                {dialog.actions.map((action, index) => {
                  const primary =
                    action.style !== 'cancel' &&
                    index === dialog.actions.length - 1;
                  return (
                    <TouchableOpacity
                      key={`${dialog.id}:${action.text}`}
                      accessibilityRole="button"
                      style={[
                        styles.button,
                        dialog.actions.length <= 2 && styles.buttonFlex,
                        action.style === 'cancel' && styles.cancel,
                        primary && styles.primary,
                        primary &&
                          action.style === 'destructive' &&
                          styles.destructive,
                      ]}
                      onPress={() => close(action)}
                    >
                      <Text
                        style={[
                          styles.buttonText,
                          primary && styles.primaryText,
                        ]}
                      >
                        {action.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
      {toast ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.toast,
            {
              bottom: insets.bottom + 96,
              opacity: fade,
              transform: [
                {
                  translateY: fade.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <CheckCircle2 size={18} color="#FFFFFF" />
          <Text style={styles.toastText}>{toast.message}</Text>
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: '#2A1A12A6',
    justifyContent: 'center',
    padding: 28,
  },
  card: {
    borderRadius: 24,
    backgroundColor: '#FFF9F4',
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  title: {
    color: '#4A2B1A',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: '#7A5438',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8, alignSelf: 'stretch' },
  actionsColumn: { flexDirection: 'column-reverse' },
  button: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E6C2A1',
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  buttonFlex: { flex: 1 },
  cancel: { borderColor: '#E6C2A1', backgroundColor: '#FFFFFF' },
  primary: { borderColor: '#F78305', backgroundColor: '#F78305' },
  destructive: { borderColor: '#C2410C', backgroundColor: '#C2410C' },
  buttonText: { color: '#7A421E', fontWeight: '800', fontSize: 15 },
  primaryText: { color: '#FFFFFF' },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 18,
    backgroundColor: '#4A2B1AEE',
    paddingVertical: 12,
    paddingHorizontal: 16,
    elevation: 6,
  },
  toastText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
