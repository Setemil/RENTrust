-- CreateEnum
CREATE TYPE "FilePurpose" AS ENUM ('PROPERTY_EVIDENCE', 'INSPECTION_PHOTO');

-- CreateTable
CREATE TABLE "private_files" (
    "id" UUID NOT NULL,
    "purpose" "FilePurpose" NOT NULL,
    "subject_id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "public_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "private_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "private_files_public_id_key" ON "private_files"("public_id");

-- CreateIndex
CREATE INDEX "private_files_purpose_subject_id_idx" ON "private_files"("purpose", "subject_id");

-- AddForeignKey
ALTER TABLE "private_files" ADD CONSTRAINT "private_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
