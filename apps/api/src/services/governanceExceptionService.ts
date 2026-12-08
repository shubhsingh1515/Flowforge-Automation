import { prisma } from "@flowforge/database";
import { policyCacheService } from "./policyCacheService.js";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";

export const governanceExceptionService = {
  async listExceptions(workspaceId: string, status?: string, policyId?: string) {
    // Automatically mark expired exceptions before querying
    await prisma.governancePolicyException.updateMany({
      where: {
        workspaceId,
        status: "APPROVED",
        expiresAt: { lt: new Date() },
      },
      data: { status: "EXPIRED" },
    });

    return prisma.governancePolicyException.findMany({
      where: {
        workspaceId,
        ...(status && status !== "ALL" ? { status } : {}),
        ...(policyId ? { policyId } : {}),
      },
      include: {
        policy: { select: { id: true, name: true, slug: true, category: true, isWaivable: true } },
        workflow: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  },

  async requestException(
    workspaceId: string,
    requestedByUserId: string,
    input: {
      policyId: string;
      workflowId?: string;
      environmentId?: string;
      scopeType?: string;
      scopeTargetId?: string;
      justification: string;
      riskAcknowledgement: string;
      compensatingControls: string;
      expiresAt: string;
      idempotencyKey?: string;
    }
  ) {
    if (input.idempotencyKey) {
      const existing = await prisma.governancePolicyException.findFirst({
        where: { workspaceId, idempotencyKey: input.idempotencyKey },
      });
      if (existing) return existing;
    }

    const policy = await prisma.governancePolicy.findFirst({
      where: { id: input.policyId, workspaceId },
    });
    if (!policy) {
      throw Object.assign(new Error("Governance policy not found in workspace"), { statusCode: 404 });
    }
    if (!policy.isWaivable) {
      throw Object.assign(
        new Error(`Critical policy '${policy.name}' is marked non-waivable and cannot be granted an exception.`),
        { statusCode: 403 }
      );
    }

    const expDate = new Date(input.expiresAt);
    if (isNaN(expDate.getTime()) || expDate <= new Date()) {
      throw Object.assign(new Error("Policy exceptions must specify a valid future expiration timestamp."), {
        statusCode: 400,
      });
    }

    if (input.workflowId) {
      const wf = await prisma.workflow.findFirst({ where: { id: input.workflowId, workspaceId } });
      if (!wf) throw Object.assign(new Error("Workflow not found in workspace"), { statusCode: 404 });
    }

    const exc = await prisma.governancePolicyException.create({
      data: {
        workspaceId,
        policyId: policy.id,
        workflowId: input.workflowId || null,
        environmentId: input.environmentId || null,
        scopeType: input.scopeType || "WORKFLOW",
        scopeTargetId: input.scopeTargetId || input.workflowId || input.environmentId || null,
        justification: input.justification,
        riskAcknowledgement: input.riskAcknowledgement,
        compensatingControls: input.compensatingControls,
        status: "PENDING",
        requestedByUserId,
        expiresAt: expDate,
        idempotencyKey: input.idempotencyKey || null,
      },
      include: {
        policy: { select: { id: true, name: true, slug: true } },
        workflow: { select: { id: true, name: true } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: requestedByUserId,
      action: "GOVERNANCE_EXCEPTION_REQUESTED",
      entityType: "GovernancePolicyException",
      entityId: exc.id,
      metadata: { policyId: policy.id, workflowId: input.workflowId, expiresAt: expDate.toISOString() },
    });

    return exc;
  },

  async decideException(
    workspaceId: string,
    exceptionId: string,
    approverUserId: string,
    approverRole: string,
    input: { decision: "APPROVED" | "REJECTED"; reason?: string }
  ) {
    if (approverRole !== "OWNER" && approverRole !== "ADMIN") {
      throw Object.assign(new Error("Only workspace OWNER or ADMIN may decide policy exceptions."), { statusCode: 403 });
    }

    const exc = await prisma.governancePolicyException.findFirst({
      where: { id: exceptionId, workspaceId },
      include: { policy: true },
    });
    if (!exc) {
      throw Object.assign(new Error("Policy exception request not found"), { statusCode: 404 });
    }
    if (exc.status !== "PENDING") {
      throw Object.assign(new Error(`Exception is already '${exc.status}'.`), { statusCode: 409 });
    }
    if (!exc.policy.isWaivable && input.decision === "APPROVED") {
      throw Object.assign(new Error("Cannot approve exception for non-waivable critical policy."), { statusCode: 403 });
    }
    if (exc.requestedByUserId === approverUserId && input.decision === "APPROVED") {
      throw Object.assign(new Error("Separation of Duties: requester cannot approve their own policy exception."), {
        statusCode: 403,
      });
    }
    if (exc.expiresAt <= new Date() && input.decision === "APPROVED") {
      await prisma.governancePolicyException.update({ where: { id: exc.id }, data: { status: "EXPIRED" } });
      throw Object.assign(new Error("Exception request expiration date has already passed."), { statusCode: 410 });
    }

    const updated = await prisma.governancePolicyException.update({
      where: { id: exc.id },
      data: {
        status: input.decision,
        approvedByUserId: approverUserId,
        approvedAt: new Date(),
        ...(input.decision === "REJECTED" && input.reason ? { revokedReason: input.reason } : {}),
      },
    });

    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: approverUserId,
      action: `GOVERNANCE_EXCEPTION_${input.decision}`,
      entityType: "GovernancePolicyException",
      entityId: exc.id,
      metadata: { policyId: exc.policyId, reason: input.reason },
    });

    return updated;
  },

  async revokeException(workspaceId: string, exceptionId: string, actorUserId: string, reason?: string) {
    const exc = await prisma.governancePolicyException.findFirst({
      where: { id: exceptionId, workspaceId },
    });
    if (!exc) {
      throw Object.assign(new Error("Policy exception not found"), { statusCode: 404 });
    }
    const updated = await prisma.governancePolicyException.update({
      where: { id: exc.id },
      data: {
        status: "REVOKED",
        revokedByUserId: actorUserId,
        revokedAt: new Date(),
        revokedReason: reason || "Revoked by governance administrator",
      },
    });

    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "GOVERNANCE_EXCEPTION_REVOKED",
      entityType: "GovernancePolicyException",
      entityId: exc.id,
      metadata: { reason },
    });

    await outboxService.enqueueEvent({
      workspaceId,
      eventType: "governance.exception_revoked",
      payload: { exceptionId: exc.id, policyId: exc.policyId },
    });

    return updated;
  },
};
