import { prisma } from "@flowforge/database";
import { HttpError } from "./dataIntelligenceErrors.js";
import {
  CreateFeedbackRecordInput,
  UpdateFeedbackStatusInput,
  ResolveFeedbackInput,
  FeedbackFilter,
  ALLOWED_FEEDBACK_TRANSITIONS,
  FeedbackStatus,
} from "@flowforge/shared";
import { auditLogService } from "./auditLog.js";
import { customerExperienceEventService } from "./customerExperienceEventService.js";

export class CustomerFeedbackService {
  /**
   * Generates a unique sequential feedback number for the workspace.
   */
  private async generateFeedbackNumber(workspaceId: string): Promise<string> {
    const count = await prisma.customerFeedbackRecord.count({ where: { workspaceId } });
    return `FB-${String(count + 1001).padStart(5, "0")}`;
  }

  /**
   * Redacts basic PII and secrets from raw feedback text cleanly.
   */
  public redactFeedback(text: string): { redactedText: string; hasPii: boolean } {
    const redacted = text
      .replace(/[\w.-]+@[\w.-]+\.\w+/g, "[REDACTED_EMAIL]")
      .replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, "[REDACTED_PHONE]")
      .replace(/\b(?:\d{4}[-\s]?){3}\d{4}\b/g, "[REDACTED_CARD]")
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]")
      .replace(/\b(bearer\s+[a-zA-Z0-9_\-.]+)\b/gi, "[REDACTED_SECRET]")
      .replace(/\b(sk_[a-zA-Z0-9_\-]+)\b/g, "[REDACTED_API_KEY]");
    return {
      redactedText: redacted,
      hasPii: redacted !== text,
    };
  }

  /**
   * Creates a durable, tenant-isolated feedback record.
   */
  public async createFeedback(workspaceId: string, input: CreateFeedbackRecordInput, actorUserId?: string) {
    // 1. Verify customer account belongs to workspace
    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw new HttpError(404, `Customer account '${input.customerAccountId}' not found in workspace.`);
    }

    // 2. Verify contact if provided
    if (input.contactId) {
      const contact = await prisma.customerContact.findFirst({
        where: { id: input.contactId, customerAccountId: input.customerAccountId, workspaceId },
      });
      if (!contact) {
        throw new HttpError(404, `Customer contact '${input.contactId}' not found for account.`);
      }
    }

    // 3. Prevent duplicate imports using idempotencyKey
    if (input.idempotencyKey) {
      const existing = await prisma.customerFeedbackRecord.findUnique({
        where: {
          workspaceId_idempotencyKey: {
            workspaceId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: {
          customerAccount: { select: { id: true, name: true, slug: true, tier: true } },
          contact: { select: { id: true, name: true, email: true, role: true } },
        },
      });
      if (existing) {
        return existing;
      }
    }

    const feedbackNumber = await this.generateFeedbackNumber(workspaceId);
    const { redactedText, hasPii } = this.redactFeedback(input.rawText);

    const feedback = await prisma.customerFeedbackRecord.create({
      data: {
        workspaceId,
        customerAccountId: input.customerAccountId,
        contactId: input.contactId,
        feedbackNumber,
        source: input.source,
        category: input.category || "PRODUCT_USABILITY",
        feedbackType: input.feedbackType || "UNSOLICITED_FEEDBACK",
        rawText: input.rawText,
        redactedText: input.redactedText || redactedText,
        sentiment: input.sentiment || null,
        rating: input.rating ?? null,
        submissionTimestamp: input.submissionTimestamp ? new Date(input.submissionTimestamp) : new Date(),
        assignedOwnerId: input.assignedOwnerId || actorUserId || null,
        relatedProduct: input.relatedProduct,
        relatedService: input.relatedService,
        relatedWorkflowId: input.relatedWorkflowId,
        relatedIntegrationId: input.relatedIntegrationId,
        relatedJourneyStage: input.relatedJourneyStage,
        relatedObjectiveId: input.relatedObjectiveId,
        relatedContractId: input.relatedContractId,
        relatedRenewalId: input.relatedRenewalId,
        relatedIncidentId: input.relatedIncidentId,
        relatedExecutionId: input.relatedExecutionId,
        sourceSystem: input.sourceSystem || "flowforge",
        externalRecordId: input.externalRecordId,
        idempotencyKey: input.idempotencyKey,
        consentContext: { ...(input.consentContext || {}), hasPiiRedacted: hasPii },
        dataClassification: input.dataClassification || "INTERNAL",
        status: "RECEIVED",
      },
      include: {
        customerAccount: { select: { id: true, name: true, slug: true, tier: true } },
        contact: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_FEEDBACK_RECORDED",
      entityType: "CustomerFeedbackRecord",
      entityId: feedback.id,
      metadata: {
        feedbackNumber: feedback.feedbackNumber,
        source: feedback.source,
        category: feedback.category,
        hasPiiRedacted: hasPii,
      },
    });

    await customerExperienceEventService.publishEvent(
      workspaceId,
      "FeedbackReceived",
      {
        feedbackId: feedback.id,
        feedbackNumber: feedback.feedbackNumber,
        customerAccountId: feedback.customerAccountId,
        source: feedback.source,
        category: feedback.category,
        sentiment: feedback.sentiment,
        rating: feedback.rating,
      },
      {
        idempotencyKey: `cx_fb_${feedback.id}`,
        subject: `CustomerAccount:${feedback.customerAccountId}`,
      }
    );

    return feedback;
  }

  /**
   * Lists customer feedback records with filtering, sorting, and pagination.
   */
  public async listFeedback(workspaceId: string, filters: Partial<FeedbackFilter> = {}) {
    const limit = filters.limit || 50;
    const offset = filters.offset || 0;
    const sortBy = filters.sortBy || "submissionTimestamp";
    const sortOrder = filters.sortOrder || "desc";

    const where: any = { workspaceId };

    if (filters.customerAccountId) where.customerAccountId = filters.customerAccountId;
    if (filters.source) where.source = filters.source;
    if (filters.category) where.category = filters.category;
    if (filters.status) where.status = filters.status;
    if (filters.assignedOwnerId) where.assignedOwnerId = filters.assignedOwnerId;

    if (filters.dateFrom || filters.dateTo) {
      where.submissionTimestamp = {};
      if (filters.dateFrom) where.submissionTimestamp.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.submissionTimestamp.lte = new Date(filters.dateTo);
    }

    if (filters.sentiment) {
      where.OR = [
        { sentiment: filters.sentiment },
        { classifications: { some: { sentiment: filters.sentiment } } },
      ];
    }

    if (filters.themeName) {
      where.classifications = {
        some: { themeName: { equals: filters.themeName, mode: "insensitive" } },
      };
    }

    if (filters.search) {
      const searchCond = [
        { feedbackNumber: { contains: filters.search, mode: "insensitive" } },
        { redactedText: { contains: filters.search, mode: "insensitive" } },
        { customerAccount: { name: { contains: filters.search, mode: "insensitive" } } },
      ];
      where.AND = [...(where.AND || []), { OR: searchCond }];
    }

    const [total, records] = await Promise.all([
      prisma.customerFeedbackRecord.count({ where }),
      prisma.customerFeedbackRecord.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { [sortBy]: sortOrder },
        include: {
          customerAccount: {
            select: { id: true, name: true, slug: true, tier: true, healthStatus: true },
          },
          contact: {
            select: { id: true, name: true, email: true, role: true },
          },
          classifications: {
            orderBy: { createdAt: "desc" },
            take: 3,
            include: { theme: { select: { id: true, name: true, slug: true } } },
          },
          issueLinks: {
            include: {
              issue: {
                select: { id: true, issueNumber: true, title: true, severity: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      total,
      limit,
      offset,
      page: Math.floor(offset / limit) + 1,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      records,
    };
  }

  /**
   * Retrieves single feedback record scoped strictly to workspace.
   */
  public async getFeedback(workspaceId: string, id: string) {
    const record = await prisma.customerFeedbackRecord.findFirst({
      where: { id, workspaceId },
      include: {
        customerAccount: true,
        contact: true,
        classifications: {
          include: { theme: true },
          orderBy: { createdAt: "desc" },
        },
        issueLinks: {
          include: {
            issue: true,
          },
        },
        duplicates: true,
        duplicateOf: true,
      },
    });

    if (!record) {
      throw new HttpError(404, `Customer feedback record '${id}' not found.`);
    }

    return record;
  }

  /**
   * Updates feedback status enforcing valid lifecycle transitions.
   */
  public async updateStatus(workspaceId: string, id: string, input: UpdateFeedbackStatusInput, actorUserId?: string) {
    const record = await this.getFeedback(workspaceId, id);

    const allowed = ALLOWED_FEEDBACK_TRANSITIONS[record.status as FeedbackStatus] || [];
    if (!allowed.includes(input.status as FeedbackStatus) && record.status !== input.status) {
      throw new HttpError(
        400,
        `Invalid status transition from '${record.status}' to '${input.status}'. Allowed: ${allowed.join(", ")}`
      );
    }

    const updated = await prisma.customerFeedbackRecord.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.category ? { category: input.category } : {}),
        ...(input.assignedOwnerId !== undefined ? { assignedOwnerId: input.assignedOwnerId } : {}),
      },
      include: {
        customerAccount: true,
        classifications: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_FEEDBACK_STATUS_UPDATED",
      entityType: "CustomerFeedbackRecord",
      entityId: id,
      metadata: {
        feedbackNumber: record.feedbackNumber,
        fromStatus: record.status,
        toStatus: input.status,
      },
    });

    return updated;
  }

  /**
   * Resolves a feedback record with accountable evidence.
   */
  public async resolveFeedback(
    workspaceId: string,
    id: string,
    userId: string,
    input: ResolveFeedbackInput
  ) {
    const record = await this.getFeedback(workspaceId, id);

    const updated = await prisma.customerFeedbackRecord.update({
      where: { id },
      data: {
        status: "RESOLVED",
        resolutionSummary: input.resolutionSummary,
        resolutionEvidence: input.resolutionEvidence || {},
        resolvedByUserId: userId,
        resolvedAt: new Date(),
      },
      include: {
        customerAccount: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "CUSTOMER_FEEDBACK_RESOLVED",
      entityType: "CustomerFeedbackRecord",
      entityId: id,
      metadata: { feedbackNumber: record.feedbackNumber },
    });

    return updated;
  }

  /**
   * Links a feedback record as a duplicate of an existing master feedback record.
   */
  public async linkDuplicate(workspaceId: string, id: string, duplicateOfId: string, actorUserId?: string) {
    if (id === duplicateOfId) {
      throw new HttpError(400, "Cannot link a feedback record as a duplicate of itself.");
    }

    const [current, targetMaster] = await Promise.all([
      this.getFeedback(workspaceId, id),
      this.getFeedback(workspaceId, duplicateOfId),
    ]);

    const updated = await prisma.customerFeedbackRecord.update({
      where: { id },
      data: {
        linkedDuplicateOfId: targetMaster.id,
        status: "CLOSED",
        resolutionSummary: `Marked as duplicate of ${targetMaster.feedbackNumber}`,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_FEEDBACK_DUPLICATE_LINKED",
      entityType: "CustomerFeedbackRecord",
      entityId: id,
      metadata: {
        feedbackNumber: current.feedbackNumber,
        duplicateOfFeedbackNumber: targetMaster.feedbackNumber,
      },
    });

    return updated;
  }
}

export const customerFeedbackService = new CustomerFeedbackService();
