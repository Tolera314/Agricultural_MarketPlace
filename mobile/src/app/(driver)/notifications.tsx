import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../constants/theme';
import { MobileNotificationsScreen } from '../../components/MobileNotificationsScreen';

export default function DriverNotificationsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <MobileNotificationsScreen
        roleOverride="DELIVERY_WORKER"
        title="Driver Notifications"
        emptySubtitle="Delivery assignments, intercity freight offers, COD updates, and alerts will appear here."
        bottomPadding={insets.bottom + 80}
      />
    </View>
  );
}
