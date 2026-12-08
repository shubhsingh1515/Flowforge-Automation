import crypto from "crypto";
import { FastifyInstance } from "fastify";
import { prisma } from "@flowforge/database";
import { hashPassword, verifyPassword } from "../utils/auth.js";
import { hashPortalToken } from "../plugins/portalAuth.js";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";

export const externalCustomerAuthService = {
  async inviteMember(
    workspaceId: string,
    portalId: string,
    actorUserId: string,
    input: {
      customerAccountId: string;
      email: string;
      name?: string;
      role: string;
      customPermissions?: string[];
      expiresInDays?: number;
    }
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: portalId, workspaceId },
    });
    if (!portal) {
      throw Object.assign(new Error("Customer portal not found"), { statusCode: 404 });
    }

    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw Object.assign(new Error("Customer account not found in workspace"), { statusCode: 404 });
    }

    const normalizedEmail = input.email.trim().toLowerCase();

    // Revoke any prior pending invitations for this same email+portal+account
    await prisma.externalCustomerInvitation.updateMany({
      where: {
        workspaceId,
        portalId,
        customerAccountId: account.id,
        email: normalizedEmail,
        status: "PENDING",
      },
      data: { status: "REVOKED", revokedAt: new Date(), revokedByUserId: actorUserId },
    });

    const rawToken = `ffp_inv_${crypto.randomBytes(24).toString("hex")}`;
    const tokenHash = hashPortalToken(rawToken);
    const expiresAt = new Date(Date.now() + (input.expiresInDays || 7) * 24 * 60 * 60 * 1000);

    const invitation = await prisma.externalCustomerInvitation.create({
      data: {
        workspaceId,
        portalId,
        customerAccountId: account.id,
        email: normalizedEmail,
        name: input.name?.trim() || null,
        role: input.role,
        customPermissions: input.customPermissions || [],
        tokenHash,
        status: "PENDING",
        expiresAt,
        invitedByUserId: actorUserId,
      },
      include: {
        customerAccount: { select: { id: true, name: true, slug: true } },
        portal: { select: { id: true, name: true, slug: true } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "EXTERNAL_CUSTOMER_INVITED",
      entityType: "ExternalCustomerInvitation",
      entityId: invitation.id,
      metadata: { portalId, customerAccountId: account.id, email: normalizedEmail, role: input.role },
    });

    await outboxService.enqueueEvent({
      workspaceId,
      eventType: "customer_portal.invitation_created",
      payload: {
        invitationId: invitation.id,
        portalId,
        customerAccountId: account.id,
        email: normalizedEmail,
        role: input.role,
      },
    });

    return {
      invitation: { ...invitation, tokenHash: undefined },
      inviteToken: rawToken,
      acceptUrl: `/portal/accept-invitation?token=${rawToken}&portal=${portal.slug}`,
    };
  },

  async listInvitations(workspaceId: string, portalId: string) {
    const items = await prisma.externalCustomerInvitation.findMany({
      where: { workspaceId, portalId },
      orderBy: { createdAt: "desc" },
      include: {
        customerAccount: { select: { id: true, name: true } },
      },
    });
    return items.map((inv) => ({ ...inv, tokenHash: undefined }));
  },

  async revokeInvitation(workspaceId: string, portalId: string, invitationId: string, actorUserId: string) {
    const inv = await prisma.externalCustomerInvitation.findFirst({
      where: { id: invitationId, workspaceId, portalId },
    });
    if (!inv) {
      throw Object.assign(new Error("Invitation not found"), { statusCode: 404 });
    }
    if (inv.status !== "PENDING") {
      throw Object.assign(new Error(`Cannot revoke invitation in status '${inv.status}'`), { statusCode: 400 });
    }
    const updated = await prisma.externalCustomerInvitation.update({
      where: { id: inv.id },
      data: { status: "REVOKED", revokedAt: new Date(), revokedByUserId: actorUserId },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "EXTERNAL_CUSTOMER_INVITATION_REVOKED",
      entityType: "ExternalCustomerInvitation",
      entityId: inv.id,
      metadata: { portalId, email: inv.email },
    });

    return { ...updated, tokenHash: undefined };
  },

  async issuePortalSession(
    fastify: FastifyInstance,
    params: {
      workspaceId: string;
      portalId: string;
      portalSlug: string;
      customerAccountId: string;
      identityId: string;
      ipAddress?: string;
      userAgent?: string;
      ttlHours?: number;
    }
  ) {
    const sessionId = crypto.randomUUID();
    const ttlHours = params.ttlHours || 24;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    const token = fastify.jwt.sign(
      {
        tokenType: "EXTERNAL_PORTAL",
        sessionId,
        identityId: params.identityId,
        portalId: params.portalId,
        customerAccountId: params.customerAccountId,
        workspaceId: params.workspaceId,
      },
      { expiresIn: `${ttlHours}h` }
    );

    const session = await prisma.externalCustomerSession.create({
      data: {
        id: sessionId,
        workspaceId: params.workspaceId,
        portalId: params.portalId,
        identityId: params.identityId,
        tokenHash: hashPortalToken(token),
        expiresAt,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
    });

    return { token, session };
  },

  async acceptInvitation(
    fastify: FastifyInstance,
    input: {
      token: string;
      name: string;
      password: string;
      locale?: string;
      timezone?: string;
    },
    meta?: { ipAddress?: string; userAgent?: string }
  ) {
    const tokenHash = hashPortalToken(input.token);
    const inv = await prisma.externalCustomerInvitation.findUnique({
      where: { tokenHash },
      include: { portal: true, customerAccount: true },
    });

    if (!inv) {
      throw Object.assign(new Error("Invalid invitation token"), { statusCode: 400 });
    }
    if (inv.status === "REVOKED") {
      throw Object.assign(new Error("This invitation has been revoked"), { statusCode: 403 });
    }
    if (inv.status === "ACCEPTED") {
      throw Object.assign(new Error("This invitation has already been accepted"), { statusCode: 409 });
    }
    if (inv.expiresAt < new Date()) {
      await prisma.externalCustomerInvitation.update({
        where: { id: inv.id },
        data: { status: "EXPIRED" },
      });
      throw Object.assign(new Error("This invitation has expired"), { statusCode: 410 });
    }
    if (inv.portal.status === "ARCHIVED" || inv.portal.status === "DRAFT") {
      throw Object.assign(new Error("Portal is not active"), { statusCode: 403 });
    }

    const passwordHash = hashPassword(input.password);
    const email = inv.email.toLowerCase();

    const identity = await prisma.externalCustomerIdentity.upsert({
      where: {
        workspaceId_email: {
          workspaceId: inv.workspaceId,
          email,
        },
      },
      update: {
        name: input.name.trim(),
        passwordHash,
        emailVerified: true,
        status: "ACTIVE",
        locale: input.locale || inv.portal.defaultLocale || "en-US",
        timezone: input.timezone || inv.portal.defaultTimezone || "UTC",
        lastLoginAt: new Date(),
      },
      create: {
        workspaceId: inv.workspaceId,
        email,
        name: input.name.trim(),
        passwordHash,
        emailVerified: true,
        status: "ACTIVE",
        locale: input.locale || inv.portal.defaultLocale || "en-US",
        timezone: input.timezone || inv.portal.defaultTimezone || "UTC",
        lastLoginAt: new Date(),
      },
    });

    const membership = await prisma.externalCustomerMembership.upsert({
      where: {
        portalId_customerAccountId_identityId: {
          portalId: inv.portalId,
          customerAccountId: inv.customerAccountId,
          identityId: identity.id,
        },
      },
      update: {
        role: inv.role,
        customPermissions: inv.customPermissions as any,
        status: "ACTIVE",
        suspendedReason: null,
        lastAccessedAt: new Date(),
      },
      create: {
        workspaceId: inv.workspaceId,
        portalId: inv.portalId,
        customerAccountId: inv.customerAccountId,
        identityId: identity.id,
        role: inv.role,
        customPermissions: inv.customPermissions as any,
        status: "ACTIVE",
        invitedByUserId: inv.invitedByUserId,
        lastAccessedAt: new Date(),
      },
    });

    await prisma.externalCustomerInvitation.update({
      where: { id: inv.id },
      data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedById: identity.id },
    });

    const policy = (inv.portal.accessPolicy as Record<string, any>) || {};
    const { token } = await this.issuePortalSession(fastify, {
      workspaceId: inv.workspaceId,
      portalId: inv.portalId,
      portalSlug: inv.portal.slug,
      customerAccountId: inv.customerAccountId,
      identityId: identity.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      ttlHours: Number(policy.sessionTimeoutHours) || 24,
    });

    await prisma.customerPortalAnalyticsEvent.create({
      data: {
        workspaceId: inv.workspaceId,
        portalId: inv.portalId,
        customerAccountId: inv.customerAccountId,
        identityId: identity.id,
        eventType: "LOGIN_SUCCESS",
        metadata: { via: "INVITATION_ACCEPTANCE" },
      },
    });

    return {
      token,
      portal: {
        id: inv.portal.id,
        slug: inv.portal.slug,
        name: inv.portal.name,
        brandingConfig: inv.portal.brandingConfig,
      },
      customerAccount: {
        id: inv.customerAccount.id,
        name: inv.customerAccount.name,
        slug: inv.customerAccount.slug,
      },
      identity: {
        id: identity.id,
        email: identity.email,
        name: identity.name,
        locale: identity.locale,
        timezone: identity.timezone,
      },
      membership: {
        id: membership.id,
        role: membership.role,
        status: membership.status,
      },
    };
  },

  async login(
    fastify: FastifyInstance,
    input: {
      portalSlug: string;
      email: string;
      password: string;
      customerAccountId?: string;
    },
    meta?: { ipAddress?: string; userAgent?: string }
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { slug: input.portalSlug },
    });

    if (!portal || portal.status === "ARCHIVED" || portal.status === "DRAFT") {
      throw Object.assign(new Error("Invalid credentials or portal unavailable"), { statusCode: 401 });
    }

    if (portal.maintenanceMode || portal.status === "MAINTENANCE") {
      throw Object.assign(
        new Error(portal.maintenanceMessage || "Portal is undergoing maintenance."),
        { statusCode: 503 }
      );
    }

    const email = input.email.trim().toLowerCase();
    const identity = await prisma.externalCustomerIdentity.findUnique({
      where: {
        workspaceId_email: {
          workspaceId: portal.workspaceId,
          email,
        },
      },
    });

    if (!identity || !identity.passwordHash) {
      throw Object.assign(new Error("Invalid email or password"), { statusCode: 401 });
    }

    if (identity.status !== "ACTIVE") {
      throw Object.assign(new Error("External customer account is suspended or deactivated"), {
        statusCode: 403,
      });
    }

    if (identity.lockedUntil && identity.lockedUntil > new Date()) {
      throw Object.assign(new Error("Account temporarily locked due to repeated failed attempts"), {
        statusCode: 429,
      });
    }

    const valid = verifyPassword(input.password, identity.passwordHash);
    if (!valid) {
      const nextAttempts = identity.failedLoginAttempts + 1;
      await prisma.externalCustomerIdentity.update({
        where: { id: identity.id },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil: nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      await prisma.customerPortalAnalyticsEvent.create({
        data: {
          workspaceId: portal.workspaceId,
          portalId: portal.id,
          identityId: identity.id,
          eventType: "LOGIN_FAILURE",
          metadata: { reason: "INVALID_PASSWORD" },
        },
      });
      throw Object.assign(new Error("Invalid email or password"), { statusCode: 401 });
    }

    const activeMemberships = await prisma.externalCustomerMembership.findMany({
      where: {
        portalId: portal.id,
        identityId: identity.id,
        status: "ACTIVE",
        ...(input.customerAccountId ? { customerAccountId: input.customerAccountId } : {}),
      },
      include: {
        customerAccount: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    if (activeMemberships.length === 0) {
      throw Object.assign(
        new Error("No active customer account membership found for this portal"),
        { statusCode: 403 }
      );
    }

    const activeMembership = activeMemberships[0];

    await prisma.externalCustomerIdentity.update({
      where: { id: identity.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    await prisma.externalCustomerMembership.update({
      where: { id: activeMembership.id },
      data: { lastAccessedAt: new Date() },
    });

    const policy = (portal.accessPolicy as Record<string, any>) || {};
    const { token } = await this.issuePortalSession(fastify, {
      workspaceId: portal.workspaceId,
      portalId: portal.id,
      portalSlug: portal.slug,
      customerAccountId: activeMembership.customerAccountId,
      identityId: identity.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      ttlHours: Number(policy.sessionTimeoutHours) || 24,
    });

    await prisma.customerPortalAnalyticsEvent.create({
      data: {
        workspaceId: portal.workspaceId,
        portalId: portal.id,
        customerAccountId: activeMembership.customerAccountId,
        identityId: identity.id,
        eventType: "LOGIN_SUCCESS",
        metadata: { via: "PASSWORD" },
      },
    });

    return {
      token,
      portal: {
        id: portal.id,
        slug: portal.slug,
        name: portal.name,
        brandingConfig: portal.brandingConfig,
      },
      customerAccount: activeMembership.customerAccount,
      availableAccounts: activeMemberships.map((m) => m.customerAccount),
      identity: {
        id: identity.id,
        email: identity.email,
        name: identity.name,
        locale: identity.locale,
        timezone: identity.timezone,
      },
      membership: {
        id: activeMembership.id,
        role: activeMembership.role,
        status: activeMembership.status,
      },
    };
  },

  async logout(sessionId: string) {
    await prisma.externalCustomerSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  },

  async requestPasswordReset(portalSlug: string, email: string) {
    const portal = await prisma.customerPortal.findFirst({ where: { slug: portalSlug } });
    if (!portal) {
      return { accepted: true };
    }
    const normalized = email.trim().toLowerCase();
    const identity = await prisma.externalCustomerIdentity.findUnique({
      where: { workspaceId_email: { workspaceId: portal.workspaceId, email: normalized } },
    });
    if (!identity || identity.status !== "ACTIVE") {
      return { accepted: true };
    }

    const rawToken = `ffp_rst_${crypto.randomBytes(20).toString("hex")}`;
    await prisma.externalCustomerIdentity.update({
      where: { id: identity.id },
      data: {
        resetTokenHash: hashPortalToken(rawToken),
        resetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    await outboxService.enqueueEvent({
      workspaceId: portal.workspaceId,
      eventType: "customer_portal.password_reset_requested",
      payload: {
        portalId: portal.id,
        identityId: identity.id,
        email: normalized,
      },
    });

    return {
      accepted: true,
      // Returned in non-production/API workflow test environments only when SMTP isn't wired
      ...(process.env.NODE_ENV !== "production" ? { resetTokenPreview: rawToken } : {}),
    };
  },

  async completePasswordReset(token: string, newPassword: string) {
    const resetTokenHash = hashPortalToken(token);
    const identity = await prisma.externalCustomerIdentity.findFirst({
      where: {
        resetTokenHash,
        resetTokenExpiresAt: { gt: new Date() },
      },
    });
    if (!identity) {
      throw Object.assign(new Error("Invalid or expired password reset token"), { statusCode: 400 });
    }

    const passwordHash = hashPassword(newPassword);
    await prisma.$transaction([
      prisma.externalCustomerIdentity.update({
        where: { id: identity.id },
        data: {
          passwordHash,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      prisma.externalCustomerSession.updateMany({
        where: { identityId: identity.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { reset: true };
  },
};
