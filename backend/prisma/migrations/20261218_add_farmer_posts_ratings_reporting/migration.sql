-- ============================================================
-- Migration: 20261218_add_farmer_posts_ratings_reporting
-- Adds Farmer Activity Posts, Likes, Comments, Verified Transaction Ratings,
-- and Private Customer Reporting / Admin Moderation constraints cleanly & idempotently.
-- ============================================================

-- 1. Extend AuditAction safely
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'MODERATE' AND enumtypid = '"AuditAction"'::regtype
    ) THEN
        ALTER TYPE "AuditAction" ADD VALUE 'MODERATE';
    END IF;
END $$;

-- 2. Align ReportStatus values non-destructively (OPEN -> PENDING, INVESTIGATING -> UNDER_REVIEW)
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'OPEN' AND enumtypid = '"ReportStatus"'::regtype
    ) AND NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'PENDING' AND enumtypid = '"ReportStatus"'::regtype
    ) THEN
        ALTER TYPE "ReportStatus" RENAME VALUE 'OPEN' TO 'PENDING';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'INVESTIGATING' AND enumtypid = '"ReportStatus"'::regtype
    ) AND NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'UNDER_REVIEW' AND enumtypid = '"ReportStatus"'::regtype
    ) THEN
        ALTER TYPE "ReportStatus" RENAME VALUE 'INVESTIGATING' TO 'UNDER_REVIEW';
    END IF;
END $$;

-- 3. Create Social, Rating & Moderation enums if missing
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PostContentType') THEN
        CREATE TYPE "PostContentType" AS ENUM ('TEXT', 'IMAGE');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PostStatus') THEN
        CREATE TYPE "PostStatus" AS ENUM ('ACTIVE', 'HIDDEN', 'DELETED', 'MODERATED');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CommentStatus') THEN
        CREATE TYPE "CommentStatus" AS ENUM ('ACTIVE', 'HIDDEN', 'DELETED', 'MODERATED');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RatingTargetRole') THEN
        CREATE TYPE "RatingTargetRole" AS ENUM ('FARMER', 'DELIVERY_WORKER');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReviewStatus') THEN
        CREATE TYPE "ReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN', 'MODERATED');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportTargetType') THEN
        CREATE TYPE "ReportTargetType" AS ENUM ('FARMER', 'DELIVERY_WORKER', 'POST', 'COMMENT');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportReason') THEN
        CREATE TYPE "ReportReason" AS ENUM (
            'FRAUD_OR_SUSPICIOUS',
            'MISLEADING_INFO',
            'UNPROFESSIONAL_BEHAVIOR',
            'HARASSMENT_OR_ABUSE',
            'FAKE_PRODUCE',
            'DELIVERY_MISCONDUCT',
            'INAPPROPRIATE_CONTENT',
            'OTHER'
        );
    END IF;
END $$;

-- 4. Create FarmerPost table
CREATE TABLE IF NOT EXISTS "farmer_posts" (
    "id" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "contentType" "PostContentType" NOT NULL,
    "activityCategory" TEXT,
    "textContent" TEXT,
    "imageUrl" TEXT,
    "imagePublicId" TEXT,
    "status" "PostStatus" NOT NULL DEFAULT 'ACTIVE',
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "commentCount" INTEGER NOT NULL DEFAULT 0,
    "moderationReason" TEXT,
    "moderatedById" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farmer_posts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "farmer_posts_farmerId_status_createdAt_id_idx"
ON "farmer_posts"("farmerId", "status", "createdAt" DESC, "id" DESC);

CREATE INDEX IF NOT EXISTS "farmer_posts_status_createdAt_idx"
ON "farmer_posts"("status", "createdAt" DESC);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'farmer_posts_farmerId_fkey') THEN
        ALTER TABLE "farmer_posts"
        ADD CONSTRAINT "farmer_posts_farmerId_fkey"
        FOREIGN KEY ("farmerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'farmer_posts_content_chk') THEN
        ALTER TABLE "farmer_posts"
        ADD CONSTRAINT "farmer_posts_content_chk"
        CHECK (
            ("contentType" = 'TEXT' AND "textContent" IS NOT NULL AND char_length(btrim("textContent")) >= 1 AND "imageUrl" IS NULL)
            OR
            ("contentType" = 'IMAGE' AND "imageUrl" IS NOT NULL AND char_length(btrim("imageUrl")) >= 1)
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'farmer_posts_counts_chk') THEN
        ALTER TABLE "farmer_posts"
        ADD CONSTRAINT "farmer_posts_counts_chk"
        CHECK ("likeCount" >= 0 AND "commentCount" >= 0);
    END IF;
END $$;

-- 5. Create PostLike table
CREATE TABLE IF NOT EXISTS "post_likes" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_likes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "post_likes_postId_userId_key" ON "post_likes"("postId", "userId");
CREATE INDEX IF NOT EXISTS "post_likes_userId_idx" ON "post_likes"("userId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'post_likes_postId_fkey') THEN
        ALTER TABLE "post_likes"
        ADD CONSTRAINT "post_likes_postId_fkey"
        FOREIGN KEY ("postId") REFERENCES "farmer_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'post_likes_userId_fkey') THEN
        ALTER TABLE "post_likes"
        ADD CONSTRAINT "post_likes_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 6. Create PostComment table
CREATE TABLE IF NOT EXISTS "post_comments" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'ACTIVE',
    "moderationReason" TEXT,
    "moderatedById" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_comments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "post_comments_postId_status_createdAt_id_idx"
ON "post_comments"("postId", "status", "createdAt" ASC, "id" ASC);

CREATE INDEX IF NOT EXISTS "post_comments_authorId_idx" ON "post_comments"("authorId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'post_comments_postId_fkey') THEN
        ALTER TABLE "post_comments"
        ADD CONSTRAINT "post_comments_postId_fkey"
        FOREIGN KEY ("postId") REFERENCES "farmer_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'post_comments_authorId_fkey') THEN
        ALTER TABLE "post_comments"
        ADD CONSTRAINT "post_comments_authorId_fkey"
        FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'post_comments_content_chk') THEN
        ALTER TABLE "post_comments"
        ADD CONSTRAINT "post_comments_content_chk"
        CHECK (char_length(btrim("content")) BETWEEN 1 AND 1000);
    END IF;
END $$;

-- 7. Extend Review table additively
ALTER TABLE "reviews"
    ADD COLUMN IF NOT EXISTS "orderId" TEXT,
    ADD COLUMN IF NOT EXISTS "targetRole" "RatingTargetRole",
    ADD COLUMN IF NOT EXISTS "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN IF NOT EXISTS "moderationReason" TEXT,
    ADD COLUMN IF NOT EXISTS "moderatedById" TEXT,
    ADD COLUMN IF NOT EXISTS "moderatedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "reviews_orderId_idx" ON "reviews"("orderId");
CREATE INDEX IF NOT EXISTS "reviews_targetUserId_targetRole_status_createdAt_idx"
ON "reviews"("targetUserId", "targetRole", "status", "createdAt" DESC);

CREATE UNIQUE INDEX IF NOT EXISTS "reviews_unique_customer_order_target_idx"
ON "reviews"("reviewerId", "orderId", "targetUserId")
WHERE "orderId" IS NOT NULL AND "targetUserId" IS NOT NULL;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_orderId_fkey') THEN
        ALTER TABLE "reviews"
        ADD CONSTRAINT "reviews_orderId_fkey"
        FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_rating_range_chk') THEN
        ALTER TABLE "reviews"
        ADD CONSTRAINT "reviews_rating_range_chk"
        CHECK ("rating" >= 1 AND "rating" <= 5);
    END IF;
END $$;

-- Non-destructive backfill for historical reviews missing targetRole
UPDATE "reviews" r
SET "targetRole" = CASE
    WHEN u."role" = 'DELIVERY_WORKER' THEN 'DELIVERY_WORKER'::"RatingTargetRole"
    ELSE 'FARMER'::"RatingTargetRole"
END
FROM "users" u
WHERE r."targetRole" IS NULL
  AND r."targetUserId" = u."id";

UPDATE "reviews"
SET "targetRole" = 'FARMER'::"RatingTargetRole"
WHERE "targetRole" IS NULL AND "listingId" IS NOT NULL;

-- 8. Extend Report table additively & align default
ALTER TABLE "reports"
    ADD COLUMN IF NOT EXISTS "reportedPostId" TEXT,
    ADD COLUMN IF NOT EXISTS "reportedCommentId" TEXT,
    ADD COLUMN IF NOT EXISTS "targetType" "ReportTargetType" NOT NULL DEFAULT 'FARMER',
    ADD COLUMN IF NOT EXISTS "reasonCategory" "ReportReason" NOT NULL DEFAULT 'OTHER',
    ADD COLUMN IF NOT EXISTS "moderationAction" TEXT,
    ADD COLUMN IF NOT EXISTS "reviewedById" TEXT,
    ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);

ALTER TABLE "reports" ALTER COLUMN "status" SET DEFAULT 'PENDING'::"ReportStatus";

CREATE INDEX IF NOT EXISTS "reports_status_targetType_createdAt_idx"
ON "reports"("status", "targetType", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "reports_reporterId_createdAt_idx"
ON "reports"("reporterId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "reports_reportedPostId_idx" ON "reports"("reportedPostId");
CREATE INDEX IF NOT EXISTS "reports_reportedCommentId_idx" ON "reports"("reportedCommentId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reviewedById_fkey') THEN
        ALTER TABLE "reports"
        ADD CONSTRAINT "reports_reviewedById_fkey"
        FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_relatedOrderId_fkey') THEN
        ALTER TABLE "reports"
        ADD CONSTRAINT "reports_relatedOrderId_fkey"
        FOREIGN KEY ("relatedOrderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reportedPostId_fkey') THEN
        ALTER TABLE "reports"
        ADD CONSTRAINT "reports_reportedPostId_fkey"
        FOREIGN KEY ("reportedPostId") REFERENCES "farmer_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reportedCommentId_fkey') THEN
        ALTER TABLE "reports"
        ADD CONSTRAINT "reports_reportedCommentId_fkey"
        FOREIGN KEY ("reportedCommentId") REFERENCES "post_comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
