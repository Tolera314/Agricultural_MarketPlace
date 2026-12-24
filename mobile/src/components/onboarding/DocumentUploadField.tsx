import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { onboardingApi } from '../../services/onboardingApi';
import { inferUploadMetadata, MAX_MEDIA_BYTES, validateMediaAsset } from '../../services/mediaUpload';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { UploadedDocumentResult } from '../../types';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export interface DocumentUploadFieldProps {
  label: string;
  value?: string | null;
  required?: boolean;
  onUploaded: (url: string) => void;
}

export function DocumentUploadField({
  label,
  value,
  required = false,
  onUploaded,
}: DocumentUploadFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  const uploadFile = async (uri: string, name: string, type: string) => {
    setUploading(true);
    try {
      const res = await onboardingApi.uploadDocument({ uri, name, type });
      const data = unwrapResponse<UploadedDocumentResult>(res);
      const url = data?.secureUrl || data?.documentUrl;
      if (!url) throw new Error('Server did not return a document URL.');
      setFileName(name);
      onUploaded(url);
    } catch (e: unknown) {
      Alert.alert('Upload failed', getErrorMessage(e, 'Could not upload KYC document.'));
    } finally {
      setUploading(false);
    }
  };

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission required', 'Allow photo library access to upload KYC documents.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.78,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    const validationErr = validateMediaAsset(asset, { maxBytes: MAX_MEDIA_BYTES, label: 'Document photo' });
    if (validationErr) {
      Alert.alert('Invalid file', validationErr);
      return;
    }
    const meta = inferUploadMetadata(asset, 'doc');
    await uploadFile(meta.uri, meta.name, meta.type);
  };

  const pickPdf = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    const validationErr = validateMediaAsset(
      { fileSize: asset.size, mimeType: asset.mimeType },
      { maxBytes: MAX_MEDIA_BYTES, allowPdf: true, label: 'KYC document' }
    );
    if (validationErr) {
      Alert.alert('Invalid document', validationErr);
      return;
    }
    const meta = inferUploadMetadata(
      { uri: asset.uri, name: asset.name, mimeType: asset.mimeType },
      'doc'
    );
    await uploadFile(meta.uri, meta.name, meta.type);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <View style={styles.row}>
        <TouchableOpacity
          style={styles.pickBtn}
          disabled={uploading}
          onPress={() => void pickImage()}
        >
          <Ionicons name="image-outline" size={16} color={Colors.primary} />
          <Text style={styles.pickText}>{uploading ? 'Uploading…' : 'Photo'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.pickBtn}
          disabled={uploading}
          onPress={() => void pickPdf()}
        >
          <Ionicons name="document-outline" size={16} color={Colors.primary} />
          <Text style={styles.pickText}>{uploading ? 'Uploading…' : 'PDF / File'}</Text>
        </TouchableOpacity>
      </View>

      {value ? (
        <View style={styles.okBox}>
          <Ionicons name="checkmark-circle" size={15} color={Colors.success} />
          <Text style={styles.okText} numberOfLines={1}>
            Uploaded{fileName ? `: ${fileName}` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: Spacing.md },
  label: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, marginBottom: Spacing.xs },
  row: { flexDirection: 'row', gap: Spacing.sm },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.primary + '55',
    backgroundColor: Colors.primaryLight,
    borderRadius: Radius.md,
    paddingVertical: 10,
  },
  pickText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  okBox: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  okText: { fontSize: FontSize.xs, color: Colors.success, fontWeight: '600', flex: 1 },
});
