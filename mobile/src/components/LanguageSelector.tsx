import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { useLanguage, type LanguageChangeResult } from '../contexts/LanguageContext';

export function LanguageSelector({
  variant = 'pills',
  disabled = false,
  onResult,
}: {
  variant?: 'pills' | 'compact';
  disabled?: boolean;
  onResult?: (result: LanguageChangeResult) => void;
}) {
  const theme = useThemeColors();
  const { language, setLanguage, orderedLanguages, isSavingLanguage } = useLanguage();

  const handlePress = async (code: string) => {
    const result = await setLanguage(code);
    onResult?.(result);
  };

  if (variant === 'compact') {
    return (
      <View style={styles.compactRow}>
        <Ionicons name="globe-outline" size={14} color={theme.primary} />
        <View style={styles.compactPills}>
          {orderedLanguages.map((lang) => {
            const active = language === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                disabled={disabled || isSavingLanguage}
                onPress={() => void handlePress(lang.code)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.compactChip,
                  { borderColor: theme.border, backgroundColor: theme.surface },
                  active && { borderColor: theme.primary, backgroundColor: theme.primaryTint },
                ]}
              >
                <Text
                  style={[
                    styles.compactText,
                    { color: theme.textSecondary },
                    active && { fontWeight: '700', color: theme.primary },
                  ]}
                >
                  {lang.nativeLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.pillsRow}>
      {orderedLanguages.map((lang) => {
        const active = language === lang.code;
        return (
          <TouchableOpacity
            key={lang.code}
            disabled={disabled || isSavingLanguage}
            onPress={() => void handlePress(lang.code)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.pill,
              { borderColor: theme.border, backgroundColor: theme.surfaceAlt },
              active && { borderColor: theme.primary, backgroundColor: theme.primaryTint },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                { color: theme.text },
                active && { color: theme.primary },
              ]}
            >
              {lang.nativeLabel}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pillsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  pill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  pillText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  compactPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  compactChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  compactText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
});
