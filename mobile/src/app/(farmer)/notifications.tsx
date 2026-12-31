import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../constants/theme';
import { MobileNotificationsScreen } from '../../components/MobileNotificationsScreen';

export default function FarmerNotificationsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <MobileNotificationsScreen
        roleOverride="FARMER"
        title="Farm Notifications"
        emptySubtitle="Order updates, buyer messages, withdrawals, and farm post activity will appear here."
        bottomPadding={insets.bottom + 80}
      />
    </View>
  );
}
