import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const memoryStorage = new Map();
if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'localhost', protocol: 'http:' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
  };
}

test('RatingSummary displays "No ratings yet" when totalReviews === 0 and real average when reviews exist', async () => {
  const { RatingSummary } = await import('../components/ratings/RatingSummary.tsx');

  const emptyMarkup = renderToStaticMarkup(
    React.createElement(RatingSummary, {
      averageRating: null,
      totalReviews: 0,
    })
  );
  assert.match(emptyMarkup, /No ratings yet/);
  assert.doesNotMatch(emptyMarkup, /5\.0/);

  const ratedMarkup = renderToStaticMarkup(
    React.createElement(RatingSummary, {
      averageRating: 4.6,
      totalReviews: 5,
    })
  );
  assert.match(ratedMarkup, /4\.6/);
  assert.match(ratedMarkup, /5 verified reviews/);
});

test('RatingDistribution renders 5-star to 1-star bars accurately', async () => {
  const { RatingDistribution } = await import('../components/ratings/RatingDistribution.tsx');
  const html = renderToStaticMarkup(
    React.createElement(RatingDistribution, {
      distribution: { 5: 3, 4: 2, 3: 0, 2: 0, 1: 0 },
      totalReviews: 5,
    })
  );
  assert.match(html, /5 stars: 3 reviews \(60%\)/);
  assert.match(html, /4 stars: 2 reviews \(40%\)/);
});

test('PostCard and PostHeader render farmer verification badge, activity content, likes, and comments', async () => {
  const { PostCard } = await import('../components/social/PostCard.tsx');
  const samplePost = {
    id: 'post-1',
    farmerId: 'farmer-1',
    contentType: 'TEXT',
    activityCategory: 'HARVESTING',
    textContent: 'Picked 300kg fresh highland carrots today.',
    imageUrl: null,
    status: 'ACTIVE',
    likeCount: 7,
    commentCount: 1,
    viewerHasLiked: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    farmer: {
      id: 'farmer-1',
      fullName: 'Abebe Bikila',
      farmName: 'Highland Roots Farm',
      avatarUrl: null,
      isVerified: true,
    },
    recentComments: [
      {
        id: 'c-1',
        postId: 'post-1',
        authorId: 'buyer-1',
        content: 'Great quality produce!',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: {
          id: 'buyer-1',
          fullName: 'Kidist Buyer',
          role: 'BUYER',
          avatarUrl: null,
          isVerifiedFarmer: false,
        },
      },
    ],
  };

  const html = renderToStaticMarkup(
    React.createElement(PostCard, {
      post: samplePost,
      viewerId: 'buyer-1',
      viewerRole: 'BUYER',
    })
  );
  assert.match(html, /Highland Roots Farm/);
  assert.match(html, /Verified Farmer/);
  assert.match(html, /Picked 300kg fresh highland carrots today\./);
  assert.match(html, /Great quality produce!/);
});

test('PostComposer enforces verification gate for unverified farmers', async () => {
  const { PostComposer } = await import('../components/social/PostComposer.tsx');
  const unverifiedHtml = renderToStaticMarkup(
    React.createElement(PostComposer, {
      isVerified: false,
      verificationStatus: 'PENDING',
      onPostPublished: () => {},
    })
  );
  assert.match(unverifiedHtml, /Farmer verification required/);
  assert.match(unverifiedHtml, /PENDING/);

  const verifiedHtml = renderToStaticMarkup(
    React.createElement(PostComposer, {
      isVerified: true,
      verificationStatus: 'VERIFIED',
      onPostPublished: () => {},
    })
  );
  assert.match(verifiedHtml, /Share Daily Farm Activity/);
  assert.match(verifiedHtml, /Publish Update/);
});

test('ReportDialog and ReportReasonSelector render confidential reporting categories cleanly', async () => {
  const { ReportDialog } = await import('../components/moderation/ReportDialog.tsx');
  const html = renderToStaticMarkup(
    React.createElement(ReportDialog, {
      open: true,
      target: {
        targetType: 'DELIVERY_WORKER',
        targetId: 'worker-1',
        targetLabel: 'Haile Driver',
      },
      onClose: () => {},
    })
  );
  assert.match(html, /Report Delivery Worker/);
  assert.match(html, /Haile Driver/);
  assert.match(html, /Reports are confidential/);
  assert.match(html, /Delivery misconduct/);
});

test('AdminSidebar includes Moderation & Reports navigation item and renders cleanly in SSR', async () => {
  const { AdminSidebar } = await import('../components/admin/AdminSidebar.tsx');
  const html = renderToStaticMarkup(React.createElement(AdminSidebar, {}));
  assert.match(html, /Moderation &amp; Reports/);
  assert.match(html, /\/dashboard\/admin\/moderation/);
});
