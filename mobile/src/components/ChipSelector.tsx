import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';

export interface ChipOption<T extends string = string> {
  value: T;
  label: string;
}

export function ChipSelector<T extends string = string>({
  options,
  value,
  onChange,
  horizontal = false,
  disabled = false,
}: {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
  horizontal?: boolean;
  disabled?: boolean;
}) {
  const theme = useThemeColors();

  const items = options.map((opt) => {
    const active = opt.value === value;
    return (
      <TouchableOpacity
        key={opt.value}
        disabled={disabled}
        activeOpacity={0.8}
        onPress={() => onChange(opt.value)}
        accessibilityRole="button"
        accessibilityState={{ selected: active, disabled }}
        style={[
          styles.chip,
          {
            backgroundColor: active ? theme.primary : theme.surface,
            borderColor: active ? theme.primary : theme.border,
          },
          disabled && { opacity: 0.55 },
        ]}
      >
        <Text
          style={[
            styles.text,
            { color: active ? theme.primaryOnDarkText : theme.textSecondary },
          ]}
        >
          {opt.label}
        </Text>
      </TouchableOpacity>
    );
  });

  if (horizontal) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalRow}
      >
        {items}
      </ScrollView>
    );
  }

  return <View style={styles.wrapRow}>{items}</View>;
}

const styles = StyleSheet.create({
  horizontalRow: {
    gap: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  text: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
});
