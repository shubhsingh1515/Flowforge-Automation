import crypto from "crypto";
import dns from "dns/promises";
import { prisma } from "@flowforge/database";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";

const DEFAULT_BRANDING = {
  logoUrl: "",
  faviconUrl: "",
  primaryColor: "#2563EB",
  accentColor: "#4F46E5",
  heroBannerColor: "#0F172A",
  headerTitle: "Customer Portal",
  welcomeTitle: "Welcome back",
  welcomeSubtitle: "Track requests, collaborate on initiatives, and review deliverables in one place.",
  supportHours: "Monday - Friday, 9:00 AM - 6:00 PM UTC",
  supportEmail: "support@flowforge.local",
  supportUrl: "",
  footerText: "Powered by FlowForge Enterprise Portal",
  showQuickFeedbackWidget: true,
};

const DEFAULT_NAVIGATION = {
  visibleSections: [
    "dashboard",
    "requests",
    "executions",
    "tasks",
    "issues",
    "documents",
    "surveys",
    "collaboration",
    "notifications",
  ],
  customLinks: [],
};

const DEFAULT_VISIBILITY = {
  allowFeedback: true,
  allowSurveys: true,
  allowIssues: true,
  allowDocuments: true,
  allowContracts: true,
  allowObjectives: true,
  allowReviews: true,
  allowExecutions: true,
  allowRequests: true,
  minFeedbackAggregateSample: 3,
};

export const customerPortalService = {
  async listPortals(workspaceId: string) {
    return prisma.customerPortal.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            memberships: true,
            requestForms: true,
            workflowRequests: true,
            documents: true,
            embedConfigs: true,
          },
        },
      },
    });
  },

  async getPortal(workspaceId: string, portalId: string) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: portalId, workspaceId },
      include: {
        _count: {
          select: {
            memberships: true,
            invitations: true,
            requestForms: true,
            workflowRequests: true,
            documents: true,
            resourceShares: true,
            embedConfigs: true,
          },
        },
      },
    });
    if (!portal) {
      throw Object.assign(new Error("Customer portal not found"), { statusCode: 404 });
    }
    return portal;
  },

  async getPublicPortalBySlug(slug: string) {
    const portal = await prisma.customerPortal.findFirst({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        status: true,
        maintenanceMode: true,
        maintenanceMessage: true,
        brandingConfig: true,
        navigationConfig: true,
        defaultLocale: true,
        defaultTimezone: true,
      },
    });
    if (!portal || portal.status === "ARCHIVED" || portal.status === "DRAFT") {
      throw Object.assign(new Error("Customer portal not found or inactive"), { statusCode: 404 });
    }
    return portal;
  },

  async createPortal(
    workspaceId: string,
    actorUserId: string,
    input: {
      name: string;
      slug: string;
      description?: string;
      status?: string;
      defaultLocale?: string;
      defaultTimezone?: string;
      brandingConfig?: Record<string, any>;
      navigationConfig?: Record<string, any>;
      visibilityConfig?: Record<string, any>;
      accessPolicy?: Record<string, any>;
    }
  ) {
    const existing = await prisma.customerPortal.findUnique({
      where: { workspaceId_slug: { workspaceId, slug: input.slug } },
    });
    if (existing) {
      throw Object.assign(new Error(`Portal slug '${input.slug}' already exists in workspace`), {
        statusCode: 409,
      });
    }

    const portal = await prisma.customerPortal.create({
      data: {
        workspaceId,
        name: input.name,
        slug: input.slug,
        description: input.description,
        status: input.status || "ACTIVE",
        defaultLocale: input.defaultLocale || "en-US",
        defaultTimezone: input.defaultTimezone || "UTC",
        brandingConfig: { ...DEFAULT_BRANDING, ...(input.brandingConfig || {}) },
        navigationConfig: { ...DEFAULT_NAVIGATION, ...(input.navigationConfig || {}) },
        visibilityConfig: { ...DEFAULT_VISIBILITY, ...(input.visibilityConfig || {}) },
        accessPolicy: {
          allowSelfRegistration: false,
          requireEmailVerification: false,
          mfaPolicy: "OPTIONAL",
          sessionTimeoutHours: 24,
          ...(input.accessPolicy || {}),
        },
        createdByUserId: actorUserId,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_PORTAL_CREATED",
      entityType: "CustomerPortal",
      entityId: portal.id,
      metadata: { slug: portal.slug, name: portal.name },
    });

    await outboxService.enqueueEvent({
      workspaceId,
      eventType: "customer_portal.created",
      payload: { portalId: portal.id, slug: portal.slug, name: portal.name },
    });

    return portal;
  },

  async updatePortal(workspaceId: string, portalId: string, actorUserId: string, input: Record<string, any>) {
    const existing = await this.getPortal(workspaceId, portalId);

    const nextData: Record<string, any> = {};
    if (input.name !== undefined) nextData.name = input.name;
    if (input.description !== undefined) nextData.description = input.description;
    if (input.status !== undefined) nextData.status = input.status;
    if (input.maintenanceMode !== undefined) nextData.maintenanceMode = input.maintenanceMode;
    if (input.maintenanceMessage !== undefined) nextData.maintenanceMessage = input.maintenanceMessage;
    if (input.defaultLocale !== undefined) nextData.defaultLocale = input.defaultLocale;
    if (input.defaultTimezone !== undefined) nextData.defaultTimezone = input.defaultTimezone;

    if (input.brandingConfig) {
      nextData.brandingConfig = { ...(existing.brandingConfig as object), ...input.brandingConfig };
    }
    if (input.navigationConfig) {
      nextData.navigationConfig = { ...(existing.navigationConfig as object), ...input.navigationConfig };
    }
    if (input.visibilityConfig) {
      nextData.visibilityConfig = { ...(existing.visibilityConfig as object), ...input.visibilityConfig };
    }
    if (input.accessPolicy) {
      nextData.accessPolicy = { ...(existing.accessPolicy as object), ...input.accessPolicy };
    }

    if (input.customDomain !== undefined) {
      const cleaned = input.customDomain ? input.customDomain.trim().toLowerCase() : null;
      if (cleaned !== existing.customDomain) {
        nextData.customDomain = cleaned;
        if (cleaned) {
          nextData.domainVerificationToken = `ff-portal-verify=${crypto.randomBytes(16).toString("hex")}`;
          nextData.domainStatus = "PENDING_DNS_RECORD";
          nextData.domainVerifiedAt = null;
          nextData.tlsStatus = "PROVISIONING_REQUIRED";
        } else {
          nextData.domainVerificationToken = null;
          nextData.domainStatus = "NONE";
          nextData.domainVerifiedAt = null;
          nextData.tlsStatus = "NOT_CONFIGURED";
        }
      }
    }

    const updated = await prisma.customerPortal.update({
      where: { id: portalId },
      data: nextData,
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_PORTAL_UPDATED",
      entityType: "CustomerPortal",
      entityId: portalId,
      metadata: { updatedFields: Object.keys(nextData) },
    });

    return updated;
  },

  async verifyCustomDomain(workspaceId: string, portalId: string, actorUserId: string) {
    const portal = await this.getPortal(workspaceId, portalId);
    if (!portal.customDomain || !portal.domainVerificationToken) {
      throw Object.assign(new Error("Custom domain must be configured before DNS verification."), {
        statusCode: 400,
      });
    }

    const txtHost = `_flowforge-verify.${portal.customDomain}`;
    let matched = false;
    let lookupDetails = "";

    try {
      const records = await Promise.race([
        dns.resolveTxt(txtHost),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(Object.assign(new Error("DNS lookup timeout"), { code: "ETIMEOUT" })), 2500)
        ),
      ]);
      const flattened = records.map((parts) => parts.join(""));
      matched = flattened.some((v) => v.includes(portal.domainVerificationToken!));
      lookupDetails = matched
        ? `TXT record verified on ${txtHost}`
        : `TXT record found on ${txtHost}, but expected token was not present`;
    } catch (err: any) {
      lookupDetails = `DNS TXT lookup failed for ${txtHost}: ${err?.code || err?.message || "NXDOMAIN"}`;
      matched = false;
    }

    const updated = await prisma.customerPortal.update({
      where: { id: portalId },
      data: {
        domainStatus: matched ? "DNS_VERIFIED" : "VERIFICATION_FAILED",
        domainVerifiedAt: matched ? new Date() : null,
        tlsStatus: matched ? "ACTIVE_EXTERNAL_PROXY" : "PROVISIONING_REQUIRED",
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "CUSTOMER_PORTAL_DOMAIN_VERIFIED",
      entityType: "CustomerPortal",
      entityId: portalId,
      metadata: { customDomain: portal.customDomain, matched, lookupDetails },
    });

    return {
      portal: updated,
      verified: matched,
      txtHost,
      expectedToken: portal.domainVerificationToken,
      details: lookupDetails,
      tlsProvisioningNote:
        "FlowForge verifies domain ownership via DNS TXT lookup. TLS termination must be provisioned at your ingress/reverse-proxy (Cloudflare, ALB, Nginx/Caddy) forwarding Host headers.",
    };
  },

  async listAnnouncements(workspaceId: string, portalId: string) {
    return prisma.customerPortalAnnouncement.findMany({
      where: { workspaceId, portalId },
      orderBy: { createdAt: "desc" },
    });
  },

  async createAnnouncement(
    workspaceId: string,
    portalId: string,
    actorUserId: string,
    input: {
      title: string;
      body: string;
      category?: string;
      customerAccountId?: string;
      isPublished?: boolean;
      expiresAt?: string;
    }
  ) {
    await this.getPortal(workspaceId, portalId);
    const ann = await prisma.customerPortalAnnouncement.create({
      data: {
        workspaceId,
        portalId,
        customerAccountId: input.customerAccountId || null,
        title: input.title,
        body: input.body,
        category: input.category || "UPDATE",
        isPublished: input.isPublished ?? true,
        publishedAt: input.isPublished === false ? null : new Date(),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdByUserId: actorUserId,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "PORTAL_ANNOUNCEMENT_CREATED",
      entityType: "CustomerPortalAnnouncement",
      entityId: ann.id,
      metadata: { portalId, title: ann.title },
    });

    return ann;
  },
};
