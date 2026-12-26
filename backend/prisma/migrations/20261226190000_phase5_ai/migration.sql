-- Add AI metadata to existing commentary without changing delivery rows.
ALTER TABLE "Commentary"
  ADD COLUMN "aiEnhanced" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "aiProvider" TEXT,
  ADD COLUMN "aiModel" TEXT;

CREATE TYPE "AIConversationRole" AS ENUM ('user', 'assistant');

CREATE TABLE "AIConversation" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "matchId" TEXT NOT NULL,
  "runId" BIGINT NOT NULL,
  "revision" INTEGER NOT NULL,
  "role" "AIConversationRole" NOT NULL,
  "text" VARCHAR(4000) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AIInsight" (
  "id" UUID NOT NULL,
  "matchId" TEXT NOT NULL,
  "runId" BIGINT NOT NULL,
  "revision" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "provider" TEXT,
  "model" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AIInsight_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AIConversation_userId_matchId_createdAt_idx"
  ON "AIConversation"("userId", "matchId", "createdAt");
CREATE INDEX "AIConversation_matchId_runId_revision_idx"
  ON "AIConversation"("matchId", "runId", "revision");
CREATE UNIQUE INDEX "AIInsight_matchId_runId_revision_kind_key"
  ON "AIInsight"("matchId", "runId", "revision", "kind");
CREATE INDEX "AIInsight_matchId_runId_revision_idx"
  ON "AIInsight"("matchId", "runId", "revision");

ALTER TABLE "AIConversation"
  ADD CONSTRAINT "AIConversation_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
