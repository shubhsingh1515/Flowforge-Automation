-- Phase 28 Enhancements: Non-destructive additive schema updates for Customer Experience Intelligence & VoC

ALTER TABLE "customer_feedback_records"
  ADD COLUMN IF NOT EXISTS "sentiment" TEXT,
  ADD COLUMN IF NOT EXISTS "rating" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "assignedOwnerId" TEXT,
  ADD COLUMN IF NOT EXISTS "relatedProduct" TEXT,
  ADD COLUMN IF NOT EXISTS "relatedService" TEXT,
  ADD COLUMN IF NOT EXISTS "relatedContractId" TEXT,
  ADD COLUMN IF NOT EXISTS "relatedRenewalId" TEXT;

ALTER TABLE "customer_survey_deliveries"
  ADD COLUMN IF NOT EXISTS "allowMultipleResponses" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "responseCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "revokedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "revokeReason" TEXT;

ALTER TABLE "customer_feedback_classifications"
  ADD COLUMN IF NOT EXISTS "modelVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "correctionHistory" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "customer_experience_issues"
  ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN IF NOT EXISTS "affectedAccountIds" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "affectedSegments" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "firstDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "lastObservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "relatedWorkflowId" TEXT,
  ADD COLUMN IF NOT EXISTS "relatedIntegrationId" TEXT,
  ADD COLUMN IF NOT EXISTS "verifiedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);

ALTER TABLE "customer_experience_action_plans"
  ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN IF NOT EXISTS "milestones" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  ADD COLUMN IF NOT EXISTS "approvedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "outcomeVerification" JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS "customer_experience_action_plans_workspaceId_idempotencyKey_key"
  ON "customer_experience_action_plans"("workspaceId", "idempotencyKey");

ALTER TABLE "customer_experience_metric_evaluations"
  ADD COLUMN IF NOT EXISTS "sourceCoverage" JSONB NOT NULL DEFAULT '{}';
