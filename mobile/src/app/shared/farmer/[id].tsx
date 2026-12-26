import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { buyerApi } from '../../../services/buyerApi';
import { messageApi } from '../../../services/messageApi';
import {
  socialApi,
  type FarmerPostComment,
  type FarmerPostItem,
  type RatingReviewItem,
  type RatingSummaryPayload,
} from '../../../services/socialApi';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Avatar, Button, ErrorView, LoadingView, StatusBadge } from '../../../components/ui';
import { ProductCard } from '../../../components/cards';
import { ReportModal, type ReportModalTarget } from '../../../components/ReportModal';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { FarmerDetailResponse, FarmerSummary, ProductListing } from '../../../types';

type ProfileTab = 'products' | 'posts' | 'reviews';

interface FarmerPageData {
  farmer: FarmerSummary;
  products: ProductListing[];
  posts: FarmerPostItem[];
  reviews: RatingReviewItem[];
  ratingSummary: RatingSummaryPayload | null;
}

export default function FarmerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { isAuthenticated, user } = useAuth();
  const [messaging, setMessaging] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('products');
  const [commentsPost, setCommentsPost] = useState<FarmerPostItem | null>(null);
  const [commentsList, setCommentsList] = useState<FarmerPostComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportModalTarget | null>(null);

  const fetchFarmer = useCallback(async (): Promise<FarmerPageData> => {
    const [res, postsRes, ratingsRes] = await Promise.all([
      buyerApi.farmerProfile(id),
      socialApi.getFarmerPosts(id, undefined, 10).catch(() => null),
      socialApi.getFarmerRatings(id, 1, 10).catch(() => null),
    ]);
    const d = unwrapResponse<FarmerDetailResponse | (FarmerSummary & { products?: ProductListing[]; listings?: ProductListing[] })>(res);
    const hasNestedFarmer = d && 'farmer' in d && Boolean(d.farmer);
    const farmerObj: FarmerSummary = hasNestedFarmer
      ? (d as FarmerDetailResponse).farmer!
      : ((d as FarmerSummary) ?? { id });
    const productsList: ProductListing[] =
      d && 'products' in d && Array.isArray(d.products)
        ? d.products
        : d && 'listings' in d && Array.isArray(d.listings)
        ? d.listings
        : [];
    const postsPayload = unwrapResponse<{ posts?: FarmerPostItem[]; items?: FarmerPostItem[] }>(postsRes);
    const postsList: FarmerPostItem[] = Array.isArray(postsPayload?.posts)
      ? postsPayload.posts
      : Array.isArray(postsPayload?.items)
      ? postsPayload.items
      : [];
    const ratingsPayload = unwrapResponse<{ summary?: RatingSummaryPayload; reviews?: RatingReviewItem[] }>(ratingsRes);
    return {
      farmer: farmerObj,
      products: productsList,
      posts: postsList,
      reviews: Array.isArray(ratingsPayload?.reviews) ? ratingsPayload.reviews : [],
      ratingSummary: ratingsPayload?.summary ?? null,
    };
  }, [id]);

  const { data, setData, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFarmer,
    'Failed to load farmer.'
  );

  if (loading && !data) return <LoadingView label="Loading farmer…" />;
  if (error || !data?.farmer) return <ErrorView message={error || 'Farmer not found.'} onRetry={reload} />;

  const { farmer, products, posts, reviews, ratingSummary } = data;
  const farmerUserId = farmer.userId || farmer.id;
  const isOwn = user?.id === farmerUserId;
  const effectiveRating = ratingSummary?.averageRating ?? farmer.averageRating ?? farmer.rating ?? null;
  const totalReviews = ratingSummary?.totalReviews ?? farmer.reviewsCount ?? 0;
  const hasRatings = effectiveRating != null && effectiveRating > 0 && totalReviews > 0;

  const togglePostLike = async (postId: string) => {
    if (!isAuthenticated) {
      router.push({ pathname: '/(auth)/login', params: { redirect: `/shared/farmer/${id}` } });
      return;
    }
    try {
      const res = await socialApi.togglePostLike(postId);
      const payload = unwrapResponse<{ liked?: boolean; likesCount?: number; likeCount?: number }>(res);
      setData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((post) => {
                if (post.id !== postId) return post;
                const currentLiked = Boolean(post.viewerHasLiked ?? post.likedByMe ?? post.isLiked);
                const nextLiked = payload?.liked ?? !currentLiked;
                const currentCount = Number(post.likeCount ?? post.likesCount ?? 0);
                const nextCount =
                  payload?.likeCount ?? payload?.likesCount ?? Math.max(0, currentCount + (nextLiked ? 1 : -1));
                return {
                  ...post,
                  viewerHasLiked: nextLiked,
                  likedByMe: nextLiked,
                  isLiked: nextLiked,
                  likeCount: nextCount,
                  likesCount: nextCount,
                };
              }),
            }
          : prev
      );
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not update like.'));
    }
  };

  const openCommentsModal = async (post: FarmerPostItem) => {
    setCommentsPost(post);
    setCommentsList([]);
    setCommentText('');
    setCommentsLoading(true);
    try {
      const res = await socialApi.getPostComments(post.id, 30);
      const payload = unwrapResponse<{ comments?: FarmerPostComment[]; items?: FarmerPostComment[] }>(res);
      const list = Array.isArray(payload?.comments)
        ? payload.comments
        : Array.isArray(payload?.items)
        ? payload.items
        : [];
      setCommentsList(list);
    } catch {
      setCommentsList([]);
    } finally {
      setCommentsLoading(false);
    }
  };

  const submitPostComment = async () => {
    if (!commentsPost) return;
    if (!isAuthenticated) {
      setCommentsPost(null);
      router.push({ pathname: '/(auth)/login', params: { redirect: `/shared/farmer/${id}` } });
      return;
    }
    const content = commentText.trim();
    if (!content) return;
    setCommentSubmitting(true);
    try {
      const res = await socialApi.createPostComment(commentsPost.id, content);
      const created = unwrapResponse<{ comment?: FarmerPostComment } & Partial<FarmerPostComment>>(res);
      const nextComment: FarmerPostComment = created?.comment ?? {
        id: created?.id || `c-${Date.now()}`,
        postId: commentsPost.id,
        authorId: user?.id || '',
        content,
        createdAt: new Date().toISOString(),
        author: { id: user?.id, fullName: user?.fullName || 'You', role: user?.role },
      };
      setCommentsList((prev) => [...prev, nextComment]);
      setCommentText('');
      setData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === commentsPost.id ? { ...p, commentsCount: (p.commentsCount ?? 0) + 1 } : p
              ),
            }
          : prev
      );
    } catch (e: unknown) {
      Alert.alert('Comment failed', getErrorMessage(e, 'Could not post comment.'));
    } finally {
      setCommentSubmitting(false);
    }
  };

  const deleteOwnComment = async (commentId: string) => {
    if (!commentsPost) return;
    try {
      await socialApi.deletePostComment(commentId);
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      setData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === commentsPost.id
                  ? { ...p, commentsCount: Math.max(0, (p.commentsCount ?? 1) - 1) }
                  : p
              ),
            }
          : prev
      );
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not delete comment.'));
    }
  };

  const openReport = (target: ReportModalTarget) => {
    if (!isAuthenticated) {
      router.push({ pathname: '/(auth)/login', params: { redirect: `/shared/farmer/${id}` } });
      return;
    }
    setReportTarget(target);
  };

  const reportFarmer = () => {
    openReport({
      targetType: 'FARMER',
      targetId: farmerUserId,
      targetLabel: farmer.farmName || farmer.fullName,
    });
  };

  const toggleSave = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to save farmers.');
      return;
    }
    try {
      await buyerApi.toggleSavedFarmer(farmerUserId);
      setData((prev) =>
        prev ? { ...prev, farmer: { ...prev.farmer, isSaved: !prev.farmer.isSaved } } : prev
      );
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not update.'));
    }
  };

  const message = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to message farmers.');
      return;
    }
    setMessaging(true);
    try {
      const res = await messageApi.startConversation(farmerUserId);
      const conv = unwrapResponse<{ id?: string; conversationId?: string }>(res);
      const convId = conv?.id || conv?.conversationId;
      if (convId) router.push({ pathname: '/shared/messages/[id]', params: { id: convId } });
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not start conversation.'));
    } finally {
      setMessaging(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
      >
        <View style={[styles.header, { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm) }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color={theme.text} />
          </TouchableOpacity>
          {!isOwn ? (
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={toggleSave}
            >
              <Ionicons name={farmer.isSaved ? 'heart' : 'heart-outline'} size={18} color={farmer.isSaved ? theme.danger : theme.text} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.profileCard}>
          <Avatar uri={farmer.avatarUrl} name={farmer.name || farmer.farmName} size={72} />
          <Text style={[styles.name, { color: theme.text }]}>{farmer.name || farmer.fullName || farmer.farmName || 'Farmer'}</Text>
          {farmer.farmName && farmer.name ? <Text style={[styles.farm, { color: theme.primary }]}>{farmer.farmName}</Text> : null}
          <View style={styles.ratingRow}>
            <Ionicons
              name="star"
              size={14}
              color={hasRatings ? Colors.gold : theme.textMuted}
            />
            {hasRatings ? (
              <>
                <Text style={[styles.rating, { color: theme.text }]}>{Number(effectiveRating).toFixed(1)}</Text>
                {farmer.reviewsCount != null ? (
                  <Text style={[styles.reviews, { color: theme.textMuted }]}>({farmer.reviewsCount} reviews)</Text>
                ) : null}
              </>
            ) : (
              <Text style={[styles.reviews, { color: theme.textMuted }]}>No ratings yet</Text>
            )}
            <StatusBadge status={farmer.verificationStatus || (farmer.isVerified ? 'VERIFIED' : 'PENDING')} />
          </View>
          {farmer.locationName ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={13} color={theme.textMuted} />
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {farmer.locationName}{farmer.distanceDisplay ? ` · ${farmer.distanceDisplay}` : ''}
              </Text>
            </View>
          ) : null}
          {farmer.productsSummary ? <Text style={[styles.summary, { color: theme.textSecondary }]}>{farmer.productsSummary}</Text> : null}
          {farmer.bio || farmer.description ? (
            <Text style={[styles.desc, { color: theme.textSecondary }]}>{farmer.bio || farmer.description}</Text>
          ) : null}
        </View>

        {!isOwn && (
          <View style={[styles.actionsRow, { flexDirection: 'row', gap: Spacing.sm }]}>
            <Button title={messaging ? 'Opening…' : 'Message Farmer'} icon="chatbubble-ellipses-outline" onPress={message} loading={messaging} style={{ flex: 1 }} />
            <Button title="Report" variant="outline" icon="flag-outline" onPress={reportFarmer} />
          </View>
        )}

        <View style={{ flexDirection: 'row', paddingHorizontal: Spacing.lg, gap: Spacing.sm, marginBottom: Spacing.md }}>
          {(
            [
              { key: 'products', label: `Products (${products.length})` },
              { key: 'posts', label: `Posts (${posts.length})` },
              { key: 'reviews', label: `Reviews (${totalReviews})` },
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setActiveTab(t.key)}
                style={{
                  paddingHorizontal: Spacing.md,
                  paddingVertical: 8,
                  borderRadius: Radius.full,
                  borderWidth: 1,
                  borderColor: active ? theme.primary : theme.border,
                  backgroundColor: active ? theme.primary : theme.surface,
                }}
              >
                <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: active ? theme.primaryOnDarkText : theme.textSecondary }}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === 'products' ? (
          products.length === 0 ? (
            <Text style={[styles.muted, { color: theme.textMuted }]}>No active products listed.</Text>
          ) : (
            <View style={styles.grid}>
              {products.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  showFarmer={false}
                  onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: p.id } })}
                  onFavorite={
                    isAuthenticated
                      ? async () => {
                          try {
                            await buyerApi.toggleFavorite(p.id);
                            reload();
                          } catch {}
                        }
                      : undefined
                  }
                />
              ))}
            </View>
          )
        ) : activeTab === 'posts' ? (
          posts.length === 0 ? (
            <Text style={[styles.muted, { color: theme.textMuted }]}>No farm activity posts published yet.</Text>
          ) : (
            <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.md }}>
              {posts.map((post) => (
                <View
                  key={post.id}
                  style={{
                    backgroundColor: theme.surface,
                    borderRadius: Radius.xl,
                    borderWidth: 1,
                    borderColor: theme.border,
                    padding: Spacing.md,
                    gap: Spacing.sm,
                  }}
                >
                  {post.textContent ? (
                    <Text style={{ fontSize: FontSize.sm, color: theme.text, lineHeight: 20 }}>
                      {post.textContent}
                    </Text>
                  ) : null}
                  {post.imageUrl ? (
                    <Image
                      source={{ uri: post.imageUrl }}
                      style={{ width: '100%', height: 180, borderRadius: Radius.md }}
                      contentFit="cover"
                    />
                  ) : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                      <TouchableOpacity
                        onPress={() => void togglePostLike(post.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Ionicons
                          name={
                            post.viewerHasLiked || post.likedByMe || post.isLiked
                              ? 'heart'
                              : 'heart-outline'
                          }
                          size={17}
                          color={
                            post.viewerHasLiked || post.likedByMe || post.isLiked
                              ? theme.danger
                              : theme.textSecondary
                          }
                        />
                        <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary, fontWeight: '700' }}>
                          {post.likeCount ?? post.likesCount ?? 0} likes
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => void openCommentsModal(post)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        <Ionicons name="chatbubble-outline" size={16} color={theme.textSecondary} />
                        <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary, fontWeight: '700' }}>
                          {post.commentCount ?? post.commentsCount ?? 0} comments
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                      {!isOwn ? (
                        <TouchableOpacity
                          onPress={() =>
                            openReport({
                              targetType: 'POST',
                              targetId: post.id,
                              targetLabel: 'Farm update post',
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel="Report farm post"
                        >
                          <Ionicons name="flag-outline" size={15} color={theme.textMuted} />
                        </TouchableOpacity>
                      ) : null}
                      <Text style={{ fontSize: FontSize.xs, color: theme.textMuted }}>
                        {new Date(post.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )
        ) : (
          <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.sm }}>
            <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: theme.text, marginBottom: Spacing.xs }}>
              {hasRatings ? `Average Rating: ${Number(effectiveRating).toFixed(1)} / 5 (${totalReviews} reviews)` : 'No ratings yet'}
            </Text>
            {reviews.length === 0 ? (
              <Text style={[styles.muted, { color: theme.textMuted }]}>No written reviews yet.</Text>
            ) : (
              reviews.map((rev) => (
                <View
                  key={rev.id}
                  style={{
                    backgroundColor: theme.surface,
                    borderRadius: Radius.xl,
                    borderWidth: 1,
                    borderColor: theme.border,
                    padding: Spacing.md,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: FontSize.xs, fontWeight: '800', color: theme.text }}>
                      {rev.customer?.fullName || 'Verified Buyer'}
                    </Text>
                    <Text style={{ fontSize: FontSize.xs, fontWeight: '800', color: Colors.gold }}>
                      {'★'.repeat(Math.max(1, Math.min(5, rev.rating)))}
                    </Text>
                  </View>
                  {rev.review ? (
                    <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary }}>{rev.review}</Text>
                  ) : null}
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    {new Date(rev.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal
        visible={Boolean(commentsPost)}
        animationType="slide"
        onRequestClose={() => setCommentsPost(null)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: theme.background, paddingTop: Math.max(Spacing.lg, insets.top) }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: Spacing.lg,
              paddingBottom: Spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: theme.border,
            }}
          >
            <Text style={{ fontSize: FontSize.lg, fontWeight: '800', color: theme.text }}>
              Post Comments ({commentsPost?.commentsCount ?? commentsList.length})
            </Text>
            <TouchableOpacity onPress={() => setCommentsPost(null)}>
              <Ionicons name="close" size={22} color={theme.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.sm, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            {commentsLoading ? (
              <Text style={[styles.muted, { color: theme.textMuted }]}>Loading comments…</Text>
            ) : commentsList.length === 0 ? (
              <Text style={[styles.muted, { color: theme.textMuted }]}>
                No comments yet. Be the first to ask about this harvest!
              </Text>
            ) : (
              commentsList.map((c) => {
                const isAuthor = user?.id && c.authorId === user.id;
                return (
                  <View
                    key={c.id}
                    style={{
                      backgroundColor: theme.surface,
                      borderRadius: Radius.lg,
                      borderWidth: 1,
                      borderColor: theme.border,
                      padding: Spacing.md,
                      gap: 4,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: FontSize.xs, fontWeight: '800', color: theme.text }}>
                        {c.author?.fullName || 'Community Member'}
                      </Text>
                      {isAuthor ? (
                        <TouchableOpacity onPress={() => void deleteOwnComment(c.id)}>
                          <Text style={{ fontSize: FontSize.xs, color: theme.danger, fontWeight: '700' }}>Delete</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => {
                            setCommentsPost(null);
                            openReport({
                              targetType: 'COMMENT',
                              targetId: c.id,
                              targetLabel: c.author?.fullName || 'Comment',
                            });
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Report comment"
                        >
                          <Ionicons name="flag-outline" size={14} color={theme.textMuted} />
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={{ fontSize: FontSize.sm, color: theme.textSecondary }}>{c.content}</Text>
                    <Text style={{ fontSize: 10, color: theme.textMuted }}>
                      {new Date(c.createdAt).toLocaleString()}
                    </Text>
                  </View>
                );
              })
            )}
          </ScrollView>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.sm,
              padding: Spacing.md,
              paddingBottom: Math.max(Spacing.md, insets.bottom),
              borderTopWidth: 1,
              borderTopColor: theme.border,
              backgroundColor: theme.surface,
            }}
          >
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder={isAuthenticated ? 'Write a comment…' : 'Sign in to comment…'}
              placeholderTextColor={theme.textMuted}
              style={{
                flex: 1,
                borderWidth: 1,
                borderColor: theme.border,
                borderRadius: Radius.lg,
                paddingHorizontal: Spacing.md,
                paddingVertical: 10,
                fontSize: FontSize.sm,
                color: theme.text,
              }}
            />
            <Button
              title={commentSubmitting ? '…' : 'Send'}
              loading={commentSubmitting}
              onPress={() => void submitPostComment()}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ReportModal
        visible={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => {
          showToast('Report submitted for moderation review.', 'success');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: Spacing.lg },
  backBtn: { width: 38, height: 38, borderRadius: Radius.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  saveBtn: { width: 38, height: 38, borderRadius: Radius.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  profileCard: { alignItems: 'center', paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800', marginTop: Spacing.md },
  farm: { fontSize: FontSize.sm, fontWeight: '700' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  rating: { fontSize: FontSize.sm, fontWeight: '700' },
  reviews: { fontSize: FontSize.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.xs },
  meta: { fontSize: FontSize.xs },
  summary: { fontSize: FontSize.sm, textAlign: 'center', marginTop: Spacing.md },
  desc: { fontSize: FontSize.sm, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20, paddingHorizontal: Spacing.lg },
  actionsRow: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.lg, gap: Spacing.md },
  muted: { fontSize: FontSize.sm, paddingHorizontal: Spacing.lg },
});
