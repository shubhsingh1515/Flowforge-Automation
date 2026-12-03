import { prisma } from "@flowforge/database";
import { HttpError } from "./dataIntelligenceErrors.js";
import {
  CreateExperienceIssueInput,
  UpdateExperienceIssueInput,
  CreateActionPlanInput,
  UpdateActionPlanInput,
  ApproveActionPlanInput,
  VerifyActionOutcomeInput,
  ALLOWED_ISSUE_TRANSITIONS,
  ExperienceIssueStatus,
} from "@flowforge/shared";
import { auditLogService } from "./auditLog.js";
import { customerExperienceMetricsService } from "./customerExperienceMetricsService.js";
import { customerExperienceEventService } from "./customerExperienceEventService.js";

/**
 * Computes token Jaccard similarity between two strings for deterministic duplicate issue matching.
 */
export function computeIssueTitleSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export class CustomerExperienceIssueService {
  private async generateIssueNumber(workspaceId: string): Promise<string> {
    const count = await prisma.customerExperienceIssue.count({ where: { workspaceId } });
    return `EXP-${String(count + 1001).padStart(5, "0")}`;
  }

  /**
   * Deterministically finds open issues in the same workspace & category that strongly overlap.
   */
  public async findPotentialDuplicates(
    workspaceId: string,
    title: string,
    category: string,
    customerAccountId?: string
  ) {
    const candidates = await prisma.customerExperienceIssue.findMany({
      where: {
        workspaceId,
        category,
        status: { notIn: ["CLOSED", "WONT_FIX"] },
        ...(customerAccountId ? { OR: [{ customerAccountId }, { customerAccountId: null }] } : {}),
      },
      select: {
        id: true,
        issueNumber: true,
        title: true,
        status: true,
        severity: true,
      },
    });

    return candidates
      .map((c) => ({
        ...c,
        similarity: computeIssueTitleSimilarity(title, c.title),
      }))
      .filter((c) => c.similarity >= 0.6)
      .sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Creates an experience issue with deterministic duplicate detection.
   */
  public async createIssue(workspaceId: string, input: CreateExperienceIssueInput, actorUserId?: string) {
    if (input.customerAccountId) {
      const account = await prisma.customerAccount.findFirst({
        where: { id: input.customerAccountId, workspaceId },
      });
      if (!account) {
        throw new HttpError(404, `Customer account '${input.customerAccountId}' not found.`);
      }
    }

    if (input.preventDuplicates !== false) {
      const matches = await this.findPotentialDuplicates(
        workspaceId,
        input.title,
        input.category,
        input.customerAccountId
      );
      if (matches.length > 0 && matches[0].similarity >= 0.8) {
        throw new HttpError(
          409,
          `Potential duplicate experience issue detected: '${matches[0].issueNumber} - ${matches[0].title}' (${Math.round(matches[0].similarity * 100)}% match). Link feedback to the existing issue or set preventDuplicates: false.`
        );
      }
    }

    const issueNumber = await this.generateIssueNumber(workspaceId);
    const affectedAccountIds = Array.from(
      new Set([
        ...(input.customerAccountId ? [input.customerAccountId] : []),
        ...(input.affectedAccountIds || []),
      ])
    );

    const issue = await prisma.customerExperienceIssue.create({
      data: {
        workspaceId,
        customerAccountId: input.customerAccountId,
        issueNumber,
        title: input.title,
        description: input.description,
        category: input.category,
        severity: input.severity,
        priority: input.priority || "MEDIUM",
        status: "OPEN",
        affectedAccountIds,
        affectedSegments: input.affectedSegments || [],
        firstDetectedAt: new Date(),
        lastObservedAt: new Date(),
        ownerUserId: input.ownerUserId || actorUserId || null,
        targetDate: input.targetDate ? new Date(input.targetDate) : undefined,
        relatedIncidentId: input.relatedIncidentId,
        relatedWorkflowId: input.relatedWorkflowId,
        relatedIntegrationId: input.relatedIntegrationId,
        rootCauseStatus: input.rootCauseStatus || "HYPOTHESIS",
        rootCauseDetails: input.rootCauseDetails,
      },
      include: {
        customerAccount: { select: { id: true, name: true, slug: true } },
        actionPlans: true,
        _count: { select: { feedbackLinks: true, actionPlans: true } },
      },
    });

    if (input.feedbackIds && input.feedbackIds.length > 0) {
      for (const fbId of input.feedbackIds) {
        await this.linkFeedback(workspaceId, issue.id, fbId, actorUserId);
      }
    }

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "EXPERIENCE_ISSUE_CREATED",
      entityType: "CustomerExperienceIssue",
      entityId: issue.id,
      metadata: {
        issueNumber: issue.issueNumber,
        severity: issue.severity,
        priority: issue.priority,
        category: issue.category,
      },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "ExperienceIssueCreated", {
      issueId: issue.id,
      issueNumber: issue.issueNumber,
      severity: issue.severity,
      priority: issue.priority,
      category: issue.category,
      customerAccountId: issue.customerAccountId,
    });

    return issue;
  }

  public async listIssues(
    workspaceId: string,
    filters?: { status?: string; severity?: string; customerAccountId?: string }
  ) {
    const where: any = { workspaceId };
    if (filters?.status) where.status = filters.status;
    if (filters?.severity) where.severity = filters.severity;
    if (filters?.customerAccountId) where.customerAccountId = filters.customerAccountId;

    return prisma.customerExperienceIssue.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      include: {
        customerAccount: { select: { id: true, name: true, slug: true } },
        actionPlans: {
          orderBy: { createdAt: "asc" },
        },
        _count: {
          select: { feedbackLinks: true, actionPlans: true },
        },
      },
    });
  }

  public async getIssue(workspaceId: string, id: string) {
    const issue = await prisma.customerExperienceIssue.findFirst({
      where: { id, workspaceId },
      include: {
        customerAccount: true,
        feedbackLinks: {
          include: {
            feedback: {
              include: {
                customerAccount: { select: { id: true, name: true } },
                contact: { select: { id: true, name: true, email: true } },
              },
            },
          },
        },
        actionPlans: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!issue) {
      throw new HttpError(404, `Experience issue '${id}' not found.`);
    }

    return issue;
  }

  public async updateIssue(workspaceId: string, id: string, input: UpdateExperienceIssueInput, actorUserId?: string) {
    const issue = await this.getIssue(workspaceId, id);

    if (input.status && input.status !== issue.status) {
      const allowed = ALLOWED_ISSUE_TRANSITIONS[issue.status as ExperienceIssueStatus] || [];
      if (!allowed.includes(input.status as ExperienceIssueStatus)) {
        throw new HttpError(
          400,
          `Invalid issue status transition from '${issue.status}' to '${input.status}'. Allowed: ${allowed.join(", ")}`
        );
      }

      if (input.status === "WONT_FIX" && !input.closeReason) {
        throw new HttpError(400, "A documented closeReason is required when marking an issue as WONT_FIX.");
      }

      if (input.status === "VERIFIED" && !input.resolutionSummary && !issue.resolutionSummary) {
        throw new HttpError(400, "Resolution summary/evidence is required before marking an issue VERIFIED.");
      }
    }

    const isReopening =
      (issue.status === "RESOLVED" || issue.status === "VERIFIED" || issue.status === "CLOSED") &&
      (input.status === "OPEN" || input.status === "IN_PROGRESS");

    const updated = await prisma.customerExperienceIssue.update({
      where: { id: issue.id },
      data: {
        ...(input.title ? { title: input.title } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.category ? { category: input.category } : {}),
        ...(input.severity ? { severity: input.severity } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
        ...(input.targetDate ? { targetDate: new Date(input.targetDate) } : {}),
        ...(input.rootCauseStatus ? { rootCauseStatus: input.rootCauseStatus } : {}),
        ...(input.rootCauseDetails !== undefined ? { rootCauseDetails: input.rootCauseDetails } : {}),
        ...(input.resolutionSummary !== undefined ? { resolutionSummary: input.resolutionSummary } : {}),
        ...(input.resolutionEvidence ? { resolutionEvidence: input.resolutionEvidence } : {}),
        ...(input.closeReason !== undefined ? { closeReason: input.closeReason } : {}),
        ...(input.status === "VERIFIED" ? { verifiedByUserId: actorUserId || "system", verifiedAt: new Date() } : {}),
        ...(input.status === "RESOLVED" || input.status === "CLOSED" || input.status === "WONT_FIX"
          ? { closedAt: new Date() }
          : {}),
        ...(isReopening ? { closedAt: null, lastObservedAt: new Date() } : {}),
      },
      include: {
        customerAccount: true,
        actionPlans: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: isReopening ? "EXPERIENCE_ISSUE_REOPENED" : "EXPERIENCE_ISSUE_UPDATED",
      entityType: "CustomerExperienceIssue",
      entityId: issue.id,
      metadata: {
        issueNumber: issue.issueNumber,
        fromStatus: issue.status,
        toStatus: updated.status,
        reopenReason: input.reopenReason,
      },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "ExperienceIssueUpdated", {
      issueId: issue.id,
      issueNumber: issue.issueNumber,
      status: updated.status,
      severity: updated.severity,
      reopened: isReopening,
    });

    return updated;
  }

  /**
   * Links a feedback record to an issue, updating lastObservedAt and affectedAccountIds.
   */
  public async linkFeedback(workspaceId: string, issueId: string, feedbackId: string, userId?: string) {
    const [issue, feedback] = await Promise.all([
      this.getIssue(workspaceId, issueId),
      prisma.customerFeedbackRecord.findFirst({ where: { id: feedbackId, workspaceId } }),
    ]);

    if (!feedback) {
      throw new HttpError(404, `Feedback record '${feedbackId}' not found.`);
    }

    const link = await prisma.customerExperienceIssueFeedback.upsert({
      where: {
        issueId_feedbackId: {
          issueId: issue.id,
          feedbackId: feedback.id,
        },
      },
      create: {
        workspaceId,
        issueId: issue.id,
        feedbackId: feedback.id,
        linkedByUserId: userId,
      },
      update: {},
    });

    const existingAccounts = Array.isArray(issue.affectedAccountIds) ? (issue.affectedAccountIds as string[]) : [];
    const updatedAccounts = Array.from(new Set([...existingAccounts, feedback.customerAccountId]));

    await prisma.customerExperienceIssue.update({
      where: { id: issue.id },
      data: {
        lastObservedAt: new Date(),
        affectedAccountIds: updatedAccounts,
      },
    });

    return link;
  }

  /**
   * Creates a governed action plan with idempotency protection and optional Phase 25 task materialization.
   */
  public async createActionPlan(workspaceId: string, input: CreateActionPlanInput, actorUserId?: string) {
    const issue = await this.getIssue(workspaceId, input.issueId);

    if (input.idempotencyKey) {
      const existing = await prisma.customerExperienceActionPlan.findUnique({
        where: {
          workspaceId_idempotencyKey: {
            workspaceId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) {
        return existing;
      }
    }

    let materializedTaskId: string | null = null;

    if (input.materializeTask && issue.customerAccountId) {
      const taskIdempotencyKey = input.idempotencyKey ? `cx_task_${input.idempotencyKey}` : undefined;
      const existingTask = taskIdempotencyKey
        ? await prisma.customerSuccessTask.findFirst({
            where: { workspaceId, description: { contains: `[IDEM:${taskIdempotencyKey}]` } },
          })
        : null;

      if (existingTask) {
        materializedTaskId = existingTask.id;
      } else {
        const task = await prisma.customerSuccessTask.create({
          data: {
            workspaceId,
            customerAccountId: issue.customerAccountId,
            taskType: "SUPPORT_ESCALATION",
            title: `[VoC Action] ${input.title}`,
            description: `Action item for issue ${issue.issueNumber}: ${input.description}${
              taskIdempotencyKey ? ` [IDEM:${taskIdempotencyKey}]` : ""
            }`,
            priority: issue.severity === "CRITICAL" ? "URGENT" : issue.severity === "HIGH" ? "HIGH" : "MEDIUM",
            assignedUserId: input.ownerUserId,
            dueAt: input.dueDate ? new Date(input.dueDate) : undefined,
            status: "OPEN",
          },
        });
        materializedTaskId = task.id;
      }
    }

    const actionPlan = await prisma.customerExperienceActionPlan.create({
      data: {
        workspaceId,
        issueId: issue.id,
        title: input.title,
        description: input.description,
        priority: input.priority || "MEDIUM",
        ownerUserId: input.ownerUserId || actorUserId || null,
        dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
        expectedOutcome: input.expectedOutcome,
        successMeasure: input.successMeasure,
        milestones: (input.milestones || []) as any,
        approvalStatus: "PENDING_APPROVAL",
        status: "PLANNED",
        materializedTaskId,
        idempotencyKey: input.idempotencyKey,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "EXPERIENCE_ACTION_PLAN_CREATED",
      entityType: "CustomerExperienceActionPlan",
      entityId: actionPlan.id,
      metadata: {
        issueNumber: issue.issueNumber,
        materializedTaskId,
        milestonesCount: (input.milestones || []).length,
      },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "ExperienceActionPlanCreated", {
      actionPlanId: actionPlan.id,
      issueId: issue.id,
      issueNumber: issue.issueNumber,
      priority: actionPlan.priority,
      materializedTaskId,
    });

    return actionPlan;
  }

  public async approveActionPlan(
    workspaceId: string,
    id: string,
    userId: string,
    input: ApproveActionPlanInput
  ) {
    const plan = await prisma.customerExperienceActionPlan.findFirst({
      where: { id, workspaceId },
    });
    if (!plan) {
      throw new HttpError(404, `Action plan '${id}' not found.`);
    }

    const updated = await prisma.customerExperienceActionPlan.update({
      where: { id: plan.id },
      data: {
        approvalStatus: input.approvalStatus,
        approvedByUserId: userId,
        approvedAt: new Date(),
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "EXPERIENCE_ACTION_PLAN_APPROVAL",
      entityType: "CustomerExperienceActionPlan",
      entityId: plan.id,
      metadata: { approvalStatus: input.approvalStatus, notes: input.notes },
    });

    return updated;
  }

  public async updateActionPlan(workspaceId: string, id: string, input: UpdateActionPlanInput, actorUserId?: string) {
    const plan = await prisma.customerExperienceActionPlan.findFirst({
      where: { id, workspaceId },
      include: { issue: true },
    });
    if (!plan) {
      throw new HttpError(404, `Action plan '${id}' not found.`);
    }

    const isCompleted = input.status === "COMPLETED";

    const updated = await prisma.customerExperienceActionPlan.update({
      where: { id: plan.id },
      data: {
        ...(input.status ? { status: input.status } : {}),
        ...(input.title ? { title: input.title } : {}),
        ...(input.description ? { description: input.description } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
        ...(input.dueDate ? { dueDate: new Date(input.dueDate) } : {}),
        ...(input.milestones ? { milestones: input.milestones as any } : {}),
        ...(input.completionEvidence ? { completionEvidence: input.completionEvidence } : {}),
        ...(isCompleted ? { completedAt: new Date() } : {}),
      },
    });

    if (plan.materializedTaskId && isCompleted) {
      await prisma.customerSuccessTask.update({
        where: { id: plan.materializedTaskId },
        data: {
          status: "RESOLVED",
          resolvedAt: new Date(),
          resolutionNotes: "Resolved via Customer Experience Action Plan completion.",
        },
      });
    }

    if (isCompleted) {
      await auditLogService.recordEvent({
        workspaceId,
        actorUserId,
        action: "EXPERIENCE_ACTION_PLAN_COMPLETED",
        entityType: "CustomerExperienceActionPlan",
        entityId: plan.id,
        metadata: { issueId: plan.issueId },
      });

      await customerExperienceEventService.publishEvent(workspaceId, "ExperienceActionCompleted", {
        actionPlanId: plan.id,
        issueId: plan.issueId,
        completedAt: updated.completedAt?.toISOString(),
      });
    }

    return updated;
  }

  /**
   * Evidence-based outcome verification comparing equivalent pre-action and post-action
   * metric windows, documenting any insufficient-data limitations honestly.
   */
  public async verifyActionOutcome(
    workspaceId: string,
    id: string,
    userId: string,
    input: VerifyActionOutcomeInput
  ) {
    const plan = await prisma.customerExperienceActionPlan.findFirst({
      where: { id, workspaceId },
      include: { issue: true },
    });
    if (!plan) {
      throw new HttpError(404, `Action plan '${id}' not found.`);
    }

    const anchorDate = plan.completedAt || plan.createdAt;
    const windowMs = (input.windowDays || 30) * 24 * 60 * 60 * 1000;

    const preStart = new Date(anchorDate.getTime() - windowMs);
    const preEnd = new Date(anchorDate.getTime());
    const postStart = new Date(anchorDate.getTime());
    const postEnd = new Date(Math.min(Date.now(), anchorDate.getTime() + windowMs));

    const [preEval, postEval] = await Promise.all([
      customerExperienceMetricsService.evaluateMetrics(
        workspaceId,
        {
          metricType: input.metricType,
          evaluationWindow: "CUSTOM",
          startDate: preStart.toISOString(),
          endDate: preEnd.toISOString(),
          customerAccountId: plan.issue.customerAccountId || undefined,
          comparePrevious: false,
        },
        { skipAuditPersist: true }
      ),
      customerExperienceMetricsService.evaluateMetrics(
        workspaceId,
        {
          metricType: input.metricType,
          evaluationWindow: "CUSTOM",
          startDate: postStart.toISOString(),
          endDate: postEnd.toISOString(),
          customerAccountId: plan.issue.customerAccountId || undefined,
          comparePrevious: false,
        },
        { skipAuditPersist: true }
      ),
    ]);

    const limitations: string[] = [];
    if (preEval.status !== "VALID") {
      limitations.push(`Pre-action window (${preEval.sampleCount} samples) returned ${preEval.status}.`);
    }
    if (postEval.status !== "VALID") {
      limitations.push(`Post-action window (${postEval.sampleCount} samples) returned ${postEval.status}.`);
    }

    let verdict: "IMPROVED" | "UNCHANGED" | "WORSENED" | "INSUFFICIENT_DATA" = "INSUFFICIENT_DATA";
    let delta: number | null = null;

    if (preEval.score !== null && postEval.score !== null) {
      delta = Math.round((postEval.score - preEval.score) * 10) / 10;
      if (delta > 0) verdict = "IMPROVED";
      else if (delta < 0) verdict = "WORSENED";
      else verdict = "UNCHANGED";
    }

    const verification = {
      metricType: input.metricType,
      windowDays: input.windowDays,
      anchorDate: anchorDate.toISOString(),
      preWindow: {
        startDate: preStart.toISOString(),
        endDate: preEnd.toISOString(),
        status: preEval.status,
        sampleCount: preEval.sampleCount,
        score: preEval.score,
      },
      postWindow: {
        startDate: postStart.toISOString(),
        endDate: postEnd.toISOString(),
        status: postEval.status,
        sampleCount: postEval.sampleCount,
        score: postEval.score,
      },
      delta,
      verdict,
      limitations,
      verificationNotes: input.verificationNotes || null,
      verifiedByUserId: userId,
      verifiedAt: new Date().toISOString(),
    };

    const updated = await prisma.customerExperienceActionPlan.update({
      where: { id: plan.id },
      data: {
        outcomeVerification: verification as any,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "EXPERIENCE_OUTCOME_VERIFIED",
      entityType: "CustomerExperienceActionPlan",
      entityId: plan.id,
      metadata: {
        issueId: plan.issueId,
        verdict,
        metricType: input.metricType,
        delta,
      },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "ExperienceOutcomeVerified", {
      actionPlanId: plan.id,
      issueId: plan.issueId,
      metricType: input.metricType,
      verdict,
      delta,
    });

    return updated;
  }
}

export const customerExperienceIssueService = new CustomerExperienceIssueService();
