import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { farmerApi } from '../../services/farmerApi';
import { FarmerPostComment, FarmerPostItem, socialApi } from '../../services/socialApi';
import { ActivityCategory, FarmerDashboard } from '../../types';
import { FARMER_ACTIVITY_CATEGORIES } from '../../utils/farmerValidation';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { BottomSheetModal } from '../../components/BottomSheetModal';
import { ChipSelector } from '../../components/ChipSelector';
import { FarmerPostComposer } from '../../components/social/FarmerPostComposer';
import { Button, Card, EmptyState, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';

interface PostsPayload {
  isVerified: boolean;
  verificationStatus: string;
  posts: FarmerPostItem[];
  nextCursor: string | null;
}

export default function FarmerPostsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();

  const [extraPosts, setExtraPosts] = useState<FarmerPostItem[]>([]);
  const [cursorOverride, setCursorOverride] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);

  const [editTarget, setEditTarget] = useState<FarmerPostItem | null>(null);
  const [editText, setEditText] = useState('');
  const [editCategory, setEditCategory] = useState<ActivityCategory>('HARVESTING');
  const [savingEdit, setSavingEdit] = useState(false);

  const [commentsPost, setCommentsPost] = useState<FarmerPostItem | null>(null);
  const [comments, setComments] = useState<FarmerPostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const fetchPosts = useCallback(async (): Promise<PostsPayload> => {
    const [dashRes, postsRes] = await Promise.all([
      farmerApi.dashboard().catch(() => null),
      socialApi.getMyPosts(undefined, 12),
    ]);
    const dash = unwrapResponse<FarmerDashboard>(dashRes);
    const prof = dash?.profile;
    const verStatus = String(prof?.verificationStatus || 'PENDING').toUpperCase();
    const pageData = unwrapResponse<{
      items?: FarmerPostItem[];
      posts?: FarmerPostItem[];
      nextCursor?: string | null;
    }>(postsRes);

    setExtraPosts([]);
    setCursorOverride(undefined);

    return {
      isVerified: Boolean(prof?.isVerified) || verStatus === 'VERIFIED',
      verificationStatus: verStatus,
      posts: extractList<FarmerPostItem>(postsRes, 'items', 'posts'),
      nextCursor: pageData?.nextCursor ?? null,
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchPosts,
    'Failed to load farm activity posts.'
  );

  if (loading && !data) return <LoadingView label="Loading farm updates…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const combinedMap = new Map<string, FarmerPostItem>();
  [...(data?.posts ?? []), ...extraPosts].forEach((p) => {
    combinedMap.set(p.id, p);
  });
  const posts = Array.from(combinedMap.values());
  const nextCursor = cursorOverride !== undefined ? cursorOverride : data?.nextCursor ?? null;

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await socialApi.getMyPosts(nextCursor, 12);
      const pageData = unwrapResponse<{ nextCursor?: string | null }>(res);
      const more = extractList<FarmerPostItem>(res, 'items', 'posts');
      setExtraPosts((prev) => [...prev, ...more]);
      setCursorOverride(pageData?.nextCursor ?? null);
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not load older posts.'), 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const openEdit = (post: FarmerPostItem) => {
    setEditTarget(post);
    setEditText(post.textContent || '');
    const cat = String(post.activityCategory || 'HARVESTING').toUpperCase() as ActivityCategory;
    setEditCategory(
      FARMER_ACTIVITY_CATEGORIES.some((c) => c.value === cat) ? cat : 'HARVESTING'
    );
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    if (editTarget.contentType === 'TEXT' && !editText.trim()) {
      showToast('Text update cannot be empty.', 'warning');
      return;
    }
    setSavingEdit(true);
    try {
      await socialApi.updatePost(editTarget.id, {
        activityCategory: editCategory,
        textContent: editText.trim() || null,
      });
      showToast('Post updated.', 'success');
      setEditTarget(null);
      reload();
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not update post.'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const confirmDelete = (post: FarmerPostItem) => {
    Alert.alert('Delete post?', 'This removes the farm update permanently.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await socialApi.deletePost(post.id);
            showToast('Post deleted.', 'success');
            reload();
          } catch (e) {
            showToast(getErrorMessage(e, 'Could not delete post.'), 'error');
          }
        },
      },
    ]);
  };

  const openComments = async (post: FarmerPostItem) => {
    setCommentsPost(post);
    setReplyText('');
    setComments([]);
    setLoadingComments(true);
    try {
      const res = await socialApi.getPostComments(post.id, 30);
      setComments(extractList<FarmerPostComment>(res, 'items', 'comments'));
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not load comments.'), 'error');
    } finally {
      setLoadingComments(false);
    }
  };

  const submitComment = async () => {
    if (!commentsPost || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const res = await socialApi.createPostComment(commentsPost.id, replyText.trim());
      const createdPayload = unwrapResponse<{ comment?: FarmerPostComment } & Partial<FarmerPostComment>>(res);
      const created =
        createdPayload?.comment ??
        (createdPayload?.id ? (createdPayload as FarmerPostComment) : null);
      if (created) {
        setComments((prev) => [...prev, created]);
      } else {
        const refreshed = await socialApi.getPostComments(commentsPost.id, 30);
        setComments(extractList<FarmerPostComment>(refreshed, 'items', 'comments'));
      }
      setReplyText('');
      reload();
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not send reply.'), 'error');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 80,
        },
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
    >
      <ScreenHeader
        title="Farm Activity Posts"
        subtitle="Publish harvest updates visible on your public profile"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <FarmerPostComposer
        isVerified={Boolean(data?.isVerified)}
        verificationStatus={data?.verificationStatus}
        onPostPublished={() => reload()}
      />

      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        Published Updates ({posts.length})
      </Text>

      {posts.length === 0 ? (
        <EmptyState
          icon="leaf-outline"
          title="No farm updates yet"
          subtitle="Share your first harvesting, planting, or crop progress post above."
        />
      ) : (
        <View style={styles.listGap}>
          {posts.map((post) => {
            const likes = post.likeCount ?? post.likesCount ?? 0;
            const commentCnt = post.commentCount ?? post.commentsCount ?? 0;
            const categoryLabel = post.activityCategory
              ? String(post.activityCategory).replace(/_/g, ' ')
              : 'FARM UPDATE';

            return (
              <Card key={post.id} style={styles.postCard}>
                <View style={styles.postHead}>
                  <View style={[styles.stagePill, { backgroundColor: theme.primaryTint }]}>
                    <Text style={[styles.stageText, { color: theme.primary }]}>
                      {categoryLabel}
                    </Text>
                  </View>
                  <Text style={[styles.dateText, { color: theme.textMuted }]}>
                    {new Date(post.createdAt).toLocaleDateString()}
                  </Text>
                </View>

                {post.textContent ? (
                  <Text style={[styles.bodyText, { color: theme.text }]}>{post.textContent}</Text>
                ) : null}

                {post.imageUrl ? (
                  <Image
                    source={{ uri: post.imageUrl }}
                    style={[styles.postImage, { backgroundColor: theme.surfaceAlt }]}
                    contentFit="cover"
                  />
                ) : null}

                <View style={[styles.actionsRow, { borderTopColor: theme.border }]}>
                  <TouchableOpacity
                    style={styles.statAction}
                    onPress={async () => {
                      await socialApi.togglePostLike(post.id).catch(() => {});
                      reload();
                    }}
                  >
                    <Ionicons
                      name={post.viewerHasLiked || post.likedByMe ? 'heart' : 'heart-outline'}
                      size={16}
                      color={theme.primary}
                    />
                    <Text style={[styles.statText, { color: theme.textSecondary }]}>{likes}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.statAction}
                    onPress={() => void openComments(post)}
                  >
                    <Ionicons name="chatbubble-outline" size={15} color={theme.primary} />
                    <Text style={[styles.statText, { color: theme.textSecondary }]}>
                      {commentCnt} Comments
                    </Text>
                  </TouchableOpacity>

                  <View style={{ flex: 1 }} />

                  <TouchableOpacity onPress={() => openEdit(post)} style={styles.iconAction}>
                    <Ionicons name="create-outline" size={17} color={theme.text} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => confirmDelete(post)} style={styles.iconAction}>
                    <Ionicons name="trash-outline" size={17} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            );
          })}

          {nextCursor ? (
            <Button
              title={loadingMore ? 'Loading…' : 'Load Older Posts'}
              variant="outline"
              loading={loadingMore}
              onPress={() => void handleLoadMore()}
            />
          ) : null}
        </View>
      )}

      <BottomSheetModal
        visible={Boolean(editTarget)}
        title="Edit Farm Post"
        onClose={() => setEditTarget(null)}
        footer={
          <Button
            title={savingEdit ? 'Saving…' : 'Save Changes'}
            loading={savingEdit}
            onPress={() => void saveEdit()}
          />
        }
      >
        <Text style={[styles.label, { color: theme.text }]}>Activity Stage</Text>
        <ChipSelector
          options={FARMER_ACTIVITY_CATEGORIES}
          value={editCategory}
          onChange={setEditCategory}
          horizontal
        />
        <Input
          label="Caption / Update"
          value={editText}
          onChangeText={setEditText}
          multiline
          numberOfLines={4}
          maxLength={1500}
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />
      </BottomSheetModal>

      <BottomSheetModal
        visible={Boolean(commentsPost)}
        title="Post Comments"
        subtitle={commentsPost?.textContent?.slice(0, 50) || undefined}
        onClose={() => setCommentsPost(null)}
        footer={
          <View style={styles.replyRow}>
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Write a reply to buyers…"
                value={replyText}
                onChangeText={setReplyText}
                style={{ marginBottom: 0 }}
              />
            </View>
            <Button
              title={sendingReply ? '…' : 'Reply'}
              loading={sendingReply}
              disabled={!replyText.trim() || sendingReply}
              onPress={() => void submitComment()}
            />
          </View>
        }
      >
        {loadingComments ? (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>Loading comments…</Text>
        ) : comments.length === 0 ? (
          <Text style={[styles.muted, { color: theme.textMuted }]}>No comments yet.</Text>
        ) : (
          <View style={styles.commentsList}>
            {comments.map((c) => (
              <View
                key={c.id}
                style={[styles.commentRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={[styles.commentAuthor, { color: theme.text }]}>
                  {c.author?.fullName || 'User'}
                </Text>
                <Text style={[styles.commentText, { color: theme.textSecondary }]}>{c.content}</Text>
              </View>
            ))}
          </View>
        )}
      </BottomSheetModal>

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', marginTop: Spacing.lg, marginBottom: Spacing.sm },
  listGap: { gap: Spacing.md },
  postCard: { gap: Spacing.sm },
  postHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stagePill: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  stageText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  dateText: { fontSize: FontSize.xs },
  bodyText: { fontSize: FontSize.sm, lineHeight: 20 },
  postImage: { width: '100%', height: 190, borderRadius: Radius.lg },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  statAction: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statText: { fontSize: FontSize.xs, fontWeight: '700' },
  iconAction: { padding: 4 },
  label: { fontSize: FontSize.sm, fontWeight: '600' },
  muted: { fontSize: FontSize.xs },
  commentsList: { gap: Spacing.xs },
  commentRow: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: 2 },
  commentAuthor: { fontSize: FontSize.xs, fontWeight: '800' },
  commentText: { fontSize: FontSize.xs, lineHeight: 17 },
  replyRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },
});
