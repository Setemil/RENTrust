-- CreateEnum
CREATE TYPE "OfficerApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "InspectionStatus" AS ENUM ('REQUESTED', 'ASSIGNED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "InspectionOutcome" AS ENUM ('MATCHES_LISTING', 'MINOR_ISSUES', 'DOES_NOT_MATCH');

-- CreateTable
CREATE TABLE "officer_applications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "areas" JSONB NOT NULL,
    "experience" TEXT NOT NULL,
    "availability" TEXT NOT NULL,
    "status" "OfficerApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "officer_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" UUID NOT NULL,
    "interest_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "officer_id" UUID,
    "status" "InspectionStatus" NOT NULL DEFAULT 'REQUESTED',
    "slots" JSONB NOT NULL,
    "scheduled_for" TIMESTAMPTZ(3),
    "check_in_lat" DOUBLE PRECISION,
    "check_in_lng" DOUBLE PRECISION,
    "check_in_accuracy_m" INTEGER,
    "check_in_distance_m" INTEGER,
    "checked_in_at" TIMESTAMPTZ(3),
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "outcome" "InspectionOutcome",
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_status_history" (
    "id" UUID NOT NULL,
    "seq" BIGSERIAL NOT NULL,
    "inspection_id" UUID NOT NULL,
    "from_status" "InspectionStatus",
    "to_status" "InspectionStatus" NOT NULL,
    "actor_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "officer_applications_user_id_idx" ON "officer_applications"("user_id");

-- CreateIndex
CREATE INDEX "officer_applications_status_idx" ON "officer_applications"("status");

-- CreateIndex
CREATE INDEX "inspections_interest_id_idx" ON "inspections"("interest_id");

-- CreateIndex
CREATE INDEX "inspections_officer_id_idx" ON "inspections"("officer_id");

-- CreateIndex
CREATE INDEX "inspections_status_idx" ON "inspections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_status_history_seq_key" ON "inspection_status_history"("seq");

-- CreateIndex
CREATE INDEX "inspection_status_history_inspection_id_created_at_idx" ON "inspection_status_history"("inspection_id", "created_at");

-- AddForeignKey
ALTER TABLE "officer_applications" ADD CONSTRAINT "officer_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "officer_applications" ADD CONSTRAINT "officer_applications_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_interest_id_fkey" FOREIGN KEY ("interest_id") REFERENCES "interests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_officer_id_fkey" FOREIGN KEY ("officer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_status_history" ADD CONSTRAINT "inspection_status_history_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_status_history" ADD CONSTRAINT "inspection_status_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
