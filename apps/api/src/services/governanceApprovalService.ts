import { prisma } from "@flowforge/database";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";
import { workflowRiskService } from "./workflowRiskService.js";

export const governanceApprovalService = {
  async listApprovalRequests(workspaceId: string, status?: string, workflowId?: string) {
    // Auto-expire overdue pending requests deterministically
    await prisma.governanceApprovalRequest.updateMany({
      where: {
        workspaceId,
        status: "PENDING",
        expiresAt: { lt: new Date() },
      },
      data: { status: "EXPIRED" },
    });

    return prisma.governanceApprovalRequest.findMany({
      where: {
        workspaceId,
        ...(status && status !== "ALL" ? { status } : {}),
        ...(workflowId ? { workflowId } : {}),
      },
      include: {
        workflow: { select: { id: true, name: true, status: true } },
        decisions: { orderBy: { decidedAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  },

  async createApprovalRequest(
    workspaceId: string,
    requestedByUserId: string,
    input: {
      workflowId?: string;
      workflowVersionId?: string;
      releaseArtifactId?: string;
      environmentId?: string;
      actionType: string;
      title: string;
      justification?: string;
      minimumApprovals?: number;
      requireSeparationOfDuties?: boolean;
      requiredApproverRoles?: string[];
      expiresInHours?: number;
      idempotencyKey?: string;
    }
  ) {
    if (input.idempotencyKey) {
      const existing = await prisma.governanceApprovalRequest.findFirst({
        where: { workspaceId, idempotencyKey: input.idempotencyKey },
        include: { decisions: true },
      });
      if (existing) return existing;
    }

    let versionId = input.workflowVersionId || null;
    let versionNumber: number | null = null;
    let riskLevel = "MEDIUM";
    let evidenceSnapshot: any = {};

    if (input.workflowId) {
      const wf = await prisma.workflow.findFirst({
        where: { id: input.workflowId, workspaceId },
        include: { versions: { orderBy: { version: "desc" }, take: 5 } },
      });
      if (!wf) throw Object.assign(new Error("Workflow not found in workspace"), { statusCode: 404 });
      const ver = versionId ? wf.versions.find((v) => v.id === versionId) : wf.versions[0];
      if (ver) {
        versionId = ver.id;
        versionNumber = ver.version;
      }

      const risk = await workflowRiskService.evaluateAndPersistForWorkflow(workspaceId, wf.id);
      riskLevel = risk.riskLevel;
      evidenceSnapshot = {
        riskScore: risk.riskScore,
        riskLevel: risk.riskLevel,
        riskFactors: risk.riskFactors,
        workflowVersionNumber: versionNumber,
      };
    }

    const expiresAt = new Date(Date.now() + (input.expiresInHours || 72) * 60 * 60 * 1000);

    const req = await prisma.governanceApprovalRequest.create({
      data: {
        workspaceId,
        workflowId: input.workflowId || null,
        workflowVersionId: versionId,
        workflowVersionNumber: versionNumber,
        releaseArtifactId: input.releaseArtifactId || null,
        environmentId: input.environmentId || null,
        actionType: input.actionType,
        title: input.title,
        justification: input.justification,
        riskLevel,
        requestedByUserId,
        status: "PENDING",
        minimumApprovals: input.minimumApprovals || 1,
        currentApprovalsCount: 0,
        requireSeparationOfDuties: input.requireSeparationOfDuties ?? true,
        requiredApproverRoles: input.requiredApproverRoles || ["OWNER", "ADMIN"],
        evidenceSnapshot,
        expiresAt,
        idempotencyKey: input.idempotencyKey || null,
      },
      include: { decisions: true },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: requestedByUserId,
      action: "GOVERNANCE_APPROVAL_REQUESTED",
      entityType: "GovernanceApprovalRequest",
      entityId: req.id,
      metadata: {
        workflowId: req.workflowId,
        workflowVersionId: req.workflowVersionId,
        releaseArtifactId: req.releaseArtifactId,
        actionType: req.actionType,
      },
    });

    return req;
  },

  async decideApprovalRequest(
    workspaceId: string,
    requestId: string,
    approverUserId: string,
    approverRole: string,
    input: {
      decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
      comment?: string;
      evidenceAttachment?: Record<string, any>;
    }
  ) {
    const req = await prisma.governanceApprovalRequest.findFirst({
      where: { id: requestId, workspaceId },
      include: { decisions: true },
    });
    if (!req) {
      throw Object.assign(new Error("Governance approval request not found"), { statusCode: 404 });
    }
    if (req.status !== "PENDING") {
      throw Object.assign(new Error(`Approval request is already '${req.status}' and decisions are immutable.`), {
        statusCode: 409,
      });
    }
    if (req.expiresAt < new Date()) {
      await prisma.governanceApprovalRequest.update({
        where: { id: req.id },
        data: { status: "EXPIRED" },
      });
      throw Object.assign(new Error("Approval request has expired"), { statusCode: 410 });
    }

    // Separation of Duties Enforcement
    if (req.requireSeparationOfDuties && req.requestedByUserId === approverUserId) {
      throw Object.assign(
        new Error("Separation of Duties violation: requester cannot approve or decide their own governance request."),
        { statusCode: 403 }
      );
    }

    if (req.requiredApproverRoles.length > 0 && !req.requiredApproverRoles.includes(approverRole)) {
      throw Object.assign(
        new Error(`Role '${approverRole}' is not authorized to decide this request. Required: ${req.requiredApproverRoles.join(", ")}`),
        { statusCode: 403 }
      );
    }

    const alreadyDecided = req.decisions.some((d) => d.approverUserId === approverUserId);
    if (alreadyDecided) {
      throw Object.assign(new Error("You have already recorded an immutable decision on this approval request."), {
        statusCode: 409,
      });
    }

    const stepNumber = req.decisions.length + 1;
    const nextApprovalsCount =
      input.decision === "APPROVED" ? req.currentApprovalsCount + 1 : req.currentApprovalsCount;
    const nextStatus =
      input.decision === "REJECTED"
        ? "REJECTED"
        : input.decision === "CHANGES_REQUESTED"
        ? "CHANGES_REQUESTED"
        : nextApprovalsCount >= req.minimumApprovals
        ? "APPROVED"
        : "PENDING";

    const updated = await prisma.$transaction(async (tx) => {
      await tx.governanceApprovalDecision.create({
        data: {
          workspaceId,
          approvalRequestId: req.id,
          approverUserId,
          approverRole,
          decision: input.decision,
          comment: input.comment || null,
          evidenceAttachment: input.evidenceAttachment || undefined,
          stepNumber,
        },
      });

      return tx.governanceApprovalRequest.update({
        where: { id: req.id },
        data: {
          currentApprovalsCount: nextApprovalsCount,
          status: nextStatus,
          ...(nextStatus !== "PENDING" ? { decidedAt: new Date() } : {}),
        },
        include: { decisions: { orderBy: { decidedAt: "asc" } } },
      });
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: approverUserId,
      action: `GOVERNANCE_APPROVAL_${input.decision}`,
      entityType: "GovernanceApprovalRequest",
      entityId: req.id,
      metadata: { nextStatus, stepNumber, workflowVersionId: req.workflowVersionId },
    });

    await outboxService.enqueueEvent({
      workspaceId,
      eventType: `governance.approval_${nextStatus.toLowerCase()}`,
      payload: {
        approvalRequestId: req.id,
        workflowId: req.workflowId,
        status: nextStatus,
      },
    });

    return updated;
  },

  /**
   * Automatically invalidates stale approvals bound to older versions when workflow graph changes.
   */
  async invalidateApprovalsForChangedWorkflow(workspaceId: string, workflowId: string, reason: string) {
    const res = await prisma.governanceApprovalRequest.updateMany({
      where: {
        workspaceId,
        workflowId,
        status: { in: ["PENDING", "APPROVED"] },
      },
      data: {
        status: "INVALIDATED",
        invalidatedReason: reason,
      },
    });
    return res.count;
  },
};
