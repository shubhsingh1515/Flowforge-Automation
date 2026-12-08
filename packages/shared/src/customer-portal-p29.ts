import { z } from "zod";

export const CUSTOMER_PORTAL_ROLES = [
  "CUSTOMER_OWNER",
  "CUSTOMER_ADMIN",
  "CUSTOMER_MEMBER",
  "CUSTOMER_VIEWER",
  "CUSTOMER_BILLING_CONTACT",
  "CUSTOMER_TECHNICAL_CONTACT",
] as const;

export type CustomerPortalRole = (typeof CUSTOMER_PORTAL_ROLES)[number];

export const CUSTOMER_PORTAL_PERMISSIONS = [
  "portal.view",
  "portal.workflows.view",
  "portal.requests.submit",
  "portal.executions.view",
  "portal.feedback.submit",
  "portal.feedback.view",
  "portal.surveys.respond",
  "portal.issues.view",
  "portal.issues.comment",
  "portal.issues.reopen",
  "portal.documents.view",
  "portal.documents.upload",
  "portal.documents.download",
  "portal.contracts.view",
  "portal.objectives.view",
  "portal.objectives.comment",
  "portal.reviews.view",
  "portal.reviews.respond",
  "portal.tasks.view",
  "portal.tasks.complete",
  "portal.members.view",
  "portal.members.manage",
  "portal.account.manage",
] as const;

export type CustomerPortalPermission = (typeof CUSTOMER_PORTAL_PERMISSIONS)[number];

export const DEFAULT_CUSTOMER_ROLE_PERMISSIONS: Record<CustomerPortalRole, CustomerPortalPermission[]> = {
  CUSTOMER_OWNER: [...CUSTOMER_PORTAL_PERMISSIONS],
  CUSTOMER_ADMIN: [
    "portal.view",
    "portal.workflows.view",
    "portal.requests.submit",
    "portal.executions.view",
    "portal.feedback.submit",
    "portal.feedback.view",
    "portal.surveys.respond",
    "portal.issues.view",
    "portal.issues.comment",
    "portal.issues.reopen",
    "portal.documents.view",
    "portal.documents.upload",
    "portal.documents.download",
    "portal.contracts.view",
    "portal.objectives.view",
    "portal.objectives.comment",
    "portal.reviews.view",
    "portal.reviews.respond",
    "portal.tasks.view",
    "portal.tasks.complete",
    "portal.members.view",
    "portal.members.manage",
    "portal.account.manage",
  ],
  CUSTOMER_MEMBER: [
    "portal.view",
    "portal.workflows.view",
    "portal.requests.submit",
    "portal.executions.view",
    "portal.feedback.submit",
    "portal.feedback.view",
    "portal.surveys.respond",
    "portal.issues.view",
    "portal.issues.comment",
    "portal.issues.reopen",
    "portal.documents.view",
    "portal.documents.upload",
    "portal.documents.download",
    "portal.objectives.view",
    "portal.objectives.comment",
    "portal.reviews.view",
    "portal.tasks.view",
    "portal.tasks.complete",
  ],
  CUSTOMER_VIEWER: [
    "portal.view",
    "portal.workflows.view",
    "portal.executions.view",
    "portal.issues.view",
    "portal.documents.view",
    "portal.documents.download",
    "portal.objectives.view",
    "portal.reviews.view",
    "portal.tasks.view",
  ],
  CUSTOMER_BILLING_CONTACT: [
    "portal.view",
    "portal.contracts.view",
    "portal.documents.view",
    "portal.documents.download",
    "portal.feedback.submit",
    "portal.surveys.respond",
    "portal.reviews.view",
    "portal.account.manage",
  ],
  CUSTOMER_TECHNICAL_CONTACT: [
    "portal.view",
    "portal.workflows.view",
    "portal.requests.submit",
    "portal.executions.view",
    "portal.issues.view",
    "portal.issues.comment",
    "portal.issues.reopen",
    "portal.documents.view",
    "portal.documents.upload",
    "portal.documents.download",
    "portal.tasks.view",
    "portal.tasks.complete",
    "portal.feedback.submit",
    "portal.surveys.respond",
  ],
};

export function resolveCustomerPermissions(
  role: string,
  customPermissions?: string[] | null
): CustomerPortalPermission[] {
  const base =
    DEFAULT_CUSTOMER_ROLE_PERMISSIONS[role as CustomerPortalRole] ??
    DEFAULT_CUSTOMER_ROLE_PERMISSIONS.CUSTOMER_VIEWER;
  const set = new Set<CustomerPortalPermission>(base);
  if (Array.isArray(customPermissions)) {
    for (const p of customPermissions) {
      if ((CUSTOMER_PORTAL_PERMISSIONS as readonly string[]).includes(p)) {
        set.add(p as CustomerPortalPermission);
      }
    }
  }
  return Array.from(set);
}

export const CUSTOMER_REQUEST_STATUSES = [
  "SUBMITTED",
  "ACCEPTED",
  "QUEUED",
  "RUNNING",
  "WAITING_FOR_INPUT",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
] as const;

export type CustomerRequestStatus = (typeof CUSTOMER_REQUEST_STATUSES)[number];

/**
 * Deterministic projection from internal WorkflowExecution status to external customer-facing status.
 * Preserves approval boundaries without leaking internal approval actor graphs.
 */
export function mapExecutionStatusToCustomerStatus(execStatus?: string | null): CustomerRequestStatus {
  switch ((execStatus || "").toUpperCase()) {
    case "PENDING":
      return "QUEUED";
    case "RUNNING":
      return "RUNNING";
    case "WAITING_APPROVAL":
      return "WAITING_FOR_INPUT";
    case "SUCCESS":
      return "SUCCEEDED";
    case "FAILED":
      return "FAILED";
    case "CANCELLED":
      return "CANCELLED";
    default:
      return "SUBMITTED";
  }
}

export const PORTAL_EMBED_WIDGET_TYPES = [
  "WORKFLOW_REQUEST",
  "EXECUTION_STATUS",
  "FEEDBACK_FORM",
  "SURVEY",
  "ACTIVITY_SUMMARY",
  "ISSUE_SUBMIT",
] as const;

export const PORTAL_SHARE_RESOURCE_TYPES = [
  "CONTRACT",
  "OBJECTIVE",
  "INITIATIVE",
  "EXECUTIVE_REVIEW",
  "WORKFLOW",
  "METRIC",
  "SURVEY",
] as const;

export const PORTAL_DOCUMENT_CATEGORIES = [
  "CONTRACT",
  "REPORT",
  "ONBOARDING",
  "DELIVERABLE",
  "INPUT_FILE",
] as const;

export const CreatePortalSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
  description: z.string().max(1000).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "MAINTENANCE", "ARCHIVED"]).optional(),
  defaultLocale: z.string().min(2).max(16).optional(),
  defaultTimezone: z.string().min(2).max(64).optional(),
  brandingConfig: z.record(z.any()).optional(),
  navigationConfig: z.record(z.any()).optional(),
  visibilityConfig: z.record(z.any()).optional(),
  accessPolicy: z.record(z.any()).optional(),
});

export const UpdatePortalSchema = CreatePortalSchema.partial().extend({
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().max(500).nullable().optional(),
  customDomain: z.string().max(253).nullable().optional(),
});

export const InviteExternalCustomerSchema = z.object({
  customerAccountId: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1).max(120).optional(),
  role: z.enum(CUSTOMER_PORTAL_ROLES).default("CUSTOMER_MEMBER"),
  customPermissions: z.array(z.enum(CUSTOMER_PORTAL_PERMISSIONS)).optional(),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const AcceptExternalInvitationSchema = z.object({
  token: z.string().min(16),
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(128),
  locale: z.string().max(16).optional(),
  timezone: z.string().max(64).optional(),
});

export const ExternalLoginSchema = z.object({
  portalSlug: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(1).max(128),
  customerAccountId: z.string().uuid().optional(),
});

export const RequestFormFieldSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_]+$/),
  label: z.string().min(1).max(120),
  type: z.enum(["TEXT", "TEXTAREA", "NUMBER", "SELECT", "CHECKBOX", "DATE", "EMAIL", "FILE"]),
  required: z.boolean().default(false),
  placeholder: z.string().max(200).optional(),
  helpText: z.string().max(500).optional(),
  options: z.array(z.string()).optional(),
});

export const CreateRequestFormSchema = z.object({
  portalId: z.string().uuid(),
  workflowId: z.string().uuid(),
  slug: z.string().min(2).max(64).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  category: z.string().max(64).default("GENERAL"),
  title: z.string().min(2).max(160),
  submitButtonLabel: z.string().min(1).max(64).default("Submit Request"),
  fieldsJson: z.array(RequestFormFieldSchema).min(1),
  fileUploadConfig: z.record(z.any()).optional(),
  executionProjection: z.record(z.any()).optional(),
  allowedAccountIds: z.array(z.string().uuid()).optional(),
  maxSubmissionsPerDay: z.number().int().min(1).max(1000).optional(),
  requireApproval: z.boolean().optional(),
  publish: z.boolean().default(true),
});

export const SubmitPortalRequestSchema = z.object({
  formId: z.string().uuid(),
  title: z.string().min(2).max(200).optional(),
  payload: z.record(z.any()),
  attachmentDocumentIds: z.array(z.string().uuid()).max(10).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

export const CreateResourceShareSchema = z.object({
  portalId: z.string().uuid(),
  customerAccountId: z.string().uuid(),
  resourceType: z.enum(PORTAL_SHARE_RESOURCE_TYPES),
  resourceId: z.string().uuid(),
  accessLevel: z.enum(["VIEW", "COMMENT", "INTERACT"]).default("VIEW"),
  externalNotesAllowed: z.boolean().default(true),
  expiresAt: z.string().datetime().optional(),
});

export const CreateEmbedConfigSchema = z.object({
  portalId: z.string().uuid(),
  name: z.string().min(2).max(120),
  widgetType: z.enum(PORTAL_EMBED_WIDGET_TYPES),
  targetResourceId: z.string().uuid().optional(),
  allowedOrigins: z.array(z.string().min(4).max(255)).min(1),
  themeConfig: z.record(z.any()).optional(),
  rateLimitPerMin: z.number().int().min(5).max(1000).default(60),
});

export const IssueEmbedTokenSchema = z.object({
  embedConfigId: z.string().uuid(),
  customerAccountId: z.string().uuid(),
  scopedResourceId: z.string().uuid().optional(),
  allowedOrigins: z.array(z.string().min(4).max(255)).optional(),
  expiresInMinutes: z.number().int().min(5).max(1440).default(60),
});
