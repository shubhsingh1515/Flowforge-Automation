import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { mapExecutionStatusToCustomerStatus } from "@flowforge/shared";
import { enqueueWorkflowExecution } from "../worker/queue.js";
import { entitlementService } from "./entitlements.js";
import { redactSensitiveData } from "./tracing.js";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";
import { customerPortalAnalyticsService } from "./customerPortalAnalyticsService.js";
import { notificationService } from "./notifications.js";

function sanitizeValue(val: any): any {
  const redacted = redactSensitiveData(val);
  if (typeof redacted === "string") {
    // Strip accidental stack trace lines or secret tokens if present
    return redacted
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
      .replace(/ffk_[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
      .slice(0, 2000);
  }
  return redacted;
}

export function buildSafeExecutionProjection(
  reqRow: any,
  exec: any | null,
  projectionPolicy?: Record<string, any>
) {
  const mappedStatus = exec
    ? mapExecutionStatusToCustomerStatus(exec.status)
    : (reqRow.status as string);

  let safeOutput: Record<string, any> | null = reqRow.safeOutputSummary || null;
  const exposeKeys = Array.isArray(projectionPolicy?.exposeOutputKeys)
    ? (projectionPolicy!.exposeOutputKeys as string[])
    : [];

  if (exec && exec.executionState && typeof exec.executionState === "object") {
    const rawState = redactSensitiveData(exec.executionState) as Record<string, any>;
    if (exposeKeys.length > 0) {
      const picked: Record<string, any> = {};
      for (const key of exposeKeys) {
        if (Object.prototype.hasOwnProperty.call(rawState, key)) {
          picked[key] = rawState[key];
        }
      }
      if (Object.keys(picked).length > 0) {
        safeOutput = picked;
      }
    } else if (rawState.customerSummary && typeof rawState.customerSummary === "object") {
      safeOutput = sanitizeValue(rawState.customerSummary);
    }
  }

  let safeErrorMessage: string | null = reqRow.safeErrorMessage || null;
  if (mappedStatus === "FAILED") {
    const hideDetails = projectionPolicy?.hideErrorDetails !== false;
    if (hideDetails) {
      safeErrorMessage =
        "The requested automation could not be completed. Please contact your support team with your reference number.";
    } else if (exec?.errorSummary) {
      safeErrorMessage = String(sanitizeValue(exec.errorSummary)).split("\n")[0];
    }
  }

  const stageLabels =
    Array.isArray(projectionPolicy?.stageLabels) && projectionPolicy!.stageLabels.length > 0
      ? (projectionPolicy!.stageLabels as string[])
      : ["Request Submitted", "Review / Validation", "Automated Processing", "Completed"];

  const completedStages =
    mappedStatus === "SUCCEEDED"
      ? stageLabels.length
      : mappedStatus === "RUNNING"
      ? Math.min(3, stageLabels.length)
      : mappedStatus === "WAITING_FOR_INPUT" || mappedStatus === "QUEUED"
      ? 2
      : mappedStatus === "FAILED" || mappedStatus === "CANCELLED"
      ? 2
      : 1;

  return {
    requestId: reqRow.id,
    referenceNumber: reqRow.referenceNumber,
    title: reqRow.title,
    status: mappedStatus,
    submittedAt: reqRow.submittedAt,
    startedAt: exec?.startedAt || null,
    completedAt: exec?.finishedAt || reqRow.completedAt || null,
    durationMs: exec?.durationMs || null,
    safeOutputSummary: safeOutput,
    safeErrorMessage,
    stages: stageLabels.map((label, idx) => ({
      stage: idx + 1,
      label,
      state:
        mappedStatus === "FAILED" && idx + 1 === completedStages
          ? "FAILED"
          : idx + 1 < completedStages || (mappedStatus === "SUCCEEDED" && idx + 1 === stageLabels.length)
          ? "COMPLETED"
          : idx + 1 === completedStages
          ? "CURRENT"
          : "PENDING",
    })),
  };
}

export const customerRequestService = {
  async listFormsAdmin(workspaceId: string, portalId: string) {
    return prisma.customerRequestForm.findMany({
      where: { workspaceId, portalId },
      include: {
        workflow: { select: { id: true, name: true, status: true } },
        versions: { orderBy: { versionNumber: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async createRequestForm(
    workspaceId: string,
    actorUserId: string,
    input: {
      portalId: string;
      workflowId: string;
      slug: string;
      name: string;
      description?: string;
      category?: string;
      title: string;
      submitButtonLabel?: string;
      fieldsJson: any[];
      fileUploadConfig?: Record<string, any>;
      executionProjection?: Record<string, any>;
      allowedAccountIds?: string[];
      maxSubmissionsPerDay?: number;
      requireApproval?: boolean;
      publish?: boolean;
    }
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: input.portalId, workspaceId },
    });
    if (!portal) throw Object.assign(new Error("Customer portal not found"), { statusCode: 404 });

    const workflow = await prisma.workflow.findFirst({
      where: { id: input.workflowId, workspaceId },
    });
    if (!workflow) throw Object.assign(new Error("Workflow not found in workspace"), { statusCode: 404 });

    const existing = await prisma.customerRequestForm.findUnique({
      where: { portalId_slug: { portalId: portal.id, slug: input.slug } },
    });
    if (existing) {
      throw Object.assign(new Error(`Form slug '${input.slug}' already exists on this portal`), { statusCode: 409 });
    }

    const shouldPublish = input.publish ?? true;

    const form = await prisma.$transaction(async (tx) => {
      const createdForm = await tx.customerRequestForm.create({
        data: {
          workspaceId,
          portalId: portal.id,
          workflowId: workflow.id,
          slug: input.slug,
          name: input.name,
          description: input.description,
          category: input.category || "GENERAL",
          status: shouldPublish ? "PUBLISHED" : "DRAFT",
          currentVersionNumber: 1,
          allowedAccountIds: input.allowedAccountIds || [],
          maxSubmissionsPerDay: input.maxSubmissionsPerDay || 50,
          requireApproval: input.requireApproval ?? false,
          createdByUserId: actorUserId,
        },
      });

      const version = await tx.customerRequestFormVersion.create({
        data: {
          workspaceId,
          formId: createdForm.id,
          versionNumber: 1,
          isPublished: shouldPublish,
          publishedAt: shouldPublish ? new Date() : null,
          publishedByUserId: shouldPublish ? actorUserId : null,
          title: input.title,
          description: input.description,
          submitButtonLabel: input.submitButtonLabel || "Submit Request",
          fieldsJson: input.fieldsJson,
          fileUploadConfig: input.fileUploadConfig || {
            enabled: true,
            maxFiles: 3,
            maxFileSizeBytes: 10 * 1024 * 1024,
            allowedMimeTypes: ["application/pdf", "text/csv", "text/plain", "application/json", "image/png", "image/jpeg"],
          },
          executionProjection: input.executionProjection || {
            exposeOutputKeys: [],
            hideErrorDetails: true,
            stageLabels: ["Request Submitted", "Policy & Approval Check", "Workflow Execution", "Delivery & Notification"],
          },
        },
      });

      if (shouldPublish) {
        return tx.customerRequestForm.update({
          where: { id: createdForm.id },
          data: { publishedVersionId: version.id },
          include: {
            workflow: { select: { id: true, name: true, status: true } },
            versions: { orderBy: { versionNumber: "desc" } },
          },
        });
      }

      return tx.customerRequestForm.findUniqueOrThrow({
        where: { id: createdForm.id },
        include: {
          workflow: { select: { id: true, name: true, status: true } },
          versions: { orderBy: { versionNumber: "desc" } },
        },
      });
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_REQUEST_FORM_CREATED",
      entityType: "CustomerRequestForm",
      entityId: form.id,
      metadata: { portalId: portal.id, workflowId: workflow.id, slug: form.slug },
    });

    return form;
  },

  async listPublishedFormsForCustomer(workspaceId: string, portalId: string, customerAccountId: string) {
    const forms = await prisma.customerRequestForm.findMany({
      where: { workspaceId, portalId, status: "PUBLISHED", publishedVersionId: { not: null } },
      include: {
        versions: {
          where: { isPublished: true },
          orderBy: { versionNumber: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "asc" },
    });

    // Respect per-account restriction if configured
    return forms
      .filter((f) => {
        const allowed = Array.isArray(f.allowedAccountIds) ? (f.allowedAccountIds as string[]) : [];
        return allowed.length === 0 || allowed.includes(customerAccountId);
      })
      .map((f) => {
        const activeVersion = f.versions[0];
        return {
          id: f.id,
          slug: f.slug,
          name: f.name,
          description: f.description,
          category: f.category,
          publishedVersionId: f.publishedVersionId,
          versionNumber: activeVersion?.versionNumber || f.currentVersionNumber,
          title: activeVersion?.title || f.name,
          submitButtonLabel: activeVersion?.submitButtonLabel || "Submit Request",
          fields: activeVersion?.fieldsJson || [],
          fileUploadConfig: activeVersion?.fileUploadConfig || {},
          stageLabels: (activeVersion?.executionProjection as any)?.stageLabels || [],
        };
      });
  },

  async submitCustomerRequest(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      customerAccountName: string;
      identityId: string;
      email: string;
      name: string;
    },
    input: {
      formId: string;
      title?: string;
      payload: Record<string, any>;
      attachmentDocumentIds?: string[];
      idempotencyKey?: string;
    }
  ) {
    if (input.idempotencyKey) {
      const existing = await prisma.customerWorkflowRequest.findFirst({
        where: {
          workspaceId: context.workspaceId,
          customerAccountId: context.customerAccountId,
          idempotencyKey: input.idempotencyKey,
        },
        include: { workflowExecution: true, formVersion: true },
      });
      if (existing) {
        return {
          request: existing,
          projection: buildSafeExecutionProjection(
            existing,
            existing.workflowExecution,
            existing.formVersion?.executionProjection as Record<string, any>
          ),
          deduplicated: true,
        };
      }
    }

    const form = await prisma.customerRequestForm.findFirst({
      where: {
        id: input.formId,
        workspaceId: context.workspaceId,
        portalId: context.portalId,
        status: "PUBLISHED",
      },
      include: {
        versions: { where: { isPublished: true }, orderBy: { versionNumber: "desc" }, take: 1 },
        workflow: {
          include: {
            versions: { orderBy: { version: "desc" }, take: 1 },
          },
        },
      },
    });

    if (!form || form.versions.length === 0) {
      throw Object.assign(new Error("Published request form not found"), { statusCode: 404 });
    }

    const allowedAccounts = Array.isArray(form.allowedAccountIds) ? (form.allowedAccountIds as string[]) : [];
    if (allowedAccounts.length > 0 && !allowedAccounts.includes(context.customerAccountId)) {
      throw Object.assign(new Error("Your organization does not have access to this request form"), {
        statusCode: 403,
      });
    }

    const formVersion = form.versions[0];
    const fields = Array.isArray(formVersion.fieldsJson) ? (formVersion.fieldsJson as any[]) : [];

    // Strict input schema validation against published form fields
    for (const field of fields) {
      const val = input.payload?.[field.key];
      if (field.required && (val === undefined || val === null || val === "")) {
        throw Object.assign(new Error(`Required field '${field.label || field.key}' is missing`), {
          statusCode: 400,
        });
      }
      if (val !== undefined && val !== null && val !== "" && field.type === "SELECT" && Array.isArray(field.options)) {
        if (!field.options.includes(String(val))) {
          throw Object.assign(new Error(`Invalid option for '${field.label || field.key}'`), {
            statusCode: 400,
          });
        }
      }
    }

    // Daily submission quota enforcement per customer account
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const todaySubmissions = await prisma.customerWorkflowRequest.count({
      where: {
        workspaceId: context.workspaceId,
        customerAccountId: context.customerAccountId,
        formId: form.id,
        submittedAt: { gte: dayStart },
      },
    });
    if (todaySubmissions >= form.maxSubmissionsPerDay) {
      throw Object.assign(
        new Error(`Daily portal submission limit (${form.maxSubmissionsPerDay}) reached for this request type`),
        { statusCode: 429 }
      );
    }

    // Workspace execution entitlement & quota enforcement
    const execQuota = await entitlementService.canExecuteWorkflow(context.workspaceId);
    if (!execQuota.allowed) {
      throw Object.assign(new Error(execQuota.reason || "Workspace execution quota exceeded"), {
        statusCode: 402,
      });
    }

    const concQuota = await entitlementService.canExecuteConcurrentWorkflow(context.workspaceId);
    if (!concQuota.allowed) {
      throw Object.assign(new Error(concQuota.reason || "Concurrent execution limit reached"), {
        statusCode: 429,
      });
    }

    // Verify any attached documents belong strictly to this customer account and workspace
    const attachmentIds = input.attachmentDocumentIds || [];
    if (attachmentIds.length > 0) {
      const docs = await prisma.customerPortalDocument.findMany({
        where: {
          id: { in: attachmentIds },
          workspaceId: context.workspaceId,
          customerAccountId: context.customerAccountId,
          revokedAt: null,
        },
      });
      if (docs.length !== attachmentIds.length) {
        throw Object.assign(
          new Error("One or more attachment documents are invalid or belong to another account"),
          { statusCode: 403 }
        );
      }
    }

    const referenceNumber = `REQ-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const requestTitle =
      input.title?.trim() || `${formVersion.title} (${context.customerAccountName})`;

    const correlationId = `portal_${context.portalId}_${referenceNumber}`;
    const triggerPayload = {
      source: "CUSTOMER_PORTAL",
      portalId: context.portalId,
      customerAccountId: context.customerAccountId,
      customerAccountName: context.customerAccountName,
      submittedByExternalIdentityId: context.identityId,
      submittedByEmail: context.email,
      referenceNumber,
      formId: form.id,
      formVersionId: formVersion.id,
      payload: input.payload,
      attachmentDocumentIds: attachmentIds,
    };

    const latestVersion = form.workflow.versions[0] || null;
    const initialExecStatus = form.requireApproval ? "WAITING_APPROVAL" : "PENDING";

    const created = await prisma.$transaction(async (tx) => {
      const execution = await tx.workflowExecution.create({
        data: {
          workflowId: form.workflowId,
          versionId: latestVersion?.id || null,
          status: initialExecStatus,
          correlationId,
          triggerEvent: triggerPayload,
        },
      });

      if (form.requireApproval) {
        await tx.workflowApproval.create({
          data: {
            workspaceId: context.workspaceId,
            workflowId: form.workflowId,
            executionId: execution.id,
            nodeId: "portal_request_gate",
            title: `Portal Request Approval: ${referenceNumber}`,
            description: `Approval required for customer request submitted by ${context.email}`,
            status: "PENDING",
            context: {
              referenceNumber,
              customerAccountId: context.customerAccountId,
              customerAccountName: context.customerAccountName,
              submittedByEmail: context.email,
            },
          },
        });
      }

      const reqRecord = await tx.customerWorkflowRequest.create({
        data: {
          workspaceId: context.workspaceId,
          portalId: context.portalId,
          customerAccountId: context.customerAccountId,
          formId: form.id,
          formVersionId: formVersion.id,
          workflowId: form.workflowId,
          workflowExecutionId: execution.id,
          submittedByIdentityId: context.identityId || null,
          referenceNumber,
          title: requestTitle,
          status: form.requireApproval ? "WAITING_FOR_INPUT" : "QUEUED",
          submittedPayload: input.payload,
          attachmentDocumentIds: attachmentIds,
          idempotencyKey: input.idempotencyKey || null,
        },
      });

      await tx.customerPortalNotification.create({
        data: {
          workspaceId: context.workspaceId,
          portalId: context.portalId,
          customerAccountId: context.customerAccountId,
          type: "WORKFLOW_UPDATE",
          title: `Request ${referenceNumber} submitted`,
          message: form.requireApproval
            ? `Your request "${requestTitle}" is awaiting internal approval.`
            : `Your request "${requestTitle}" has been queued for processing.`,
          link: `/portal/requests`,
        },
      });

      return { reqRecord, execution };
    });

    // Only enqueue execution to BullMQ if approval isn't blocking pre-start
    if (!form.requireApproval) {
      enqueueWorkflowExecution({
        executionId: created.execution.id,
        workflowId: form.workflowId,
        versionId: latestVersion?.id || null,
        triggerPayload,
        correlationId,
      }).catch((err) => {
        console.error("[CustomerPortal] Failed enqueueing workflow execution:", err);
      });
    }

    await auditLogService.recordEvent({
      workspaceId: context.workspaceId,
      action: "CUSTOMER_PORTAL_REQUEST_SUBMITTED",
      entityType: "CustomerWorkflowRequest",
      entityId: created.reqRecord.id,
      metadata: {
        portalId: context.portalId,
        customerAccountId: context.customerAccountId,
        referenceNumber,
        workflowId: form.workflowId,
        executionId: created.execution.id,
        requireApproval: form.requireApproval,
      },
    });

    await outboxService.enqueueEvent({
      workspaceId: context.workspaceId,
      eventType: "customer_portal.request_submitted",
      payload: {
        requestId: created.reqRecord.id,
        referenceNumber,
        portalId: context.portalId,
        customerAccountId: context.customerAccountId,
        workflowId: form.workflowId,
      },
    });

    await notificationService.createNotification({
      workspaceId: context.workspaceId,
      type: "CUSTOMER_PORTAL",
      category: "info",
      title: `Portal Request ${referenceNumber} from ${context.customerAccountName}`,
      message: `${context.name} (${context.email}) submitted "${requestTitle}"`,
      link: `/executions`,
    });

    await customerPortalAnalyticsService.recordEvent({
      workspaceId: context.workspaceId,
      portalId: context.portalId,
      customerAccountId: context.customerAccountId,
      identityId: context.identityId || null,
      eventType: "REQUEST_SUBMITTED",
      resourceType: "CustomerWorkflowRequest",
      resourceId: created.reqRecord.id,
      metadata: { formSlug: form.slug },
    });

    return {
      request: created.reqRecord,
      projection: buildSafeExecutionProjection(
        created.reqRecord,
        created.execution,
        formVersion.executionProjection as Record<string, any>
      ),
      deduplicated: false,
    };
  },

  async listCustomerRequests(workspaceId: string, portalId: string, customerAccountId: string) {
    const rows = await prisma.customerWorkflowRequest.findMany({
      where: { workspaceId, portalId, customerAccountId },
      include: {
        form: { select: { id: true, name: true, slug: true, category: true } },
        formVersion: { select: { executionProjection: true } },
        workflowExecution: {
          select: {
            id: true,
            status: true,
            startedAt: true,
            finishedAt: true,
            durationMs: true,
            errorSummary: true,
            executionState: true,
          },
        },
        submittedByIdentity: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { submittedAt: "desc" },
      take: 100,
    });

    return rows.map((row) => {
      const projection = buildSafeExecutionProjection(
        row,
        row.workflowExecution,
        row.formVersion?.executionProjection as Record<string, any>
      );
      return {
        id: row.id,
        referenceNumber: row.referenceNumber,
        title: row.title,
        category: row.form.category,
        formName: row.form.name,
        status: projection.status,
        submittedPayload: row.submittedPayload,
        attachmentDocumentIds: row.attachmentDocumentIds,
        submittedBy: row.submittedByIdentity,
        submittedAt: row.submittedAt,
        completedAt: projection.completedAt,
        projection,
      };
    });
  },

  async getCustomerRequestDetail(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    requestId: string
  ) {
    const row = await prisma.customerWorkflowRequest.findFirst({
      where: { id: requestId, workspaceId, portalId, customerAccountId },
      include: {
        form: { select: { id: true, name: true, slug: true, category: true } },
        formVersion: { select: { executionProjection: true, title: true } },
        workflowExecution: {
          select: {
            id: true,
            status: true,
            startedAt: true,
            finishedAt: true,
            durationMs: true,
            errorSummary: true,
            executionState: true,
          },
        },
        submittedByIdentity: { select: { id: true, name: true, email: true } },
      },
    });
    if (!row) {
      throw Object.assign(new Error("Workflow request not found"), { statusCode: 404 });
    }
    const projection = buildSafeExecutionProjection(
      row,
      row.workflowExecution,
      row.formVersion?.executionProjection as Record<string, any>
    );
    return {
      id: row.id,
      referenceNumber: row.referenceNumber,
      title: row.title,
      category: row.form.category,
      formName: row.form.name,
      status: projection.status,
      submittedPayload: row.submittedPayload,
      attachmentDocumentIds: row.attachmentDocumentIds,
      submittedBy: row.submittedByIdentity,
      submittedAt: row.submittedAt,
      completedAt: projection.completedAt,
      projection,
    };
  },
};
