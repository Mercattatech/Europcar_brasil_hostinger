-- EUROPCAR SEO & GEO ENGINE — Migration aditiva e idempotente (não altera nem remove tabelas existentes)

CREATE TABLE IF NOT EXISTS "SeoSettings" (
    "id" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL DEFAULT 'https://europcar.com.br',
    "canonicalRedirectEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultTitleTemplate" TEXT NOT NULL DEFAULT '%s | Europcar Brasil',
    "defaultDescription" TEXT,
    "organizationJson" JSONB,
    "crawlerPolicyJson" JSONB,
    "llmsTxtEnabled" BOOLEAN NOT NULL DEFAULT true,
    "searchConsoleConfigJson" JSONB,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SeoPage" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'pt-BR',
    "category" TEXT NOT NULL DEFAULT 'commercial',
    "parentSlug" TEXT,
    "adminName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "h1" TEXT NOT NULL,
    "subtitle" TEXT,
    "content" TEXT NOT NULL,
    "heroImageUrl" TEXT,
    "heroImageAlt" TEXT,
    "metaTitle" TEXT NOT NULL,
    "metaDescription" TEXT NOT NULL,
    "canonicalUrl" TEXT,
    "ogTitle" TEXT,
    "ogDescription" TEXT,
    "ogImageUrl" TEXT,
    "indexable" BOOLEAN NOT NULL DEFAULT true,
    "follow" BOOLEAN NOT NULL DEFAULT true,
    "faqsJson" JSONB,
    "internalLinksJson" JSONB,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "bookingStationCode" TEXT,
    "bookingStationName" TEXT,
    "authorName" TEXT,
    "reviewerName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoPage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeoPage_locale_slug_key" ON "SeoPage"("locale", "slug");
CREATE INDEX IF NOT EXISTS "SeoPage_status_locale_idx" ON "SeoPage"("status", "locale");
CREATE INDEX IF NOT EXISTS "SeoPage_indexable_idx" ON "SeoPage"("indexable");

CREATE TABLE IF NOT EXISTS "SeoPageVersion" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "changeNote" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoPageVersion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeoPageVersion_pageId_revision_idx" ON "SeoPageVersion"("pageId", "revision");
DO $$ BEGIN
  ALTER TABLE "SeoPageVersion" ADD CONSTRAINT "SeoPageVersion_pageId_fkey"
    FOREIGN KEY ("pageId") REFERENCES "SeoPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "SeoDestination" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'pt-BR',
    "continent" TEXT NOT NULL DEFAULT 'América do Sul',
    "country" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'BR',
    "region" TEXT,
    "city" TEXT,
    "iataCode" TEXT,
    "stationCode" TEXT,
    "stationName" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "isInternational" BOOLEAN NOT NULL DEFAULT false,
    "commercialIntro" TEXT NOT NULL,
    "touristGuide" TEXT,
    "pickupInfo" TEXT,
    "returnInfo" TEXT,
    "documentationInfo" TEXT,
    "trafficRules" TEXT,
    "tollsInfo" TEXT,
    "parkingInfo" TEXT,
    "vehicleCategoriesJson" JSONB,
    "faqsJson" JSONB,
    "sourcesJson" JSONB,
    "heroImageUrl" TEXT,
    "metaTitle" TEXT NOT NULL,
    "metaDescription" TEXT NOT NULL,
    "canonicalUrl" TEXT,
    "indexable" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "reviewedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoDestination_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeoDestination_locale_slug_key" ON "SeoDestination"("locale", "slug");
CREATE INDEX IF NOT EXISTS "SeoDestination_status_isInternational_idx" ON "SeoDestination"("status", "isInternational");

CREATE TABLE IF NOT EXISTS "SeoStation" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'pt-BR',
    "stationCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT NOT NULL DEFAULT 'BR',
    "phone" TEXT NOT NULL,
    "openingHoursJson" JSONB,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "servicesJson" JSONB,
    "pickupInfo" TEXT,
    "returnInfo" TEXT,
    "parkingInfo" TEXT,
    "accessibilityInfo" TEXT,
    "gbpUrl" TEXT,
    "heroImageUrl" TEXT,
    "metaTitle" TEXT NOT NULL,
    "metaDescription" TEXT NOT NULL,
    "indexable" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "publishedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoStation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeoStation_locale_slug_key" ON "SeoStation"("locale", "slug");
CREATE INDEX IF NOT EXISTS "SeoStation_stationCode_idx" ON "SeoStation"("stationCode");
CREATE INDEX IF NOT EXISTS "SeoStation_status_idx" ON "SeoStation"("status");

CREATE TABLE IF NOT EXISTS "SeoArticle" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'pt-BR',
    "clusterSlug" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "directAnswer" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "tableDataJson" JSONB,
    "faqsJson" JSONB,
    "sourcesJson" JSONB,
    "relatedDestinationsJson" JSONB,
    "ctaLabel" TEXT,
    "ctaHref" TEXT,
    "authorName" TEXT,
    "reviewerName" TEXT,
    "metaTitle" TEXT NOT NULL,
    "metaDescription" TEXT NOT NULL,
    "canonicalUrl" TEXT,
    "indexable" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "reviewedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoArticle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeoArticle_locale_slug_key" ON "SeoArticle"("locale", "slug");
CREATE INDEX IF NOT EXISTS "SeoArticle_clusterSlug_status_idx" ON "SeoArticle"("clusterSlug", "status");

CREATE TABLE IF NOT EXISTS "SeoRedirect" (
    "id" TEXT NOT NULL,
    "sourcePath" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL DEFAULT 301,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoRedirect_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SeoRedirect_sourcePath_key" ON "SeoRedirect"("sourcePath");
CREATE INDEX IF NOT EXISTS "SeoRedirect_active_idx" ON "SeoRedirect"("active");

CREATE TABLE IF NOT EXISTS "SeoAudit" (
    "id" TEXT NOT NULL,
    "healthScore" INTEGER NOT NULL,
    "pagesScanned" INTEGER NOT NULL,
    "p0Count" INTEGER NOT NULL DEFAULT 0,
    "p1Count" INTEGER NOT NULL DEFAULT 0,
    "p2Count" INTEGER NOT NULL DEFAULT 0,
    "summaryJson" JSONB,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeoAudit_createdAt_idx" ON "SeoAudit"("createdAt");

CREATE TABLE IF NOT EXISTS "SeoAuditIssue" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "issueType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoAuditIssue_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeoAuditIssue_auditId_severity_idx" ON "SeoAuditIssue"("auditId", "severity");
CREATE INDEX IF NOT EXISTS "SeoAuditIssue_status_idx" ON "SeoAuditIssue"("status");
DO $$ BEGIN
  ALTER TABLE "SeoAuditIssue" ADD CONSTRAINT "SeoAuditIssue_auditId_fkey"
    FOREIGN KEY ("auditId") REFERENCES "SeoAudit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "SeoPerformanceSnapshot" (
    "id" TEXT NOT NULL,
    "propertyUrl" TEXT NOT NULL,
    "periodDays" INTEGER NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "ctr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgPosition" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "topQueriesJson" JSONB,
    "topPagesJson" JSONB,
    "byCountryJson" JSONB,
    "byDeviceJson" JSONB,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoPerformanceSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeoPerformanceSnapshot_propertyUrl_syncedAt_idx" ON "SeoPerformanceSnapshot"("propertyUrl", "syncedAt");

CREATE TABLE IF NOT EXISTS "SeoPublishLog" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "diffSummary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SeoPublishLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeoPublishLog_entityType_entityId_idx" ON "SeoPublishLog"("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "SeoPublishLog_createdAt_idx" ON "SeoPublishLog"("createdAt");
