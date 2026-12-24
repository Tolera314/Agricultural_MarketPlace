import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  ACTIVITY_CATEGORIES,
  FarmerPostItem,
  socialApi,
} from '../../services/socialApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

const CATEGORY_LABELS: Record<string, string> = {
  LAND_PREPARATION: 'Land Prep',
  PLANTING: 'Planting',
  IRRIGATION: 'Irrigation',
  FERTILIZING: 'Fertilizing',
  CROP_MANAGEMENT: 'Crop Care',
  HARVESTING: 'Harvesting',
  PRODUCT_PREPARATION: 'Packaging',
  PROGRESS: 'Progress',
  GENERAL: 'General',
};

function formatDate(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function FarmerPostsScreen() {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string>('GENERAL');
  const [image, setImage] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [posting, setPosting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const fetchPosts = useCallback(async (): Promise<FarmerPostItem[]> => {
    const res = await socialApi.getMyPosts(null, 30);
    return extractList<FarmerPostItem>(res, 'posts', 'items', 'data');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchPosts,
    'Failed to load your posts.'
  );
  const items = data ?? [];

  const resetComposer = () => {
    setText('');
    setImage(null);
    setCategory('GENERAL');
    setEditingId(null);
  };

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach a post image.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [4, 3],
    });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setImage({ uri: a.uri, name: a.fileName || 'post.jpg', type: a.mimeType || 'image/jpeg' });
    }
  };

  const publish = async () => {
    const content = text.trim();
    if (!content && !image) {
      Alert.alert('Empty post', 'Write something or attach a photo.');
      return;
    }
    setPosting(true);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;
      if (image) {
        const up = await socialApi.uploadPostImage(image.uri, image.name, image.type);
        const d = unwrapResponse<{ imageUrl?: string; imagePublicId?: string }>(up);
        imageUrl = d?.imageUrl;
        imagePublicId = d?.imagePublicId;
      }
      const payload = {
        contentType: imageUrl ? ('IMAGE' as const) : ('TEXT' as const),
        textContent: content || null,
        imageUrl: imageUrl || null,
        imagePublicId: imagePublicId || null,
        activityCategory: category,
      };
      if (editingId) {
        await socialApi.updatePost(editingId, payload);
      } else {
        await socialApi.createPost(payload);
      }
      resetComposer();
      reload();
    } catch (e: unknown) {
      Alert.alert('Post failed', getErrorMessage(e, 'Could not publish your post.'));
    } finally {
      setPosting(false);
    }
  };

  const remove = (post: FarmerPostItem) => {
    Alert.alert('Delete post', 'Remove this activity post permanently?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await socialApi.deletePost(post.id);
            reload();
          } catch (e: unknown) {
            Alert.alert('Delete failed', getErrorMessage(e, 'Could not delete post.'));
          }
        },
      },
    ]);
  };

  const startEdit = (post: FarmerPostItem) => {
    setEditingId(post.id);
    setText(post.textContent || '');
    setCategory(post.activityCategory || 'GENERAL');
    setImage(null);
  };

  if (loading && !data) return <LoadingView label="Loading posts…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        style={styles.screen}
        contentContainerStyle={styles.content}
        data={items}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        ListHeaderComponent={
          <View>
            <ScreenHeader
              title="Farm Activity Posts"
              subtitle="Share harvest progress and farm updates with buyers"
            />
            <Card>
              <Text style={styles.composerTitle}>{editingId ? 'Edit post' : 'New post'}</Text>
              <TextInput
                style={styles.composerInput}
                placeholder="e.g. Harvesting 2 tons of maize today…"
                placeholderTextColor={Colors.textMuted}
                value={text}
                onChangeText={setText}
                multiline
              />
              {image ? (
                <View style={styles.imageWrap}>
                  <Image source={{ uri: image.uri }} style={styles.imagePreview} />
                  <TouchableOpacity style={styles.removeImage} onPress={() => setImage(null)}>
                    <Ionicons name="close-circle" size={22} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.attachBtn} onPress={pickImage}>
                  <Ionicons name="image-outline" size={16} color={Colors.primary} />
                  <Text style={styles.attachText}>Attach photo</Text>
                </TouchableOpacity>
              )}
              <View style={styles.chipRow}>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.chip, category === c && styles.chipActive]}
                    onPress={() => setCategory(c)}
                  >
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
                      {CATEGORY_LABELS[c] || c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.composerActions}>
                {editingId ? (
                  <Button title="Cancel" variant="outline" onPress={resetComposer} style={styles.actionBtn} />
                ) : null}
                <Button
                  title={editingId ? 'Save Changes' : 'Publish'}
                  onPress={publish}
                  loading={posting}
                  icon={editingId ? 'checkmark' : 'paper-plane-outline'}
                  style={styles.actionBtn}
                />
              </View>
            </Card>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="leaf-outline"
            title="No posts yet"
            subtitle="Share your first farm activity update to build buyer trust."
          />
        }
        renderItem={({ item }) => (
          <Card>
            <View style={styles.postHeader}>
              <View style={{ flex: 1 }}>
                {item.activityCategory ? (
                  <Text style={styles.category}>{CATEGORY_LABELS[item.activityCategory] || item.activityCategory}</Text>
                ) : null}
                <Text style={styles.postDate}>{formatDate(item.createdAt)}</Text>
              </View>
              <View style={styles.engageRow}>
                <Ionicons name="heart-outline" size={14} color={Colors.textMuted} />
                <Text style={styles.engageText}>{item.likesCount ?? 0}</Text>
                <Ionicons name="chatbubble-outline" size={14} color={Colors.textMuted} style={{ marginLeft: 8 }} />
                <Text style={styles.engageText}>{item.commentsCount ?? 0}</Text>
              </View>
            </View>
            {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.postImage} /> : null}
            {item.textContent ? <Text style={styles.postText}>{item.textContent}</Text> : null}
            <View style={styles.postActions}>
              <TouchableOpacity onPress={() => startEdit(item)}>
                <Text style={styles.actionLink}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item)}>
                <Text style={[styles.actionLink, { color: Colors.danger }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </Card>
        )}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md, flexGrow: 1 },
  composerTitle: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  composerInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    fontSize: FontSize.sm,
    color: Colors.text,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: Spacing.sm,
  },
  imageWrap: { marginBottom: Spacing.sm, alignSelf: 'flex-start' },
  imagePreview: { width: 120, height: 90, borderRadius: Radius.sm },
  removeImage: { position: 'absolute', top: -8, right: -8, backgroundColor: Colors.surface, borderRadius: 12 },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginBottom: Spacing.sm,
  },
  attachText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: Spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  composerActions: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'flex-end' },
  actionBtn: { flex: 1 },
  postHeader: { flexDirection: 'row', alignItems: 'center' },
  category: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary, textTransform: 'uppercase' },
  postDate: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  engageRow: { flexDirection: 'row', alignItems: 'center' },
  engageText: { fontSize: FontSize.xs, color: Colors.textMuted, marginLeft: 3 },
  postImage: { width: '100%', height: 180, borderRadius: Radius.sm, marginTop: Spacing.sm },
  postText: { fontSize: FontSize.sm, color: Colors.text, marginTop: Spacing.sm, lineHeight: 21 },
  postActions: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.sm, justifyContent: 'flex-end' },
  actionLink: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
});
