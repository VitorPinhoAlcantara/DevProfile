-- CreateEnum
CREATE TYPE "CvApplicationStatus" AS ENUM ('DRAFT', 'SENT', 'INTERVIEW', 'REJECTED', 'APPROVED');

-- AlterTable
ALTER TABLE "SiteSettings" ALTER COLUMN "cvFont" SET DEFAULT 'SERIF';

UPDATE "SiteSettings" SET "cvFont" = 'SERIF';

-- CreateTable
CREATE TABLE "CvApplication" (
    "id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "jobUrl" TEXT,
    "description" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "status" "CvApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "document" JSONB NOT NULL,
    "linkId" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentPdf" BYTEA,
    "sentDocx" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CvApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CvApplication_linkId_key" ON "CvApplication"("linkId");

-- CreateIndex
CREATE INDEX "CvApplication_createdAt_idx" ON "CvApplication"("createdAt");

-- AddForeignKey
ALTER TABLE "CvApplication" ADD CONSTRAINT "CvApplication_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "ShortLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
