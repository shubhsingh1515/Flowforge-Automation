import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { hashPortalToken, VerifiedEmbedContext } from "../plugins/portalAuth.js";
import { auditLogService } from "./auditLog.js";
import { customerPortalAnalyticsService } from "./customerPortalAnalyticsService.js";

export const customerPortalEmbedService = {
  async createEmbedConfig(
    workspaceId: string,
    actorUserId: string,
    input: {
      portalId: string;
      name: string;
      widgetType: string;
      targetResourceId?: string;
      allowedOrigins: string[];
      themeConfig?: Record<string, any>;
      rateLimitPerMin?: number;
    }
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: input.portalId, workspaceId },
    });
    if (!portal) {
      throw Object.assign(new Error("Customer portal not found"), { statusCode: 404 });
    }

    const config = await prisma.customerEmbedConfig.create({
      data: {
        workspaceId,
        portalId: portal.id,
        name: input.name,
        widgetType: input.widgetType,
        targetResourceId: input.targetResourceId || null,
        allowedOrigins: input.allowedOrigins,
        themeConfig: input.themeConfig || {},
        rateLimitPerMin: input.rateLimitPerMin || 60,
        createdByUserId: actorUserId,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_EMBED_CONFIG_CREATED",
      entityType: "CustomerEmbedConfig",
      entityId: config.id,
      metadata: { portalId: portal.id, widgetType: config.widgetType },
    });

    return config;
  },

  async listEmbedConfigs(workspaceId: string, portalId: string) {
    return prisma.customerEmbedConfig.findMany({
      where: { workspaceId, portalId },
      include: {
        tokens: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            customerAccountId: true,
            scopedResourceId: true,
            allowedOrigins: true,
            expiresAt: true,
            revokedAt: true,
            lastUsedAt: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async issueEmbedToken(
    workspaceId: string,
    actorUserId: string,
    input: {
      embedConfigId: string;
      customerAccountId: string;
      scopedResourceId?: string;
      allowedOrigins?: string[];
      expiresInMinutes?: number;
    }
  ) {
    const config = await prisma.customerEmbedConfig.findFirst({
      where: { id: input.embedConfigId, workspaceId, isActive: true },
    });
    if (!config) {
      throw Object.assign(new Error("Active embed configuration not found"), { statusCode: 404 });
    }

    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw Object.assign(new Error("Customer account not found in workspace"), { statusCode: 404 });
    }

    const rawToken = `ffp_emb_${crypto.randomBytes(24).toString("hex")}`;
    const tokenHash = hashPortalToken(rawToken);
    const expiresAt = new Date(Date.now() + (input.expiresInMinutes || 60) * 60 * 1000);

    const tokenRecord = await prisma.customerEmbedToken.create({
      data: {
        workspaceId,
        portalId: config.portalId,
        embedConfigId: config.id,
        customerAccountId: account.id,
        tokenHash,
        scopedResourceId: input.scopedResourceId || config.targetResourceId || null,
        allowedOrigins: input.allowedOrigins && input.allowedOrigins.length > 0 ? input.allowedOrigins : config.allowedOrigins,
        expiresAt,
        issuedByUserId: actorUserId,
      },
      select: {
        id: true,
        portalId: true,
        embedConfigId: true,
        customerAccountId: true,
        scopedResourceId: true,
        allowedOrigins: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_EMBED_TOKEN_ISSUED",
      entityType: "CustomerEmbedToken",
      entityId: tokenRecord.id,
      metadata: { embedConfigId: config.id, customerAccountId: account.id, expiresAt },
    });

    return {
      tokenRecord,
      embedToken: rawToken,
      embedPath: `/portal/embed/${rawToken}`,
    };
  },

  async revokeEmbedToken(workspaceId: string, tokenId: string, actorUserId: string) {
    const existing = await prisma.customerEmbedToken.findFirst({
      where: { id: tokenId, workspaceId },
    });
    if (!existing) {
      throw Object.assign(new Error("Embed token not found"), { statusCode: 404 });
    }
    const updated = await prisma.customerEmbedToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date(), revokedByUserId: actorUserId },
      select: { id: true, revokedAt: true },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_EMBED_TOKEN_REVOKED",
      entityType: "CustomerEmbedToken",
      entityId: existing.id,
    });

    return updated;
  },

  async renderEmbedExperience(ctx: VerifiedEmbedContext) {
    const [portal, account] = await Promise.all([
      prisma.customerPortal.findUnique({
        where: { id: ctx.portalId },
        select: { id: true, name: true, slug: true, brandingConfig: true },
      }),
      prisma.customerAccount.findUnique({
        where: { id: ctx.customerAccountId },
        select: { id: true, name: true },
      }),
    ]);

    let widgetData: any = {};

    if (ctx.widgetType === "WORKFLOW_REQUEST") {
      const form = ctx.scopedResourceId
        ? await prisma.customerRequestForm.findFirst({
            where: {
              id: ctx.scopedResourceId,
              workspaceId: ctx.workspaceId,
              portalId: ctx.portalId,
              status: "PUBLISHED",
            },
            include: { versions: { where: { isPublished: true }, orderBy: { versionNumber: "desc" }, take: 1 } },
          })
        : await prisma.customerRequestForm.findFirst({
            where: { workspaceId: ctx.workspaceId, portalId: ctx.portalId, status: "PUBLISHED" },
            include: { versions: { where: { isPublished: true }, orderBy: { versionNumber: "desc" }, take: 1 } },
          });

      widgetData = form
        ? {
            form: {
              id: form.id,
              name: form.name,
              title: form.versions[0]?.title || form.name,
              description: form.description,
              submitButtonLabel: form.versions[0]?.submitButtonLabel || "Submit",
              fields: form.versions[0]?.fieldsJson || [],
            },
          }
        : { form: null };
    } else if (ctx.widgetType === "EXECUTION_STATUS" || ctx.widgetType === "ACTIVITY_SUMMARY") {
      const requests = await prisma.customerWorkflowRequest.findMany({
        where: {
          workspaceId: ctx.workspaceId,
          portalId: ctx.portalId,
          customerAccountId: ctx.customerAccountId,
          ...(ctx.scopedResourceId ? { id: ctx.scopedResourceId } : {}),
        },
        select: {
          id: true,
          referenceNumber: true,
          title: true,
          status: true,
          submittedAt: true,
          completedAt: true,
          safeErrorMessage: true,
        },
        orderBy: { submittedAt: "desc" },
        take: 10,
      });
      widgetData = { requests };
    } else if (ctx.widgetType === "SURVEY") {
      const delivery = await prisma.customerSurveyDelivery.findFirst({
        where: {
          workspaceId: ctx.workspaceId,
          customerAccountId: ctx.customerAccountId,
          revokedAt: null,
          status: { in: ["SENT", "DELIVERED", "OPENED"] },
          ...(ctx.scopedResourceId ? { id: ctx.scopedResourceId } : {}),
        },
        include: {
          surveyDefinition: { select: { name: true, surveyType: true } },
          surveyVersion: { select: { title: true, introText: true, questionsJson: true } },
        },
      });
      widgetData = { survey: delivery };
    }

    await customerPortalAnalyticsService.recordEvent({
      workspaceId: ctx.workspaceId,
      portalId: ctx.portalId,
      customerAccountId: ctx.customerAccountId,
      eventType: "EMBED_RENDERED",
      resourceType: "CustomerEmbedConfig",
      resourceId: ctx.embedConfigId,
    });

    return {
      widgetType: ctx.widgetType,
      portal,
      customerAccount: account,
      themeConfig: ctx.themeConfig,
      allowedOrigins: ctx.allowedOrigins,
      data: widgetData,
    };
  },
};
