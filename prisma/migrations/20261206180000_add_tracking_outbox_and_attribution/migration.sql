-- Outbox transacional de eventos de tracking (Meta CAPI / GA4 / Browser) e atribuição LGPD
CREATE TABLE IF NOT EXISTS "TrackingEventOutbox" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "skipReason" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "transactionId" TEXT,
    "journeyId" TEXT,
    "resNumber" TEXT,
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "valueBRL" DOUBLE PRECISION,
    "currency" TEXT DEFAULT 'BRL',
    "payloadJson" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3),
    "lastError" TEXT,
    "responseStatus" INTEGER,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrackingEventOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TrackingEventOutbox_dedupeKey_key" ON "TrackingEventOutbox"("dedupeKey");
CREATE INDEX IF NOT EXISTS "TrackingEventOutbox_status_nextRetryAt_idx" ON "TrackingEventOutbox"("status", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "TrackingEventOutbox_eventName_idx" ON "TrackingEventOutbox"("eventName");
CREATE INDEX IF NOT EXISTS "TrackingEventOutbox_resNumber_idx" ON "TrackingEventOutbox"("resNumber");
CREATE INDEX IF NOT EXISTS "TrackingEventOutbox_createdAt_idx" ON "TrackingEventOutbox"("createdAt");

CREATE TABLE IF NOT EXISTS "TrackingAttribution" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "journeyId" TEXT,
    "merchantOrderId" TEXT,
    "resNumber" TEXT,
    "firstTouch" JSONB,
    "lastTouch" JSONB,
    "fbp" TEXT,
    "fbc" TEXT,
    "gaClientId" TEXT,
    "consentSnapshot" JSONB,
    "deviceType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrackingAttribution_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TrackingAttribution_sessionId_key" ON "TrackingAttribution"("sessionId");
CREATE INDEX IF NOT EXISTS "TrackingAttribution_resNumber_idx" ON "TrackingAttribution"("resNumber");
CREATE INDEX IF NOT EXISTS "TrackingAttribution_merchantOrderId_idx" ON "TrackingAttribution"("merchantOrderId");
CREATE INDEX IF NOT EXISTS "TrackingAttribution_journeyId_idx" ON "TrackingAttribution"("journeyId");
