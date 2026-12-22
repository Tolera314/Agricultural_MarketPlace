import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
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
  const { language, setLanguage, orderedLanguages, isSavingLanguage } = useLanguage();

  const handlePress = async (code: string) => {
    const result = await setLanguage(code);
    onResult?.(result);
  };

  if (variant === 'compact') {
    return (
      <View style={styles.compactRow}>
        <Ionicons name="globe-outline" size={14} color={Colors.primary} />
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
                style={[styles.compactChip, active && styles.compactChipActive]}
              >
                <Text style={[styles.compactText, active && styles.compactTextActive]}>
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
            style={[styles.pill, active && styles.pillActive]}
          >
            <Text style={[styles.pillText, active && styles.pillTextActive]}>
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
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceAlt,
  },
  pillActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  pillText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.text,
  },
  pillTextActive: {
    color: Colors.primary,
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
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  compactChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  compactText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  compactTextActive: {
    fontWeight: '700',
    color: Colors.primary,
  },
});
