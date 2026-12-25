-- CreateTable
CREATE TABLE "document_assets" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "publicId" TEXT,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "ownerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_assets_filename_key" ON "document_assets"("filename");

-- CreateIndex
CREATE INDEX "document_assets_ownerId_idx" ON "document_assets"("ownerId");

-- AddForeignKey
ALTER TABLE "document_assets" ADD CONSTRAINT "document_assets_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
