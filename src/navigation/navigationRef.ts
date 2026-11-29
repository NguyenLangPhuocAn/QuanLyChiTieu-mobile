import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './AppNavigator';

// Cho phép thông báo đồng bộ mở màn Quản lý dữ liệu từ ngoài cây điều hướng.
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export const openDataManagement = () => {
  if (navigationRef.isReady()) navigationRef.navigate('DataManagement');
};
