CREATE TYPE "PredictionStatus" AS ENUM ('pending', 'settled', 'cancelled');
CREATE TYPE "ChatModerationStatus" AS ENUM ('pending', 'approved', 'rejected', 'held');

ALTER TABLE "Prediction"
  ADD COLUMN "status" "PredictionStatus" NOT NULL DEFAULT 'pending';

ALTER TABLE "ChatMessage"
  ADD COLUMN "status" "ChatModerationStatus" NOT NULL DEFAULT 'pending',
  ADD COLUMN "moderationReason" TEXT,
  ADD COLUMN "moderatedAt" TIMESTAMPTZ(3),
  ADD COLUMN "moderatedBy" TEXT;

CREATE TABLE "ChatReport" (
  "id" UUID NOT NULL,
  "messageId" UUID NOT NULL,
  "reporterId" UUID NOT NULL,
  "reason" VARCHAR(240) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ChatRestriction" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT NOT NULL,
  CONSTRAINT "ChatRestriction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChatReport_messageId_reporterId_key"
  ON "ChatReport"("messageId", "reporterId");
CREATE INDEX "ChatReport_messageId_createdAt_idx"
  ON "ChatReport"("messageId", "createdAt");
CREATE INDEX "ChatRestriction_userId_expiresAt_idx"
  ON "ChatRestriction"("userId", "expiresAt");
CREATE INDEX "ChatMessage_matchId_status_createdAt_idx"
  ON "ChatMessage"("matchId", "status", "createdAt");

ALTER TABLE "ChatReport"
  ADD CONSTRAINT "ChatReport_messageId_fkey"
  FOREIGN KEY ("messageId") REFERENCES "ChatMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ChatReport_reporterId_fkey"
  FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ChatRestriction"
  ADD CONSTRAINT "ChatRestriction_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
