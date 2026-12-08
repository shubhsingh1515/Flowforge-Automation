import { prisma } from "@flowforge/database";
import { auditLogService } from "./auditLog.js";

export const customerPortalPermissionService = {
  async listMemberships(workspaceId: string, portalId: string, customerAccountId?: string) {
    return prisma.externalCustomerMembership.findMany({
      where: {
        workspaceId,
        portalId,
        ...(customerAccountId ? { customerAccountId } : {}),
      },
      include: {
        identity: {
          select: {
            id: true,
            email: true,
            name: true,
            status: true,
            locale: true,
            timezone: true,
            lastLoginAt: true,
          },
        },
        customerAccount: {
          select: { id: true, name: true, slug: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async updateMembership(
    workspaceId: string,
    portalId: string,
    membershipId: string,
    actorId: string,
    input: {
      role?: string;
      status?: string;
      suspendedReason?: string | null;
      customPermissions?: string[];
    },
    actorContext?: { isExternal?: boolean; role?: string; identityId?: string; customerAccountId?: string }
  ) {
    const existing = await prisma.externalCustomerMembership.findFirst({
      where: {
        id: membershipId,
        workspaceId,
        portalId,
        ...(actorContext?.customerAccountId ? { customerAccountId: actorContext.customerAccountId } : {}),
      },
    });
    if (!existing) {
      throw Object.assign(new Error("Customer membership not found"), { statusCode: 404 });
    }

    // Strict self-escalation & external admin bounds
    if (actorContext?.isExternal) {
      if (existing.identityId === actorContext.identityId && (input.role || input.customPermissions)) {
        throw Object.assign(
          new Error("External members cannot escalate or alter their own role or permissions."),
          { statusCode: 403 }
        );
      }
      if (input.role === "CUSTOMER_OWNER" && actorContext.role !== "CUSTOMER_OWNER") {
        throw Object.assign(
          new Error("Only a CUSTOMER_OWNER or internal admin may assign CUSTOMER_OWNER role."),
          { statusCode: 403 }
        );
      }
      if (existing.role === "CUSTOMER_OWNER" && actorContext.role !== "CUSTOMER_OWNER") {
        throw Object.assign(
          new Error("Only a CUSTOMER_OWNER or internal admin may modify a CUSTOMER_OWNER membership."),
          { statusCode: 403 }
        );
      }
      if (input.customPermissions && input.customPermissions.length > 0 && actorContext.role !== "CUSTOMER_OWNER") {
        throw Object.assign(
          new Error("Custom permission overrides can only be assigned by internal administrators or CUSTOMER_OWNER."),
          { statusCode: 403 }
        );
      }
    }

    const updated = await prisma.externalCustomerMembership.update({
      where: { id: existing.id },
      data: {
        ...(input.role ? { role: input.role } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.suspendedReason !== undefined ? { suspendedReason: input.suspendedReason } : {}),
        ...(input.customPermissions !== undefined ? { customPermissions: input.customPermissions } : {}),
      },
      include: {
        identity: { select: { id: true, email: true, name: true, status: true } },
        customerAccount: { select: { id: true, name: true, slug: true } },
      },
    });

    // Immediately invalidate active sessions if member is suspended or revoked
    if (input.status === "SUSPENDED" || input.status === "REVOKED") {
      await prisma.externalCustomerSession.updateMany({
        where: {
          workspaceId,
          portalId,
          identityId: existing.identityId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: actorContext?.isExternal ? undefined : actorId,
      action: "EXTERNAL_CUSTOMER_MEMBERSHIP_UPDATED",
      entityType: "ExternalCustomerMembership",
      entityId: existing.id,
      metadata: { portalId, customerAccountId: existing.customerAccountId, changes: input, actorId },
    });

    return updated;
  },

  async createResourceShare(
    workspaceId: string,
    actorUserId: string,
    input: {
      portalId: string;
      customerAccountId: string;
      resourceType: string;
      resourceId: string;
      accessLevel?: string;
      externalNotesAllowed?: boolean;
      expiresAt?: string;
    }
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: input.portalId, workspaceId },
    });
    if (!portal) {
      throw Object.assign(new Error("Customer portal not found"), { statusCode: 404 });
    }
    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw Object.assign(new Error("Customer account not found"), { statusCode: 404 });
    }

    // Verify ownership & tenant match of target resource before sharing
    if (input.resourceType === "CONTRACT") {
      const c = await prisma.customerContract.findFirst({
        where: { id: input.resourceId, workspaceId, customerAccountId: input.customerAccountId },
      });
      if (!c) throw Object.assign(new Error("Contract not found for this customer account"), { statusCode: 404 });
      if (c.dataClassification === "RESTRICTED") {
        throw Object.assign(
          new Error("RESTRICTED contracts cannot be shared externally through the customer portal."),
          { statusCode: 403 }
        );
      }
    } else if (input.resourceType === "OBJECTIVE") {
      const o = await prisma.customerSuccessObjective.findFirst({
        where: { id: input.resourceId, workspaceId, customerAccountId: input.customerAccountId },
      });
      if (!o) throw Object.assign(new Error("Objective not found for this customer account"), { statusCode: 404 });
    } else if (input.resourceType === "INITIATIVE") {
      const i = await prisma.customerStrategicInitiative.findFirst({
        where: { id: input.resourceId, workspaceId, customerAccountId: input.customerAccountId },
      });
      if (!i) throw Object.assign(new Error("Initiative not found for this customer account"), { statusCode: 404 });
    } else if (input.resourceType === "EXECUTIVE_REVIEW") {
      const r = await prisma.customerExecutiveReview.findFirst({
        where: { id: input.resourceId, workspaceId, customerAccountId: input.customerAccountId },
      });
      if (!r) throw Object.assign(new Error("Executive review not found for this customer account"), { statusCode: 404 });
    } else if (input.resourceType === "WORKFLOW") {
      const w = await prisma.workflow.findFirst({
        where: { id: input.resourceId, workspaceId },
      });
      if (!w) throw Object.assign(new Error("Workflow not found in workspace"), { statusCode: 404 });
    } else if (input.resourceType === "SURVEY") {
      const s = await prisma.customerSurveyDefinition.findFirst({
        where: { id: input.resourceId, workspaceId },
      });
      if (!s) throw Object.assign(new Error("Survey definition not found in workspace"), { statusCode: 404 });
    }

    const share = await prisma.customerPortalResourceShare.upsert({
      where: {
        portalId_customerAccountId_resourceType_resourceId: {
          portalId: input.portalId,
          customerAccountId: input.customerAccountId,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
        },
      },
      update: {
        isActive: true,
        revokedAt: null,
        accessLevel: input.accessLevel || "VIEW",
        externalNotesAllowed: input.externalNotesAllowed ?? true,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        sharedByUserId: actorUserId,
      },
      create: {
        workspaceId,
        portalId: input.portalId,
        customerAccountId: input.customerAccountId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        accessLevel: input.accessLevel || "VIEW",
        isActive: true,
        externalNotesAllowed: input.externalNotesAllowed ?? true,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        sharedByUserId: actorUserId,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "PORTAL_RESOURCE_SHARED",
      entityType: "CustomerPortalResourceShare",
      entityId: share.id,
      metadata: {
        portalId: input.portalId,
        customerAccountId: input.customerAccountId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
      },
    });

    return share;
  },

  async listResourceShares(workspaceId: string, portalId: string, customerAccountId?: string) {
    return prisma.customerPortalResourceShare.findMany({
      where: {
        workspaceId,
        portalId,
        ...(customerAccountId ? { customerAccountId } : {}),
      },
      include: {
        customerAccount: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async revokeResourceShare(workspaceId: string, shareId: string, actorUserId: string) {
    const share = await prisma.customerPortalResourceShare.findFirst({
      where: { id: shareId, workspaceId },
    });
    if (!share) {
      throw Object.assign(new Error("Resource share not found"), { statusCode: 404 });
    }
    const updated = await prisma.customerPortalResourceShare.update({
      where: { id: share.id },
      data: { isActive: false, revokedAt: new Date() },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "PORTAL_RESOURCE_SHARE_REVOKED",
      entityType: "CustomerPortalResourceShare",
      entityId: share.id,
      metadata: {
        portalId: share.portalId,
        customerAccountId: share.customerAccountId,
        resourceType: share.resourceType,
        resourceId: share.resourceId,
      },
    });

    return updated;
  },

  async getActiveShare(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    resourceType: string,
    resourceId: string
  ) {
    const now = new Date();
    return prisma.customerPortalResourceShare.findFirst({
      where: {
        workspaceId,
        portalId,
        customerAccountId,
        resourceType,
        resourceId,
        isActive: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
  },
};
