import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../constants/theme';
import { MobileNotificationsScreen } from '../../components/MobileNotificationsScreen';

export default function NotificationsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <MobileNotificationsScreen
        title="Notifications"
        emptySubtitle="Order updates, offers, and messages will appear here."
        bottomPadding={Math.max(insets.bottom + 28, 40)}
      />
    </View>
  );
}
