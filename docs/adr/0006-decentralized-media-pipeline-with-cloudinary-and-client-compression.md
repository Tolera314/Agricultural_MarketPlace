# ADR-006: Decentralized Media Pipeline with Client-Side Canvas Pre-Compression and Cloudinary CDN Offloading

- **ADR Identification Number:** ADR-006
- **Title:** Decentralized Media Pipeline with Client-Side Canvas Pre-Compression and Cloudinary CDN Offloading
- **Status:** Accepted (Implemented - Supersedes Local Disk Uploads)
- **Date:** 2026-10-26
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
Agricultural listings require vivid product photography to convey quality grade, freshness, and packaging. In addition, farmer KYC onboarding requires uploading national ID cards and land ownership certificates. In Ethiopia, rural producers upload photos using low-cost smartphones over constrained 3G/4G cellular connections characterized by low uplink bandwidth, high latency, and metering costs. Concurrently, hosting backend media on ephemeral cloud containers (e.g. Render web services) causes file loss upon container restarts.

## 2. Problem
How can the platform handle high-volume image uploads from bandwidth-constrained mobile devices while eliminating ephemeral server disk exhaustion and ensuring fast image delivery across the marketplace?

## 3. Decision Drivers
- High upload failure rates on rural mobile networks when uploading multi-megabyte camera photos.
- Ephemeral server filesystem on cloud deployment platforms: files stored in local `backend/uploads/` vanish upon redeployment.
- Need for responsive image delivery (thumbnails, webp conversion, bandwidth optimization) for buyers.
- Security: Preventing malicious file uploads (executables, shell scripts).

## 4. Quality Attributes
- **Performance Efficiency (ISO/IEC 25010):** Rapid upload completion times, optimized asset delivery.
- **Reliability:** Persistent media storage across container redeployments and server restarts.
- **Cost & Operability:** Zero maintenance of dedicated object storage clusters; bandwidth conservation.

## 5. Alternatives Considered
1. **Local Filesystem Storage with Multer:** Storing files directly in `backend/uploads/` and serving statically via Express (`express.static`).
2. **Self-Managed AWS S3 / MinIO Object Storage:** Storing raw images in S3 buckets with an image-processing Lambda service.
3. **Decentralized Pipeline with Client Compression + Cloudinary CDN (Selected):** Client-side HTML5 Canvas pre-compression reducing payload size by 75-85% prior to transmission; backend ingestion via Multer memory storage; streaming directly to Cloudinary CDN with automatic format optimization (`f_auto`, `q_auto`), secure HTTPS URL generation, and automatic local-to-cloud migration.

## 6. Advantages and Disadvantages of Alternatives
- **Local Filesystem Storage:**
  - *Pros:* Simple local implementation.
  - *Cons:* Completely unviable in cloud containers (storage wiped on container restart), exhausts disk space, no CDN edge caching.
- **Self-Managed AWS S3 + Lambda:**
  - *Pros:* Enterprise scalability, full infrastructure ownership.
  - *Cons:* High infrastructure setup complexity, ongoing AWS billing, requires managing custom image resizing functions.
- **Client Compression + Cloudinary CDN:**
  - *Pros:* Massive bandwidth savings (reduces a 4MB smartphone photo to ~300KB before cellular transmission); zero local disk usage; automatic CDN distribution; automated generation of optimized WebP formats.
  - *Cons:* Dependency on external SaaS API; requires API key and secret management (`CLOUDINARY_URL`).

## 7. Selected Decision
We selected the **Client-Side Canvas Pre-Compression + Cloudinary CDN Pipeline**. The frontend compresses images before dispatch using `imageCompressor.ts`; the backend streams the payload to Cloudinary via `cloudinary.service.ts`; images already stored in legacy local storage are migrated using `migrate-to-cloudinary.ts`.

## 8. Decision Justification
Client-side compression directly solves the rural connectivity barrier, dramatically reducing upload timeout failures. Offloading storage to Cloudinary provides persistent, globally distributed CDN delivery while keeping the backend lightweight and stateless.

## 9. Positive Consequences
- Up to 85% reduction in mobile network data consumption for farmers.
- Permanent media persistence across server deployments and restarts.
- Global CDN caching delivers rapid catalog image loading for buyers.

## 10. Negative Consequences and Trade-offs
- Client device CPU utilization briefly spikes during canvas compression.
- Requires Cloudinary credentials in `.env`; fallback to local storage occurs only if credentials are unset in local test environments.

## 11. Implementation Status
Fully implemented.
- Frontend Compressor: `frontend/src/lib/imageCompressor.ts`
- Backend Service: `backend/src/services/cloudinary.service.ts`
- Migration Script: `backend/src/scripts/migrate-to-cloudinary.ts`
- Verification Suite: `backend/src/tests/cloudinary.test.ts`

## 12. Supporting Evidence
- `frontend/src/lib/imageCompressor.ts`: Canvas resizing and JPEG compression logic.
- `backend/src/services/cloudinary.service.ts`: `uploadImageStream` and `deleteImage` methods.
- `backend/src/tests/cloudinary.test.ts`: Integration test verifying successful media uploading and secure URL persistence.

## 13. Related Components and Requirements
- Components: FarmerOnboardingForm, MyProductsContent, WorkerProofOfDeliveryModal, CloudinaryService.
- Requirements: AgriMarket Software Requirements Specification (SRS §4.3 & §6.3: Product image upload, KYC verification document ingestion, Proof-of-Delivery photo capture).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-008: Role-Based Access Control and Administrative Onboarding Verification
- ADR-010: Progressive Web Application Client Architecture
