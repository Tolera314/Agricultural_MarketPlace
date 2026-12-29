import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { useOptionalLanguage, type LanguageChangeResult } from '../contexts/LanguageContext';
import { DEFAULT_LANGUAGE, getLanguageMeta, getOrderedLanguages } from '../lib/i18n';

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
  const insets = useSafeAreaInsets();
  const langCtx = useOptionalLanguage();
  const language = langCtx?.language ?? DEFAULT_LANGUAGE;
  const setLanguage = langCtx?.setLanguage ?? (async () => ({ language, success: false }));
  const orderedLanguages = langCtx?.orderedLanguages ?? getOrderedLanguages();
  const isSavingLanguage = langCtx?.isSavingLanguage ?? false;
  const currentLanguageMeta = langCtx?.currentLanguageMeta ?? getLanguageMeta(language);
  const [open, setOpen] = useState(false);

  const handlePress = async (code: string) => {
    setOpen(false);
    const result = await setLanguage(code);
    onResult?.(result);
  };

  if (variant === 'compact') {
    return (
      <>
        <TouchableOpacity
          disabled={disabled || isSavingLanguage}
          onPress={() => setOpen(true)}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={`Select language (${currentLanguageMeta.nativeLabel})`}
          style={[
            styles.globeBtn,
            {
              backgroundColor: theme.surface,
              borderColor: theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.12)',
            },
          ]}
        >
          <Ionicons name="globe-outline" size={19} color={theme.primary} />
        </TouchableOpacity>

        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
          statusBarTranslucent
        >
          <Pressable style={styles.dropdownOverlay} onPress={() => setOpen(false)}>
            <View
              style={[
                styles.dropdownMenu,
                {
                  marginTop: Math.max(insets.top + 56, 72),
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              {orderedLanguages.map((lang) => {
                const active = language === lang.code;
                return (
                  <TouchableOpacity
                    key={lang.code}
                    onPress={() => void handlePress(lang.code)}
                    style={[
                      styles.dropdownItem,
                      active && { backgroundColor: theme.primaryTint },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dropdownLabel,
                        { color: active ? theme.primary : theme.text },
                        active && { fontWeight: '700' },
                      ]}
                    >
                      {lang.nativeLabel}
                    </Text>
                    {active ? <Ionicons name="checkmark" size={16} color={theme.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </Pressable>
        </Modal>
      </>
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
  globeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.lg,
  },
  dropdownMenu: {
    width: 196,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingVertical: 6,
    shadowColor: '#052E16',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    marginHorizontal: 6,
    borderRadius: Radius.md,
  },
  dropdownLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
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
});
