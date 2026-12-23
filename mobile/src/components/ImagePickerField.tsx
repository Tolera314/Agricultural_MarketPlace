import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import {
  inferUploadMetadata,
  MAX_MEDIA_BYTES,
  validateMediaAsset,
} from '../services/mediaUpload';

export interface SelectedMediaAsset {
  uri: string;
  name: string;
  type: string;
}

export interface ImagePickerFieldProps {
  label?: string;
  valueUri?: string | null;
  busy?: boolean;
  allowCamera?: boolean;
  maxBytes?: number;
  aspect?: [number, number];
  onPicked: (asset: SelectedMediaAsset) => void;
  onCleared?: () => void;
}

export function ImagePickerField({
  label = 'Photo',
  valueUri,
  busy = false,
  allowCamera = true,
  maxBytes = MAX_MEDIA_BYTES,
  aspect = [4, 3],
  onPicked,
  onCleared,
}: ImagePickerFieldProps) {
  const theme = useThemeColors();

  const handleResult = (res: ImagePicker.ImagePickerResult) => {
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    const validationErr = validateMediaAsset(asset, { maxBytes, label });
    if (validationErr) {
      Alert.alert('Invalid image', validationErr);
      return;
    }
    onPicked(inferUploadMetadata(asset, 'img'));
  };

  const pickFromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to select an image.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect,
      quality: 0.78,
    });
    handleResult(res);
  };

  const takePhoto = async () => {
    if (typeof ImagePicker.requestCameraPermissionsAsync !== 'function') {
      await pickFromLibrary();
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access to take a photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect,
      quality: 0.78,
    });
    handleResult(res);
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: theme.text }]}>{label}</Text> : null}

      {valueUri ? (
        <View style={[styles.previewWrap, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}>
          <Image source={{ uri: valueUri }} style={styles.preview} contentFit="cover" />
          <View style={styles.overlayActions}>
            <TouchableOpacity
              disabled={busy}
              onPress={() => void pickFromLibrary()}
              style={styles.overlayBtn}
            >
              <Ionicons name="images-outline" size={14} color="#FFFFFF" />
              <Text style={styles.overlayText}>{busy ? 'Uploading…' : 'Change'}</Text>
            </TouchableOpacity>
            {onCleared ? (
              <TouchableOpacity
                disabled={busy}
                onPress={onCleared}
                style={[styles.overlayBtn, { backgroundColor: 'rgba(220,38,38,0.85)' }]}
              >
                <Ionicons name="trash-outline" size={14} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.pickRow}>
          <TouchableOpacity
            disabled={busy}
            onPress={() => void pickFromLibrary()}
            style={[
              styles.pickBtn,
              { borderColor: theme.borderStrong, backgroundColor: theme.surfaceAlt },
            ]}
          >
            <Ionicons name="images-outline" size={19} color={theme.primary} />
            <Text style={[styles.pickText, { color: theme.primary }]}>
              {busy ? 'Uploading…' : 'Gallery'}
            </Text>
          </TouchableOpacity>
          {allowCamera ? (
            <TouchableOpacity
              disabled={busy}
              onPress={() => void takePhoto()}
              style={[
                styles.pickBtn,
                { borderColor: theme.borderStrong, backgroundColor: theme.surfaceAlt },
              ]}
            >
              <Ionicons name="camera-outline" size={19} color={theme.primary} />
              <Text style={[styles.pickText, { color: theme.primary }]}>Camera</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  label: { fontSize: FontSize.sm, fontWeight: '600' },
  pickRow: { flexDirection: 'row', gap: Spacing.sm },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    paddingVertical: Spacing.lg,
    minHeight: 54,
  },
  pickText: { fontSize: FontSize.sm, fontWeight: '700' },
  previewWrap: {
    position: 'relative',
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  preview: {
    width: '100%',
    height: 170,
  },
  overlayActions: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    gap: 6,
  },
  overlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  overlayText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
});
