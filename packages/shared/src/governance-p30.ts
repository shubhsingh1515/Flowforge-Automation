import { z } from "zod";

export const POLICY_CATEGORIES = [
  "WORKFLOW_SECURITY",
  "CONNECTOR_RESTRICTIONS",
  "DATA_GOVERNANCE",
  "CREDENTIAL_GOVERNANCE",
  "DEPLOYMENT_GOVERNANCE",
  "PRODUCTION_EXECUTION",
  "APPROVAL_REQUIREMENTS",
  "AI_WORKFLOW_GOVERNANCE",
  "COST_USAGE_GOVERNANCE",
  "RELIABILITY_REQUIREMENTS",
  "COMPLIANCE_REQUIREMENTS",
  "RETENTION_DATA_HANDLING",
] as const;

export const POLICY_SCOPE_TYPES = [
  "WORKSPACE",
  "ORGANIZATION",
  "ENVIRONMENT",
  "TEAM",
  "WORKFLOW",
  "CONNECTOR",
] as const;

export const POLICY_ENFORCEMENT_MODES = ["MANDATORY", "ADVISORY"] as const;

export const POLICY_DECISIONS = [
  "ALLOW",
  "DENY",
  "REQUIRE_APPROVAL",
  "REQUIRE_REVIEW",
  "WARN",
  "RESTRICTED",
] as const;

export type PolicyDecision = (typeof POLICY_DECISIONS)[number];

export const POLICY_LIFECYCLE_STATUSES = ["DRAFT", "ACTIVE", "DISABLED", "RETIRED"] as const;

export const POLICY_ACTIONS = [
  "WORKFLOW_CREATE",
  "WORKFLOW_UPDATE",
  "WORKFLOW_VERSION_CREATE",
  "WORKFLOW_SHARE",
  "WORKFLOW_ACTIVATE",
  "WORKFLOW_PUBLISH",
  "DEPLOYMENT_REQUEST",
  "PRODUCTION_PROMOTE",
  "MANUAL_EXECUTE",
  "SCHEDULED_EXECUTE",
  "WEBHOOK_EXECUTE",
  "API_EXECUTE",
  "WORKER_EXECUTE",
  "OWNERSHIP_TRANSFER",
  "WORKFLOW_ARCHIVE",
  "AI_WORKFLOW_CHANGE",
] as const;

export type PolicyAction = (typeof POLICY_ACTIONS)[number];

export const APPROVED_POLICY_ATTRIBUTES = [
  "workflowOwner",
  "workflowTags",
  "workflowCriticality",
  "riskLevel",
  "environmentType",
  "environmentName",
  "workflowVersion",
  "connectorTypes",
  "hasUncertifiedConnector",
  "hasDeprecatedConnector",
  "credentialScopes",
  "dataClassification",
  "executionFrequencyPerDay",
  "estimatedCostUsd",
  "approvalStatus",
  "actorRole",
  "teamIds",
  "region",
  "crossRegionTransfer",
  "aiGenerated",
  "legalHold",
  "requireHttpsWebhooks",
  "status",
] as const;

export type ApprovedPolicyAttribute = (typeof APPROVED_POLICY_ATTRIBUTES)[number];

export const POLICY_OPERATORS = [
  "EQUALS",
  "NOT_EQUALS",
  "IN",
  "NOT_IN",
  "GREATER_THAN",
  "LESS_THAN",
  "EXISTS",
  "MATCHES",
] as const;

export type PolicyOperator = (typeof POLICY_OPERATORS)[number];

export const POLICY_MAX_AST_DEPTH = 5;
export const POLICY_MAX_AST_NODES = 40;
export const SAFE_REGEX_MAX_LENGTH = 120;

export interface PolicyConditionLeaf {
  type: "CONDITION";
  field: ApprovedPolicyAttribute;
  operator: PolicyOperator;
  value?: string | number | boolean | (string | number | boolean)[];
}

export interface PolicyConditionGroup {
  type: "AND" | "OR" | "NOT";
  children: PolicyRuleNode[];
}

export type PolicyRuleNode = PolicyConditionLeaf | PolicyConditionGroup;

export const PolicyConditionLeafSchema = z.object({
  type: z.literal("CONDITION"),
  field: z.enum(APPROVED_POLICY_ATTRIBUTES),
  operator: z.enum(POLICY_OPERATORS),
  value: z
    .union([
      z.string().max(500),
      z.number(),
      z.boolean(),
      z.array(z.union([z.string().max(250), z.number(), z.boolean()])).max(50),
    ])
    .optional(),
});

export const PolicyRuleNodeSchema: z.ZodType<PolicyRuleNode> = z.lazy(() =>
  z.union([
    PolicyConditionLeafSchema,
    z.object({
      type: z.enum(["AND", "OR", "NOT"]),
      children: z.array(PolicyRuleNodeSchema).min(1).max(20),
    }),
  ])
);

/**
 * Deterministic safe regex validator to block ReDoS patterns before rule storage or evaluation.
 */
export function isSafeMatchPattern(pattern: string): { valid: boolean; reason?: string } {
  if (!pattern || pattern.length > SAFE_REGEX_MAX_LENGTH) {
    return { valid: false, reason: `Pattern exceeds max length of ${SAFE_REGEX_MAX_LENGTH} characters.` };
  }
  // Reject nested quantifiers / catastrophic backtracking constructs
  if (/(\([^)]*[+*?][^)]*\)[+*?]|\+\+|\*\*|\{\d+,\d*\}\s*\{)/.test(pattern)) {
    return { valid: false, reason: "Unsafe nested quantifier pattern detected." };
  }
  try {
    new RegExp(pattern, "i");
    return { valid: true };
  } catch (err: any) {
    return { valid: false, reason: `Invalid regular expression: ${err?.message || "syntax error"}` };
  }
}

export function validatePolicyRuleAst(
  node: PolicyRuleNode
): { valid: boolean; errors: string[]; nodeCount: number; maxDepth: number } {
  const errors: string[] = [];
  let nodeCount = 0;
  let maxDepth = 0;

  function walk(curr: PolicyRuleNode, depth: number) {
    nodeCount += 1;
    if (depth > maxDepth) maxDepth = depth;
    if (depth > POLICY_MAX_AST_DEPTH) {
      errors.push(`Rule AST exceeds max nesting depth of ${POLICY_MAX_AST_DEPTH}.`);
      return;
    }
    if (nodeCount > POLICY_MAX_AST_NODES) {
      errors.push(`Rule AST exceeds max clause count of ${POLICY_MAX_AST_NODES}.`);
      return;
    }

    if (curr.type === "CONDITION") {
      if (!(APPROVED_POLICY_ATTRIBUTES as readonly string[]).includes(curr.field)) {
        errors.push(`Attribute '${curr.field}' is not in the approved policy attribute list.`);
      }
      if (!(POLICY_OPERATORS as readonly string[]).includes(curr.operator)) {
        errors.push(`Operator '${curr.operator}' is not supported.`);
      }
      if (curr.operator === "MATCHES") {
        if (typeof curr.value !== "string") {
          errors.push(`Operator MATCHES on '${curr.field}' requires a string pattern value.`);
        } else {
          const safe = isSafeMatchPattern(curr.value);
          if (!safe.valid) {
            errors.push(`Pattern on '${curr.field}' rejected: ${safe.reason}`);
          }
        }
      }
      if ((curr.operator === "IN" || curr.operator === "NOT_IN") && !Array.isArray(curr.value)) {
        errors.push(`Operator ${curr.operator} on '${curr.field}' requires an array value.`);
      }
      if (
        (curr.operator === "GREATER_THAN" || curr.operator === "LESS_THAN") &&
        typeof curr.value !== "number"
      ) {
        errors.push(`Operator ${curr.operator} on '${curr.field}' requires a numeric threshold.`);
      }
      return;
    }

    if (curr.type === "NOT" && curr.children.length !== 1) {
      errors.push("Logical NOT group must contain exactly 1 child condition.");
    }
    for (const child of curr.children || []) {
      walk(child, depth + 1);
    }
  }

  walk(node, 1);
  return { valid: errors.length === 0, errors, nodeCount, maxDepth };
}

/**
 * Documented, calibrated additive Risk Model v1.0 (0..100).
 * External connectors alone yield <= 15 points (LOW), avoiding naive blanket HIGH flags.
 */
export const WORKFLOW_RISK_MODEL_V1 = {
  version: "risk-v1.0",
  weights: {
    UNCERTIFIED_CONNECTOR: 25,
    PRIVILEGED_CREDENTIAL_SCOPE: 20,
    DESTRUCTIVE_OR_DELETE_OPERATION: 15,
    EXTERNAL_HTTP_CONNECTOR: 10,
    RESTRICTED_DATA_CLASSIFICATION: 20,
    CONFIDENTIAL_DATA_CLASSIFICATION: 10,
    PRODUCTION_ENVIRONMENT: 15,
    CROSS_REGION_TRANSFER: 15,
    HIGH_FREQUENCY_EXECUTION: 10,
    AI_GENERATED_UNREVIEWED: 10,
    FINANCIAL_OR_BILLING_ACTION: 15,
  },
  thresholds: {
    CRITICAL_MIN: 75,
    HIGH_MIN: 50,
    MEDIUM_MIN: 25,
  },
} as const;

export const CreateGovernancePolicySchema = z.object({
  name: z.string().min(3).max(140),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase alphanumeric characters and hyphens only"),
  description: z.string().max(1500).optional(),
  category: z.enum(POLICY_CATEGORIES).default("WORKFLOW_SECURITY"),
  scopeType: z.enum(POLICY_SCOPE_TYPES).default("WORKSPACE"),
  organizationId: z.string().uuid().optional(),
  enforcementMode: z.enum(POLICY_ENFORCEMENT_MODES).default("MANDATORY"),
  defaultDecision: z.enum(POLICY_DECISIONS).default("DENY"),
  isWaivable: z.boolean().default(true),
  priority: z.number().int().min(1).max(1000).default(100),
  ruleAst: PolicyRuleNodeSchema,
  targetActions: z.array(z.enum(POLICY_ACTIONS)).min(1),
  explanation: z.string().min(3).max(1000).optional(),
  requiredNextAction: z.string().max(500).optional(),
  scopeTargetId: z.string().optional(),
  publishImmediately: z.boolean().default(false),
});

export const UpdateGovernancePolicyDraftSchema = CreateGovernancePolicySchema.partial().omit({ slug: true });

export const TestGovernancePolicySchema = z.object({
  ruleAst: PolicyRuleNodeSchema.optional(),
  decisionOnMatch: z.enum(POLICY_DECISIONS).optional(),
  enforcementMode: z.enum(POLICY_ENFORCEMENT_MODES).optional(),
  sampleContext: z.record(z.any()),
  action: z.enum(POLICY_ACTIONS).optional(),
  saveAsTestCaseName: z.string().min(2).max(120).optional(),
  expectedDecision: z.enum(POLICY_DECISIONS).optional(),
});

export const AssignGovernancePolicySchema = z.object({
  scopeType: z.enum(POLICY_SCOPE_TYPES),
  scopeTargetId: z.string().max(120).nullable().optional(),
  organizationId: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime().optional(),
});

export const EvaluateGovernanceActionSchema = z.object({
  action: z.enum(POLICY_ACTIONS),
  workflowId: z.string().uuid().optional(),
  workflowVersionId: z.string().uuid().optional(),
  environmentId: z.string().uuid().optional(),
  releaseArtifactId: z.string().uuid().optional(),
  contextOverrides: z.record(z.any()).optional(),
  persistEvaluation: z.boolean().default(true),
});

export const CreateGovernanceApprovalRequestSchema = z.object({
  workflowId: z.string().uuid().optional(),
  workflowVersionId: z.string().uuid().optional(),
  releaseArtifactId: z.string().uuid().optional(),
  environmentId: z.string().uuid().optional(),
  actionType: z.enum(POLICY_ACTIONS),
  title: z.string().min(3).max(200),
  justification: z.string().max(2000).optional(),
  minimumApprovals: z.number().int().min(1).max(10).default(1),
  requireSeparationOfDuties: z.boolean().default(true),
  requiredApproverRoles: z.array(z.enum(["OWNER", "ADMIN", "MEMBER"])).default(["OWNER", "ADMIN"]),
  expiresInHours: z.number().int().min(1).max(720).default(72),
  idempotencyKey: z.string().max(128).optional(),
});

export const DecideGovernanceApprovalSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "CHANGES_REQUESTED"]),
  comment: z.string().max(2000).optional(),
  evidenceAttachment: z.record(z.any()).optional(),
});

export const CreatePolicyExceptionSchema = z.object({
  policyId: z.string().uuid(),
  workflowId: z.string().uuid().optional(),
  environmentId: z.string().uuid().optional(),
  scopeType: z.enum(["WORKFLOW", "ENVIRONMENT", "CONNECTOR", "TEAM"]).default("WORKFLOW"),
  scopeTargetId: z.string().max(120).optional(),
  justification: z.string().min(5).max(2000),
  riskAcknowledgement: z.string().min(5).max(1000),
  compensatingControls: z.string().min(5).max(2000),
  expiresAt: z.string().datetime(),
  idempotencyKey: z.string().max(128).optional(),
});

export const DecidePolicyExceptionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().max(1000).optional(),
});

export const GenerateGovernanceReportSchema = z.object({
  reportType: z.enum([
    "POLICY_INVENTORY",
    "POLICY_EVALUATIONS",
    "APPROVAL_HISTORY",
    "EXCEPTION_HISTORY",
    "WORKFLOW_RISK_INVENTORY",
    "DEPLOYMENT_CHECKS",
    "CONNECTOR_COMPLIANCE",
    "DATA_GOVERNANCE",
    "VIOLATIONS_SUMMARY",
  ]),
  format: z.enum(["JSON", "CSV"]).default("JSON"),
  filters: z.record(z.any()).optional(),
});
