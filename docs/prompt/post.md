# Implementation Specification: Farmer Social Activity, Customer Ratings, Reviews & Reporting System

## 1. Role and Objective

Act as a senior full-stack software engineer, software architect, database engineer, and application security specialist.

Your task is to analyze and implement a complete Farmer Social Activity and Reputation System within our existing AgriMarket application.

This feature introduces two interconnected capabilities:

1. Farmer activity publishing and social engagement.
2. Customer ratings, reviews, and reporting for farmers and delivery workers.

This is an extension of our existing agricultural marketplace, NOT a separate social media application.

Our primary objective is to increase marketplace transparency, farmer credibility, customer confidence, and accountability among marketplace participants.

Before implementing anything, inspect the existing codebase, architecture, database schema, authentication, authorization, farmer profiles, delivery worker profiles, order management, and admin functionality.

Reuse existing functionality wherever possible. Do not introduce duplicate services, components, API endpoints, or database entities when existing implementations can be extended appropriately.

Do not break existing marketplace workflows.

---

## 2. FEATURE ONE: FARMER ACTIVITY AND POST MANAGEMENT

### 2.1 Post Creation

Allow authenticated and approved farmers to publish daily agricultural activities.

Farmers should be able to share updates about:

- Land preparation.
- Planting and sowing.
- Irrigation.
- Fertilizer application.
- Crop management.
- Harvesting.
- Product preparation.
- Agricultural production progress.
- Other legitimate farming activities.

Support two post formats:

**A. Text-only post**

The farmer writes an activity description without uploading an image.

**B. Image post**

The farmer uploads one image illustrating their agricultural activity.

For V1, support one image per post rather than introducing unnecessary multi-image and video functionality.

The post creation interface must be mobile-friendly and simple enough for farmers with limited technical experience.

### 2.2 Post Publishing Workflow

Implement the following workflow:

1. Farmer opens the post creation interface.
2. Farmer selects text or image publishing.
3. Farmer provides the required content.
4. The frontend validates the content.
5. The image is uploaded to secure object storage when applicable.
6. The backend validates the request independently.
7. The system creates the post.
8. The post becomes visible on the farmer's profile.
9. The system displays a clear success or failure message.

Prevent empty posts, invalid image formats, oversized uploads, malicious files, and duplicate submissions.

Use secure image storage. Store image references and metadata in PostgreSQL, not image binary data.

### 2.3 Post Data Model

Design a reusable and scalable post model containing appropriate fields, including:

- id
- farmerId
- contentType (TEXT or IMAGE)
- textContent
- imageUrl
- status (ACTIVE, HIDDEN, DELETED, or MODERATED)
- createdAt
- updatedAt

Apply database constraints to prevent invalid combinations of content fields.

The post must always belong to an authenticated farmer.

### 2.4 Post Visibility and Profile Integration

This is an important requirement.

Every farmer's public profile must contain their published posts.

When a customer or another authorized visitor opens a farmer's profile, the system should display:

1. Farmer profile information.
2. Verification status.
3. Average customer rating and review count.
4. Existing marketplace information and product listings.
5. A dedicated Posts or Activity section.
6. The farmer's recent posts, ordered newest first.

The Posts section must be integrated into the existing farmer profile rather than implemented as an unrelated page.

Use an appropriate profile navigation structure, such as:

- Overview
- Products
- Posts
- Reviews
- About

Preserve existing profile functionality and navigation where possible.

### 2.5 Post Display

Each post must display:

- Farmer profile image.
- Farmer's display name.
- Farmer verification indicator.
- Relative publication time.
- Post text or image.
- Like count.
- Comment count.
- Like action.
- Comment action.
- Report action where applicable.

Use reusable components such as:

- PostCard
- PostHeader
- PostContent
- PostActions
- CommentSection
- CommentItem
- PostComposer

Avoid duplicating post rendering logic across different screens.

### 2.6 Post Ordering and Pagination

Display posts in reverse chronological order.

The newest post must appear first.

Implement cursor-based pagination instead of loading every post simultaneously.

Requirements:

- Initial page loads a limited number of posts.
- Additional posts load when the user scrolls or requests more.
- Prevent duplicate posts between pages.
- Avoid losing posts when new posts are published during pagination.
- Use appropriate database indexes.
- Support loading, empty, error, and retry states.

Do not implement algorithmic ranking in V1.

### 2.7 Post Editing and Deletion

Farmers can:

- Edit their own posts.
- Delete their own posts.
- View their previous posts.

Farmers must not modify or delete posts belonging to other farmers.

Use soft deletion or an appropriate moderation-aware deletion strategy so that related records and moderation history remain consistent.

---

## 3. FEATURE TWO: LIKES AND COMMENTS

### 3.1 Likes

Allow authenticated users to like and unlike farmer posts.

Business rules:

- One user can have only one active like per post.
- Liking an already-liked post must not create duplicate records.
- Clicking again removes the existing like.
- The like count updates correctly.
- The frontend should provide immediate feedback through optimistic updates, with rollback if the API request fails.
- Repeated requests and concurrent requests must not corrupt counts.

Use a unique database constraint on the combination of userId and postId.

Display the current viewer's like status when retrieving posts.

### 3.2 Comments

Allow authenticated users to comment on farmer posts.

Each comment should contain:

- id
- postId
- authorId
- content
- status
- createdAt
- updatedAt

Requirements:

- Display recent comments.
- Provide a View all comments action.
- Allow users to delete their own comments.
- Allow farmers to moderate comments on their own posts.
- Allow users to report inappropriate comments.
- Validate comment length and content.
- Prevent empty comments and spam submissions.
- Use pagination for comments.
- Preserve moderation history where appropriate.

For V1, implement simple comments without deeply nested discussion threads.

### 3.3 Engagement Notifications

Introduce notifications for meaningful post interactions.

Examples:

- Someone liked your post.
- Someone commented on your post.
- Someone replied to your comment, if reply functionality is implemented.

Prevent excessive duplicate notifications.

Reuse the existing notification infrastructure.

---

## 4. FEATURE THREE: CUSTOMER RATINGS AND REVIEWS

### 4.1 Rating Eligibility

Customers must only rate farmers and delivery workers who participated in their completed transactions.

The backend must verify:

- The authenticated user is the customer associated with the order.
- The order has reached the appropriate completed status.
- The farmer belongs to the order.
- The delivery worker was actually assigned to and completed the delivery.
- The target being rated participated in that transaction.
- The customer has not already submitted a rating for the same target and order.

Do not trust frontend eligibility checks.

Enforce these rules in the backend and database.

### 4.2 Farmer Rating

Customers can rate farmers after successful order completion.

Use a five-star rating system.

The rating form should allow:

- Overall star rating from 1 to 5.
- Optional written review.
- Submission confirmation.

The review should assess the farmer's overall transaction experience, including product quality, product accuracy, and communication.

### 4.3 Delivery Worker Rating

Customers can separately rate delivery workers after completed deliveries.

Use the same five-star rating scale.

The review can assess:

- Delivery reliability.
- Product handling.
- Communication.
- Professionalism.

Do not combine farmer and delivery worker ratings.

A farmer must never inherit a delivery worker's rating, and a delivery worker must never inherit a farmer's rating.

### 4.4 Rating Data Model

Design a reusable rating model with appropriate fields:

- id
- customerId
- orderId
- targetUserId
- targetRole (FARMER or DELIVERY_WORKER)
- rating (1-5)
- review
- status (PUBLISHED, HIDDEN, or MODERATED)
- createdAt
- updatedAt

Enforce appropriate unique constraints so one customer cannot submit multiple ratings for the same target within the same order.

Ensure that the target role and order relationship are validated against actual database records.

Allow customers to edit their rating within a clearly defined period if supported by the existing business rules.

Prevent ratings from being created for cancelled or incomplete orders.

### 4.5 Rating Calculation

Calculate the average rating separately for each farmer and delivery worker.

Formula:

Average Rating = Sum of Published Rating Values / Number of Published Ratings

Example:

A farmer receives:
- 5 stars
- 4 stars
- 5 stars
- 4 stars
- 5 stars

Average = 4.6 / 5.

Display the following information on relevant profiles:

- Average rating.
- Total number of published reviews.
- Five-star distribution.
- Four-star distribution.
- Three-star distribution.
- Two-star distribution.
- One-star distribution.
- Recent written reviews.

Do not display misleading ratings when there are no reviews. Display "No ratings yet" instead of automatically assigning five stars.

Use an efficient aggregation strategy and appropriate indexes. Do not calculate all reviews repeatedly through expensive unoptimized queries.

If rating aggregates are cached or stored, ensure they remain consistent when ratings are created, updated, hidden, or deleted.

### 4.6 Rating Display Locations

**Farmer profile:**

Display the farmer's average rating, number of reviews, distribution, and recent reviews.

**Delivery worker profile:**

Display the delivery worker's average rating, number of reviews, distribution, and recent reviews.

**Other relevant locations:**

Where existing interfaces display farmer or delivery worker identity, show a consistent rating summary when appropriate.

The same underlying rating calculation must be reused everywhere.

Never hardcode or independently calculate ratings in different frontend components.

---

## 5. FEATURE FOUR: CUSTOMER REPORTING SYSTEM

Customers must be able to report farmers and delivery workers.

Reporting is a separate function from rating.

A customer may have a negative experience and report an account without publishing a public review.

### 5.1 Report Targets

Support reporting:

- Farmer accounts.
- Delivery worker accounts.
- Farmer posts.
- Post comments.

### 5.2 Report Reasons

Provide structured reporting reasons, such as:

- Fraud or suspicious activity.
- Misleading information.
- Unprofessional behavior.
- Harassment or abusive communication.
- Fake or misleading agricultural products.
- Delivery misconduct.
- Inappropriate content.
- Other.

Allow an optional explanation.

### 5.3 Reporting Workflow

1. Customer selects Report.
2. The system opens a report form.
3. Customer selects a reason.
4. Customer optionally provides additional information.
5. Customer submits the report.
6. Backend validates and stores it.
7. Admin receives a moderation notification.
8. Admin reviews the report.
9. Admin takes an appropriate action.
10. The report status is updated.

Use report statuses such as:

- PENDING
- UNDER_REVIEW
- RESOLVED
- DISMISSED

### 5.4 Report Privacy and Security

- Reports must never appear publicly on farmer or delivery worker profiles.
- The reported person must not receive the reporter's identity.
- Prevent duplicate report spam through appropriate validation and rate limits.
- Keep an auditable record of moderation actions.
- Do not automatically suspend an account merely because a report was submitted.
- Do not automatically reduce ratings because someone was reported.
- Only authorized administrators can review private report information.

---

## 6. FEATURE FIVE: ADMIN MODERATION

Integrate the reporting and moderation functionality into the existing admin dashboard.

Do not create a separate admin application.

Admin must be able to:

- View submitted reports.
- Filter reports by target type, reason, date, and status.
- Open the reported farmer, delivery worker, post, or comment.
- Review the report explanation.
- Investigate the relevant order or activity when appropriate.
- Change report status.
- Dismiss invalid reports.
- Hide or remove inappropriate posts.
- Moderate inappropriate comments.
- Apply account restrictions when justified.
- Suspend accounts according to existing administrative policies.
- Record moderation decisions and reasons.
- View moderation history.

All administrative actions must be protected by backend authorization and recorded in an audit log.

---

## 7. FRONTEND IMPLEMENTATION

Implement the feature using our existing frontend architecture and component conventions.

Create reusable, maintainable components.

Expected components include:

- FarmerPostComposer
- FarmerPostCard
- FarmerPostList
- FarmerPostActions
- FarmerCommentSection
- FarmerCommentForm
- RatingSummary
- RatingDistribution
- RatingReviewList
- RatingSubmissionForm
- ReportDialog
- ReportReasonSelector
- AdminReportManagement

Adapt the component names to existing naming conventions.

### UX Requirements

The implementation must be:

- Mobile-first.
- Responsive across smartphones, tablets, and desktops.
- Easy to use for farmers with limited technical experience.
- Consistent with our existing AgriMarket design system.
- Accessible through keyboard and screen readers.
- Clear about loading, success, validation, and failure states.

Provide understandable English error messages.

Examples:

- "Your post was published successfully."
- "Unable to upload the image. Please try again."
- "You have already rated this farmer for this order."
- "You can rate this delivery worker after your order is completed."
- "Your report has been submitted successfully."
- "No posts have been published yet."

Do not expose raw database errors, stack traces, internal API messages, or sensitive technical information.

---

## 8. BACKEND AND API IMPLEMENTATION

Implement the functionality using our existing backend architecture.

Organize business logic into reusable services with clear separation of responsibilities.

Expected service responsibilities:

- PostService
- PostLikeService
- PostCommentService
- RatingService
- RatingAggregationService
- ReportService
- ModerationService
- NotificationService

These are logical responsibilities, not instructions to create unnecessary files or duplicate existing services.

Create or extend the necessary API endpoints for:

- Creating posts.
- Updating posts.
- Deleting posts.
- Retrieving farmer posts.
- Retrieving post details.
- Liking and unliking posts.
- Creating comments.
- Retrieving comments.
- Deleting comments.
- Submitting farmer ratings.
- Submitting delivery worker ratings.
- Retrieving farmer ratings.
- Retrieving delivery worker ratings.
- Submitting reports.
- Retrieving administrative reports.
- Processing moderation actions.

Follow existing API conventions and authentication mechanisms.

Validate requests on the server.

Use database transactions for operations requiring multiple related database changes.

Implement consistent error handling, authorization, input validation, pagination, and appropriate rate limiting.

---

## 9. DATABASE AND PERFORMANCE

Inspect the current Prisma schema before making changes.

Extend the existing schema rather than replacing unrelated models.

Create appropriate relations and indexes for:

- Farmer posts.
- Post likes.
- Post comments.
- Customer ratings.
- Reports.
- Moderation records.

Important database constraints:

- Unique user-post like relationship.
- Unique customer-order-target rating relationship.
- Valid rating values between 1 and 5.
- Valid post content type and content fields.
- Valid target relationships.

Use database migrations.

Do not reset or destroy existing production data.

Performance requirements:

- Use cursor-based pagination.
- Avoid N+1 database queries.
- Select only necessary fields.
- Optimize profile post retrieval.
- Lazy-load images.
- Use image resizing and compression where appropriate.
- Avoid loading all comments or ratings simultaneously.
- Avoid unnecessary repeated API requests.
- Use caching only where invalidation can be handled correctly.

Keep the architecture scalable for future functionality such as farmer followers, agricultural communities, multiple image posts, and advanced activity feeds.

Do not implement these future features unless they are already part of the existing application.

---

## 10. SECURITY REQUIREMENTS

Perform security checks across the entire feature.

At minimum:

- Enforce authentication.
- Enforce role-based authorization.
- Verify resource ownership.
- Prevent IDOR vulnerabilities.
- Prevent unauthorized rating submissions.
- Prevent duplicate likes and ratings.
- Validate and sanitize user-generated content.
- Secure image uploads.
- Prevent malicious file uploads.
- Apply rate limits to posts, comments, likes, and reports.
- Prevent mass-assignment vulnerabilities.
- Protect administrative endpoints.
- Prevent unauthorized access to private reports.
- Avoid leaking personal or sensitive user information.
- Ensure deleted or moderated content is not exposed through public APIs.

Never rely on frontend role checks as the security boundary.

---

## 11. TESTING AND ACCEPTANCE CRITERIA

Implement unit, integration, and end-to-end tests using the existing testing framework.

Test the following scenarios.

### Farmer Posts

- Approved farmer creates a text post.
- Approved farmer creates an image post.
- Unapproved user attempts to publish.
- Customer opens a farmer profile and sees recent posts.
- Newest post appears first.
- Farmer edits their own post.
- Farmer deletes their own post.
- Farmer attempts to modify another farmer's post.
- Deleted or moderated posts do not appear publicly.
- Pagination does not produce duplicate posts.

### Likes and Comments

- Customer likes a post.
- Customer removes a like.
- Duplicate like requests do not create duplicate records.
- Customer comments on a post.
- Unauthorized users cannot delete other people's comments.
- Farmer moderates a comment on their own post.
- Inappropriate comments can be reported.

### Ratings

- Customer rates a farmer after a completed order.
- Customer rates a delivery worker after a completed delivery.
- Farmer and delivery ratings are calculated separately.
- A customer cannot rate an unrelated farmer.
- A customer cannot rate an unrelated delivery worker.
- A customer cannot rate an incomplete or cancelled order.
- Duplicate ratings are rejected.
- Rating averages and review counts remain correct after updates and moderation.
- Profiles show "No ratings yet" when appropriate.

### Reporting

- Customer reports a farmer.
- Customer reports a delivery worker.
- Customer reports a post.
- Customer reports a comment.
- Admin receives and reviews the report.
- Admin dismisses an invalid report.
- Admin takes an appropriate moderation action.
- Unauthorized users cannot access private reports.

### Regression Testing

Verify that the implementation does not break:

- Farmer registration and verification.
- Buyer registration and browsing.
- Product listings and inventory.
- Order creation and management.
- Delivery worker assignment.
- Delivery completion.
- Customer notifications.
- Existing farmer and delivery worker dashboards.
- Existing profile functionality.

---

## 12. IMPLEMENTATION PROCESS

Do not start coding immediately.

Follow this implementation process:

**PHASE 1: CODEBASE ANALYSIS**

Inspect existing architecture, frontend components, database models, authentication, authorization, profiles, orders, delivery, notifications, and admin functionality.

Identify what can be reused and what must be extended.

**PHASE 2: TECHNICAL IMPLEMENTATION PLAN**

Prepare a detailed implementation plan containing:

- Existing components and services to reuse.
- Required database changes.
- New components and services.
- API endpoint changes.
- Authorization rules.
- Business logic.
- Security considerations.
- Migration strategy.
- Testing strategy.
- Potential risks and dependencies.

Identify any existing functionality that conflicts with these requirements.

Do not implement until the plan is presented and approved.

**PHASE 3: IMPLEMENTATION**

After approval, implement incrementally.

Complete one functional area at a time.

Keep frontend, backend, database, and API contracts synchronized.

Do not use mock data, placeholder APIs, hardcoded ratings, or fake engagement counts.

All functionality must use real persisted database records.

**PHASE 4: TESTING AND VALIDATION**

Run migrations, linting, type checking, tests, and production builds.

Test the entire workflow using actual database records and different user roles.

Fix errors rather than hiding them.

**PHASE 5: FINAL AUDIT**

Compare the completed implementation against every requirement in this specification.

Provide a final report containing:

- Implemented functionality.
- Files created or modified.
- Database changes.
- API endpoints added or modified.
- Security measures.
- Tests executed and their results.
- Outstanding issues.
- Any requirements that remain incomplete.

Do not claim full implementation if any acceptance criterion remains unverified.

## FINAL ENGINEERING PRINCIPLE

Build this as a production-quality marketplace feature, not a demonstration or academic prototype.

Prioritize maintainability, security, data integrity, performance, mobile usability, and consistent business logic.

Reuse existing architecture, keep components small and reusable, avoid duplicated logic, and ensure that all interactions work across the frontend, backend, and database.

The final implementation must feel like a natural and reliable part of AgriMarket.