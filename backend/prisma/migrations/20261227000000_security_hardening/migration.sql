CREATE TABLE "SecurityThrottle" (
  "key" VARCHAR(256) NOT NULL,
  "count" INTEGER NOT NULL,
  "resetAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "SecurityThrottle_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "SecurityThrottle_resetAt_idx" ON "SecurityThrottle"("resetAt");

CREATE TABLE "JWTRevocation" (
  "jti" VARCHAR(64) NOT NULL,
  "userId" UUID NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JWTRevocation_pkey" PRIMARY KEY ("jti")
);
CREATE INDEX "JWTRevocation_userId_expiresAt_idx" ON "JWTRevocation"("userId", "expiresAt");
CREATE INDEX "JWTRevocation_expiresAt_idx" ON "JWTRevocation"("expiresAt");
