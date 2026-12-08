import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "@flowforge/database";
import {
  CreatePortalSchema,
  UpdatePortalSchema,
  InviteExternalCustomerSchema,
  AcceptExternalInvitationSchema,
  ExternalLoginSchema,
  CreateRequestFormSchema,
  SubmitPortalRequestSchema,
  CreateResourceShareSchema,
  CreateEmbedConfigSchema,
  IssueEmbedTokenSchema,
} from "@flowforge/shared";
import { authenticateRequest } from "../plugins/auth.js";
import {
  authenticateExternalCustomer,
  requireCustomerPermission,
  authenticateEmbedToken,
} from "../plugins/portalAuth.js";
import { customerPortalService } from "../services/customerPortalService.js";
import { externalCustomerAuthService } from "../services/externalCustomerAuthService.js";
import { customerPortalPermissionService } from "../services/customerPortalPermissionService.js";
import { customerRequestService } from "../services/customerRequestService.js";
import { customerPortalDocumentService } from "../services/customerPortalDocumentService.js";
import { customerPortalCollaborationService } from "../services/customerPortalCollaborationService.js";
import { customerPortalEmbedService } from "../services/customerPortalEmbedService.js";
import { customerPortalAnalyticsService } from "../services/customerPortalAnalyticsService.js";

function requireWorkspaceRoles(allowedRoles: readonly string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const role = request.authUser?.workspaceRole;
    if (!role || !allowedRoles.includes(role)) {
      return reply.status(403).send({
        error: "Forbidden",
        message: `Workspace role '${role || "NONE"}' is not authorized for this action.`,
        statusCode: 403,
      });
    }
  };
}

const WRITE_ROLES = ["OWNER", "ADMIN", "OPERATOR", "MEMBER"] as const;
const GOVERNANCE_ROLES = ["OWNER", "ADMIN"] as const;

export async function customerPortalRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // ==========================================
  // 1. INTERNAL WORKSPACE PORTAL ADMINISTRATION
  // ==========================================

  app.get(
    "/customer-portals",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Customer Portals (Admin)"], summary: "List customer portals in workspace" },
    },
    async (request, reply) => {
      const portals = await customerPortalService.listPortals(request.authUser!.workspaceId);
      return reply.send({ data: portals });
    }
  );

  app.post(
    "/customer-portals",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        summary: "Create a branded customer portal",
        body: CreatePortalSchema,
      },
    },
    async (request, reply) => {
      const portal = await customerPortalService.createPortal(
        request.authUser!.workspaceId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: portal });
    }
  );

  app.get(
    "/customer-portals/:portalId",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const portal = await customerPortalService.getPortal(
        request.authUser!.workspaceId,
        request.params.portalId
      );
      return reply.send({ data: portal });
    }
  );

  app.patch(
    "/customer-portals/:portalId",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: UpdatePortalSchema,
      },
    },
    async (request, reply) => {
      const portal = await customerPortalService.updatePortal(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.send({ data: portal });
    }
  );

  app.post(
    "/customer-portals/:portalId/domain/verify",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const result = await customerPortalService.verifyCustomDomain(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.authUser!.userId || request.authUser!.id
      );
      return reply.send({ data: result });
    }
  );

  app.get(
    "/customer-portals/:portalId/announcements",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Customer Portals (Admin)"], params: z.object({ portalId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const list = await customerPortalService.listAnnouncements(
        request.authUser!.workspaceId,
        request.params.portalId
      );
      return reply.send({ data: list });
    }
  );

  app.post(
    "/customer-portals/:portalId/announcements",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: z.object({
          title: z.string().min(2).max(200),
          body: z.string().min(2).max(5000),
          category: z.enum(["UPDATE", "MAINTENANCE", "RELEASE", "ONBOARDING"]).optional(),
          customerAccountId: z.string().uuid().optional(),
          isPublished: z.boolean().optional(),
          expiresAt: z.string().datetime().optional(),
        }),
      },
    },
    async (request, reply) => {
      const created = await customerPortalService.createAnnouncement(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: created });
    }
  );

  // Invitations & Memberships Admin
  app.get(
    "/customer-portals/:portalId/invitations",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Customer Portals (Admin)"], params: z.object({ portalId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const list = await externalCustomerAuthService.listInvitations(
        request.authUser!.workspaceId,
        request.params.portalId
      );
      return reply.send({ data: list });
    }
  );

  app.post(
    "/customer-portals/:portalId/invitations",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: InviteExternalCustomerSchema,
      },
    },
    async (request, reply) => {
      const result = await externalCustomerAuthService.inviteMember(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: result });
    }
  );

  app.post(
    "/customer-portals/:portalId/invitations/:invitationId/revoke",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), invitationId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const updated = await externalCustomerAuthService.revokeInvitation(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.params.invitationId,
        request.authUser!.userId || request.authUser!.id
      );
      return reply.send({ data: updated });
    }
  );

  app.get(
    "/customer-portals/:portalId/members",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        querystring: z.object({ customerAccountId: z.string().uuid().optional() }),
      },
    },
    async (request, reply) => {
      const members = await customerPortalPermissionService.listMemberships(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.query.customerAccountId
      );
      return reply.send({ data: members });
    }
  );

  app.patch(
    "/customer-portals/:portalId/members/:membershipId",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), membershipId: z.string().uuid() }),
        body: z.object({
          role: z.string().optional(),
          status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]).optional(),
          suspendedReason: z.string().max(500).nullable().optional(),
          customPermissions: z.array(z.string()).optional(),
        }),
      },
    },
    async (request, reply) => {
      const updated = await customerPortalPermissionService.updateMembership(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.params.membershipId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-portals/:portalId/identities/:identityId/suspend",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), identityId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const identity = await prisma.externalCustomerIdentity.findFirst({
        where: { id: request.params.identityId, workspaceId },
      });
      if (!identity) return reply.status(404).send({ error: "External identity not found" });

      await prisma.$transaction([
        prisma.externalCustomerIdentity.update({
          where: { id: identity.id },
          data: { status: "SUSPENDED" },
        }),
        prisma.externalCustomerSession.updateMany({
          where: { identityId: identity.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
      return reply.send({ data: { id: identity.id, status: "SUSPENDED" } });
    }
  );

  app.post(
    "/customer-portals/:portalId/identities/:identityId/reactivate",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), identityId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const identity = await prisma.externalCustomerIdentity.findFirst({
        where: { id: request.params.identityId, workspaceId },
      });
      if (!identity) return reply.status(404).send({ error: "External identity not found" });

      await prisma.externalCustomerIdentity.update({
        where: { id: identity.id },
        data: { status: "ACTIVE", failedLoginAttempts: 0, lockedUntil: null },
      });
      return reply.send({ data: { id: identity.id, status: "ACTIVE" } });
    }
  );

  // Resource Sharing Admin
  app.get(
    "/customer-portals/:portalId/resource-shares",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        querystring: z.object({ customerAccountId: z.string().uuid().optional() }),
      },
    },
    async (request, reply) => {
      const shares = await customerPortalPermissionService.listResourceShares(
        request.authUser!.workspaceId,
        request.params.portalId,
        request.query.customerAccountId
      );
      return reply.send({ data: shares });
    }
  );

  app.post(
    "/customer-portals/:portalId/resource-shares",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: CreateResourceShareSchema.omit({ portalId: true }),
      },
    },
    async (request, reply) => {
      const share = await customerPortalPermissionService.createResourceShare(
        request.authUser!.workspaceId,
        request.authUser!.userId || request.authUser!.id,
        { ...request.body, portalId: request.params.portalId }
      );
      return reply.status(201).send({ data: share });
    }
  );

  app.post(
    "/customer-portals/:portalId/resource-shares/:shareId/revoke",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), shareId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const share = await customerPortalPermissionService.revokeResourceShare(
        request.authUser!.workspaceId,
        request.params.shareId,
        request.authUser!.userId || request.authUser!.id
      );
      return reply.send({ data: share });
    }
  );

  // Request Forms Admin
  app.get(
    "/customer-portals/:portalId/request-forms",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Customer Portals (Admin)"], params: z.object({ portalId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const forms = await customerRequestService.listFormsAdmin(
        request.authUser!.workspaceId,
        request.params.portalId
      );
      return reply.send({ data: forms });
    }
  );

  app.post(
    "/customer-portals/:portalId/request-forms",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: CreateRequestFormSchema.omit({ portalId: true }),
      },
    },
    async (request, reply) => {
      const form = await customerRequestService.createRequestForm(
        request.authUser!.workspaceId,
        request.authUser!.userId || request.authUser!.id,
        { ...request.body, portalId: request.params.portalId }
      );
      return reply.status(201).send({ data: form });
    }
  );

  // Documents Admin
  app.get(
    "/customer-portals/:portalId/documents",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        querystring: z.object({ customerAccountId: z.string().uuid().optional() }),
      },
    },
    async (request, reply) => {
      const docs = await customerPortalDocumentService.listDocuments(
        request.authUser!.workspaceId,
        request.query.customerAccountId,
        request.params.portalId
      );
      return reply.send({ data: docs });
    }
  );

  app.post(
    "/customer-portals/:portalId/documents",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: z.object({
          customerAccountId: z.string().uuid(),
          title: z.string().min(2).max(200),
          description: z.string().max(1000).optional(),
          category: z.enum(["CONTRACT", "REPORT", "ONBOARDING", "DELIVERABLE", "INPUT_FILE"]).optional(),
          fileName: z.string().min(1).max(255),
          mimeType: z.string().min(3).max(120),
          contentBase64: z.string().min(4),
          relatedEntityType: z.string().optional(),
          relatedEntityId: z.string().optional(),
          expiresAt: z.string().datetime().optional(),
          legalHold: z.boolean().optional(),
        }),
      },
    },
    async (request, reply) => {
      const doc = await customerPortalDocumentService.uploadDocument({
        workspaceId: request.authUser!.workspaceId,
        portalId: request.params.portalId,
        ...request.body,
        uploadedByType: "INTERNAL_USER",
        uploadedById: request.authUser!.userId || request.authUser!.id,
        uploadedByName: request.authUser!.name,
      });
      return reply.status(201).send({ data: doc });
    }
  );

  app.post(
    "/customer-portals/:portalId/documents/:documentId/download-token",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), documentId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const token = await customerPortalDocumentService.issueDownloadToken({
        workspaceId: request.authUser!.workspaceId,
        documentId: request.params.documentId,
        issuedToType: "INTERNAL_USER",
        issuedToId: request.authUser!.userId || request.authUser!.id,
      });
      return reply.send({ data: token });
    }
  );

  app.post(
    "/customer-portals/:portalId/documents/:documentId/revoke",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), documentId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const res = await customerPortalDocumentService.revokeDocument(
        request.authUser!.workspaceId,
        request.params.documentId,
        request.authUser!.userId || request.authUser!.id
      );
      return reply.send({ data: res });
    }
  );

  // Admin Issue Internal/External Comments
  app.get(
    "/customer-portals/:portalId/issues/:issueId/comments",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), issueId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const comments = await customerPortalCollaborationService.listAllIssueCommentsAdmin(
        request.authUser!.workspaceId,
        request.params.issueId
      );
      return reply.send({ data: comments });
    }
  );

  app.post(
    "/customer-portals/:portalId/issues/:issueId/comments",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), issueId: z.string().uuid() }),
        body: z.object({
          body: z.string().min(1).max(4000),
          visibility: z.enum(["EXTERNAL", "INTERNAL"]).default("EXTERNAL"),
        }),
      },
    },
    async (request, reply) => {
      const comment = await customerPortalCollaborationService.addInternalIssueComment(
        request.authUser!.workspaceId,
        request.params.issueId,
        request.authUser!.userId || request.authUser!.id,
        request.authUser!.name,
        { ...request.body, portalId: request.params.portalId }
      );
      return reply.status(201).send({ data: comment });
    }
  );

  // Embeds Admin
  app.get(
    "/customer-portals/:portalId/embeds",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Customer Portals (Admin)"], params: z.object({ portalId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const configs = await customerPortalEmbedService.listEmbedConfigs(
        request.authUser!.workspaceId,
        request.params.portalId
      );
      return reply.send({ data: configs });
    }
  );

  app.post(
    "/customer-portals/:portalId/embeds",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: CreateEmbedConfigSchema.omit({ portalId: true }),
      },
    },
    async (request, reply) => {
      const cfg = await customerPortalEmbedService.createEmbedConfig(
        request.authUser!.workspaceId,
        request.authUser!.userId || request.authUser!.id,
        { ...request.body, portalId: request.params.portalId }
      );
      return reply.status(201).send({ data: cfg });
    }
  );

  app.post(
    "/customer-portals/:portalId/embed-tokens",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid() }),
        body: IssueEmbedTokenSchema,
      },
    },
    async (request, reply) => {
      const res = await customerPortalEmbedService.issueEmbedToken(
        request.authUser!.workspaceId,
        request.authUser!.userId || request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: res });
    }
  );

  app.post(
    "/customer-portals/:portalId/embed-tokens/:tokenId/revoke",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Portals (Admin)"],
        params: z.object({ portalId: z.string().uuid(), tokenId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const res = await customerPortalEmbedService.revokeEmbedToken(
        request.authUser!.workspaceId,
        request.params.tokenId,
        request.authUser!.userId || request.authUser!.id
      );
      return reply.send({ data: res });
    }
  );

  app.get(
    "/customer-portal-analytics",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Portals (Admin)"],
        querystring: z.object({
          portalId: z.string().uuid().optional(),
          windowDays: z.coerce.number().int().min(1).max(365).optional(),
        }),
      },
    },
    async (request, reply) => {
      const analytics = await customerPortalAnalyticsService.getAnalyticsSummary(
        request.authUser!.workspaceId,
        request.query.portalId,
        request.query.windowDays || 30
      );
      return reply.send({ data: analytics });
    }
  );

  // ==========================================
  // 2. PUBLIC PORTAL METADATA & EXTERNAL AUTH
  // ==========================================

  app.get(
    "/customer-portal/public/:slug",
    {
      schema: {
        tags: ["Customer Portal (Public)"],
        params: z.object({ slug: z.string().min(2) }),
      },
    },
    async (request, reply) => {
      const portal = await customerPortalService.getPublicPortalBySlug(request.params.slug);
      return reply.send({ data: portal });
    }
  );

  app.post(
    "/external-customers/accept-invitation",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["External Customer Auth"],
        body: AcceptExternalInvitationSchema,
      },
    },
    async (request, reply) => {
      const result = await externalCustomerAuthService.acceptInvitation(fastify, request.body, {
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      });
      reply.setCookie("flowforge_portal_session", result.token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 24 * 60 * 60,
      });
      return reply.status(201).send({ data: result });
    }
  );

  app.post(
    "/external-customers/login",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["External Customer Auth"],
        body: ExternalLoginSchema,
      },
    },
    async (request, reply) => {
      const result = await externalCustomerAuthService.login(fastify, request.body, {
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"],
      });
      reply.setCookie("flowforge_portal_session", result.token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 24 * 60 * 60,
      });
      return reply.send({ data: result });
    }
  );

  app.post(
    "/external-customers/logout",
    {
      preHandler: [authenticateExternalCustomer],
      schema: { tags: ["External Customer Auth"] },
    },
    async (request, reply) => {
      await externalCustomerAuthService.logout(request.externalCustomer!.sessionId);
      reply.clearCookie("flowforge_portal_session", { path: "/" });
      return reply.send({ data: { loggedOut: true } });
    }
  );

  app.get(
    "/external-customers/me",
    {
      preHandler: [authenticateExternalCustomer],
      schema: { tags: ["External Customer Auth"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const [identity, portal] = await Promise.all([
        prisma.externalCustomerIdentity.findUnique({
          where: { id: ext.identityId },
          select: { id: true, email: true, name: true, locale: true, timezone: true, lastLoginAt: true },
        }),
        prisma.customerPortal.findUnique({
          where: { id: ext.portalId },
          select: { id: true, slug: true, name: true, brandingConfig: true, navigationConfig: true },
        }),
      ]);
      return reply.send({
        data: {
          identity,
          portal,
          customerAccount: { id: ext.customerAccountId, name: ext.customerAccountName },
          role: ext.role,
          permissions: ext.permissions,
        },
      });
    }
  );

  app.patch(
    "/external-customers/me",
    {
      preHandler: [authenticateExternalCustomer],
      schema: {
        tags: ["External Customer Auth"],
        body: z.object({
          name: z.string().min(1).max(120).optional(),
          locale: z.string().min(2).max(16).optional(),
          timezone: z.string().min(2).max(64).optional(),
        }),
      },
    },
    async (request, reply) => {
      const updated = await prisma.externalCustomerIdentity.update({
        where: { id: request.externalCustomer!.identityId },
        data: request.body,
        select: { id: true, email: true, name: true, locale: true, timezone: true },
      });
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/external-customers/forgot-password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["External Customer Auth"],
        body: z.object({ portalSlug: z.string().min(2), email: z.string().email() }),
      },
    },
    async (request, reply) => {
      const res = await externalCustomerAuthService.requestPasswordReset(
        request.body.portalSlug,
        request.body.email
      );
      return reply.send({ data: res });
    }
  );

  app.post(
    "/external-customers/reset-password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["External Customer Auth"],
        body: z.object({ token: z.string().min(12), newPassword: z.string().min(8).max(128) }),
      },
    },
    async (request, reply) => {
      const res = await externalCustomerAuthService.completePasswordReset(
        request.body.token,
        request.body.newPassword
      );
      return reply.send({ data: res });
    }
  );

  // ==========================================
  // 3. AUTHENTICATED EXTERNAL CUSTOMER PORTAL APIS
  // ==========================================

  app.get(
    "/customer-portal/overview",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const overview = await customerPortalCollaborationService.getDashboardOverview(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId,
        ext.identityId
      );
      return reply.send({ data: overview });
    }
  );

  app.get(
    "/customer-portal/request-forms",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.workflows.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const forms = await customerRequestService.listPublishedFormsForCustomer(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId
      );
      return reply.send({ data: forms });
    }
  );

  app.get(
    "/customer-portal/requests",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.executions.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const list = await customerRequestService.listCustomerRequests(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId
      );
      return reply.send({ data: list });
    }
  );

  app.post(
    "/customer-portal/requests",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.requests.submit")],
      schema: {
        tags: ["Customer Portal (External)"],
        body: SubmitPortalRequestSchema,
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const res = await customerRequestService.submitCustomerRequest(ext, request.body);
      return reply.status(201).send({ data: res });
    }
  );

  app.get(
    "/customer-portal/requests/:requestId",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.executions.view")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ requestId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const detail = await customerRequestService.getCustomerRequestDetail(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId,
        request.params.requestId
      );
      return reply.send({ data: detail });
    }
  );

  // Tasks
  app.get(
    "/customer-portal/tasks",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.tasks.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const tasks = await customerPortalCollaborationService.listTasks(
        ext.workspaceId,
        ext.customerAccountId
      );
      return reply.send({ data: tasks });
    }
  );

  app.post(
    "/customer-portal/tasks/:taskId/complete",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.tasks.complete")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ taskId: z.string().uuid() }),
        body: z.object({ resolutionNotes: z.string().max(1000).optional() }).optional(),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const updated = await customerPortalCollaborationService.completeTask(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId,
        request.params.taskId,
        ext.name,
        request.body?.resolutionNotes
      );
      return reply.send({ data: updated });
    }
  );

  // Issues
  app.get(
    "/customer-portal/issues",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.issues.view")],
      schema: {
        tags: ["Customer Portal (External)"],
        querystring: z.object({
          status: z.string().optional(),
          category: z.string().optional(),
          priority: z.string().optional(),
          search: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const issues = await customerPortalCollaborationService.listIssues(
        ext.workspaceId,
        ext.customerAccountId,
        request.query
      );
      return reply.send({ data: issues });
    }
  );

  app.post(
    "/customer-portal/issues",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.issues.comment")],
      schema: {
        tags: ["Customer Portal (External)"],
        body: z.object({
          title: z.string().min(3).max(200),
          description: z.string().min(5).max(4000),
          category: z.string().max(64).optional(),
          priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
          severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const issue = await customerPortalCollaborationService.createPortalIssue(ext, request.body);
      return reply.status(201).send({ data: issue });
    }
  );

  app.get(
    "/customer-portal/issues/:issueId",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.issues.view")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ issueId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const issue = await customerPortalCollaborationService.getIssueDetail(
        ext.workspaceId,
        ext.customerAccountId,
        request.params.issueId
      );
      return reply.send({ data: issue });
    }
  );

  app.post(
    "/customer-portal/issues/:issueId/comments",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.issues.comment")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ issueId: z.string().uuid() }),
        body: z.object({ body: z.string().min(1).max(4000), reopen: z.boolean().optional() }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      if (request.body.reopen && !ext.permissions.includes("portal.issues.reopen")) {
        return reply.status(403).send({
          error: "Forbidden",
          message: "Your portal role does not have permission to reopen issues.",
          statusCode: 403,
        });
      }
      const comment = await customerPortalCollaborationService.addExternalIssueComment(
        ext,
        request.params.issueId,
        request.body
      );
      return reply.status(201).send({ data: comment });
    }
  );

  // Documents
  app.get(
    "/customer-portal/documents",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.documents.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const docs = await customerPortalDocumentService.listDocuments(
        ext.workspaceId,
        ext.customerAccountId,
        ext.portalId
      );
      return reply.send({ data: docs });
    }
  );

  app.post(
    "/customer-portal/documents",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.documents.upload")],
      schema: {
        tags: ["Customer Portal (External)"],
        body: z.object({
          title: z.string().min(2).max(200),
          description: z.string().max(1000).optional(),
          category: z.enum(["INPUT_FILE", "ONBOARDING", "DELIVERABLE", "REPORT"]).optional(),
          fileName: z.string().min(1).max(255),
          mimeType: z.string().min(3).max(120),
          contentBase64: z.string().min(4),
          relatedEntityType: z.string().optional(),
          relatedEntityId: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const doc = await customerPortalDocumentService.uploadDocument({
        workspaceId: ext.workspaceId,
        portalId: ext.portalId,
        customerAccountId: ext.customerAccountId,
        ...request.body,
        uploadedByType: "EXTERNAL_CUSTOMER",
        uploadedById: ext.identityId,
        uploadedByName: ext.name,
      });
      return reply.status(201).send({ data: doc });
    }
  );

  app.post(
    "/customer-portal/documents/:documentId/download-token",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.documents.download")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ documentId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const tok = await customerPortalDocumentService.issueDownloadToken({
        workspaceId: ext.workspaceId,
        documentId: request.params.documentId,
        customerAccountId: ext.customerAccountId,
        issuedToType: "EXTERNAL_CUSTOMER",
        issuedToId: ext.identityId,
      });
      return reply.send({ data: tok });
    }
  );

  app.get(
    "/customer-portal/documents/:documentId/download",
    {
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ documentId: z.string().uuid() }),
        querystring: z.object({ token: z.string().min(12) }),
      },
    },
    async (request, reply) => {
      const result = await customerPortalDocumentService.consumeDownloadToken(
        request.params.documentId,
        request.query.token
      );
      reply.header("Content-Type", result.mimeType);
      reply.header("Content-Disposition", `attachment; filename="${result.fileName.replace(/"/g, "")}"`);
      return reply.send(result.buffer);
    }
  );

  // Feedback & Surveys
  app.get(
    "/customer-portal/feedback",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.feedback.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const data = await customerPortalCollaborationService.getFeedbackAndSurveys(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId
      );
      return reply.send({ data });
    }
  );

  app.post(
    "/customer-portal/feedback",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.feedback.submit")],
      schema: {
        tags: ["Customer Portal (External)"],
        body: z.object({
          scoreType: z.enum(["NPS", "CSAT", "CES", "NONE"]).optional(),
          scoreValue: z.number().min(0).max(10).optional(),
          title: z.string().max(200).optional(),
          comment: z.string().min(2).max(4000),
          feedbackType: z.string().max(64).optional(),
          workflowRequestId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const rec = await customerPortalCollaborationService.submitPortalFeedback(ext, request.body);
      return reply.status(201).send({ data: rec });
    }
  );

  app.post(
    "/customer-portal/surveys/:deliveryId/respond",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.surveys.respond")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ deliveryId: z.string().uuid() }),
        body: z.object({
          answers: z.record(z.any()),
          primaryScore: z.number().min(0).max(10).optional(),
          comment: z.string().max(4000).optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const resp = await customerPortalCollaborationService.submitSurveyResponse(
        ext,
        request.params.deliveryId,
        request.body
      );
      return reply.status(201).send({ data: resp });
    }
  );

  // Commercial & Strategic Collaboration
  app.get(
    "/customer-portal/collaboration",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const data = await customerPortalCollaborationService.listSharedCommercialAndStrategic(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId,
        ext.permissions
      );
      return reply.send({ data });
    }
  );

  app.post(
    "/customer-portal/collaboration/comments",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.objectives.comment")],
      schema: {
        tags: ["Customer Portal (External)"],
        body: z.object({
          resourceType: z.enum(["OBJECTIVE", "INITIATIVE", "EXECUTIVE_REVIEW"]),
          resourceId: z.string().uuid(),
          body: z.string().min(2).max(4000),
          evidenceUrl: z.string().url().optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const comment = await customerPortalCollaborationService.addCollaborationComment(ext, request.body);
      return reply.status(201).send({ data: comment });
    }
  );

  // Notifications
  app.get(
    "/customer-portal/notifications",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const res = await customerPortalCollaborationService.listNotifications(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId
      );
      return reply.send({ data: res });
    }
  );

  app.post(
    "/customer-portal/notifications/:notificationId/read",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.view")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ notificationId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      await customerPortalCollaborationService.markNotificationRead(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId,
        request.params.notificationId
      );
      return reply.send({ data: { read: true } });
    }
  );

  // Customer Admin Self-Service Team Management
  app.get(
    "/customer-portal/members",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.members.view")],
      schema: { tags: ["Customer Portal (External)"] },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const members = await customerPortalPermissionService.listMemberships(
        ext.workspaceId,
        ext.portalId,
        ext.customerAccountId
      );
      return reply.send({ data: members });
    }
  );

  app.patch(
    "/customer-portal/members/:membershipId",
    {
      preHandler: [authenticateExternalCustomer, requireCustomerPermission("portal.members.manage")],
      schema: {
        tags: ["Customer Portal (External)"],
        params: z.object({ membershipId: z.string().uuid() }),
        body: z.object({
          role: z.string().optional(),
          status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED"]).optional(),
          customPermissions: z.array(z.string()).optional(),
        }),
      },
    },
    async (request, reply) => {
      const ext = request.externalCustomer!;
      const updated = await customerPortalPermissionService.updateMembership(
        ext.workspaceId,
        ext.portalId,
        request.params.membershipId,
        ext.identityId,
        request.body,
        {
          isExternal: true,
          role: ext.role,
          identityId: ext.identityId,
          customerAccountId: ext.customerAccountId,
        }
      );
      return reply.send({ data: updated });
    }
  );

  // ==========================================
  // 4. EMBEDDED CUSTOMER EXPERIENCE ENDPOINTS
  // ==========================================

  app.get(
    "/customer-portal-embeds/:token",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      preHandler: [authenticateEmbedToken],
      schema: {
        tags: ["Customer Portal Embeds"],
        params: z.object({ token: z.string().min(12) }),
      },
    },
    async (request, reply) => {
      const payload = await customerPortalEmbedService.renderEmbedExperience(request.embedContext!);
      return reply.send({ data: payload });
    }
  );

  app.post(
    "/customer-portal-embeds/:token/submit-feedback",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      preHandler: [authenticateEmbedToken],
      schema: {
        tags: ["Customer Portal Embeds"],
        params: z.object({ token: z.string().min(12) }),
        body: z.object({
          scoreType: z.enum(["NPS", "CSAT", "CES", "NONE"]).optional(),
          scoreValue: z.number().min(0).max(10).optional(),
          comment: z.string().min(2).max(4000),
          email: z.string().email().optional(),
        }),
      },
    },
    async (request, reply) => {
      const ctx = request.embedContext!;
      if (ctx.widgetType !== "FEEDBACK_FORM" && ctx.widgetType !== "SURVEY") {
        return reply.status(403).send({ error: "Embed widget type is not permitted to submit feedback" });
      }
      const account = await prisma.customerAccount.findUnique({
        where: { id: ctx.customerAccountId },
        select: { id: true, name: true },
      });
      const rec = await customerPortalCollaborationService.submitPortalFeedback(
        {
          workspaceId: ctx.workspaceId,
          portalId: ctx.portalId,
          customerAccountId: ctx.customerAccountId,
          identityId: ctx.tokenId,
          email: request.body.email || "embed@customer.external",
          name: account?.name || "Embedded User",
        },
        {
          scoreType: request.body.scoreType || "CSAT",
          scoreValue: request.body.scoreValue,
          comment: request.body.comment,
          feedbackType: "EMBEDDED_WIDGET",
        }
      );
      return reply.status(201).send({ data: rec });
    }
  );

  app.post(
    "/customer-portal-embeds/:token/submit-request",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      preHandler: [authenticateEmbedToken],
      schema: {
        tags: ["Customer Portal Embeds"],
        params: z.object({ token: z.string().min(12) }),
        body: SubmitPortalRequestSchema,
      },
    },
    async (request, reply) => {
      const ctx = request.embedContext!;
      if (ctx.widgetType !== "WORKFLOW_REQUEST") {
        return reply.status(403).send({ error: "Embed widget type is not permitted to submit workflow requests" });
      }
      const account = await prisma.customerAccount.findUnique({
        where: { id: ctx.customerAccountId },
        select: { id: true, name: true },
      });
      const res = await customerRequestService.submitCustomerRequest(
        {
          workspaceId: ctx.workspaceId,
          portalId: ctx.portalId,
          customerAccountId: ctx.customerAccountId,
          customerAccountName: account?.name || "Embedded Customer",
          identityId: "",
          email: "embed-widget@external.local",
          name: "Embedded Request Form",
        },
        request.body
      );
      return reply.status(201).send({ data: res });
    }
  );
}
