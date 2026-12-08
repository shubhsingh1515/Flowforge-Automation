import crypto from "crypto";
import { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "@flowforge/database";
import { CustomerPortalPermission, resolveCustomerPermissions } from "@flowforge/shared";

export interface AuthenticatedExternalCustomer {
  tokenType: "EXTERNAL_PORTAL";
  workspaceId: string;
  portalId: string;
  portalSlug: string;
  customerAccountId: string;
  customerAccountName: string;
  identityId: string;
  membershipId: string;
  email: string;
  name: string;
  role: string;
  permissions: CustomerPortalPermission[];
  sessionId: string;
}

export interface VerifiedEmbedContext {
  tokenId: string;
  workspaceId: string;
  portalId: string;
  embedConfigId: string;
  customerAccountId: string;
  widgetType: string;
  scopedResourceId: string | null;
  allowedOrigins: string[];
  themeConfig: Record<string, any>;
  rateLimitPerMin: number;
}

declare module "fastify" {
  interface FastifyRequest {
    externalCustomer?: AuthenticatedExternalCustomer;
    embedContext?: VerifiedEmbedContext;
  }
}

export function hashPortalToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function authenticateExternalCustomer(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<AuthenticatedExternalCustomer | void> {
  try {
    let token: string | undefined;
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    } else if (request.cookies && (request.cookies as any).flowforge_portal_session) {
      token = (request.cookies as any).flowforge_portal_session;
    }

    if (!token) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "External customer portal authentication required.",
        statusCode: 401,
      });
    }

    if (token.startsWith("ffk_")) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "Internal API keys are not valid for external customer portal endpoints.",
        statusCode: 401,
      });
    }

    const decoded = request.server.jwt.verify<{
      tokenType?: string;
      sessionId?: string;
      identityId?: string;
      portalId?: string;
      customerAccountId?: string;
      workspaceId?: string;
    }>(token);

    if (
      decoded.tokenType !== "EXTERNAL_PORTAL" ||
      !decoded.sessionId ||
      !decoded.identityId ||
      !decoded.portalId ||
      !decoded.customerAccountId
    ) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "Invalid external customer portal token.",
        statusCode: 401,
      });
    }

    const tokenHash = hashPortalToken(token);
    const session = await prisma.externalCustomerSession.findUnique({
      where: { tokenHash },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "Portal session is expired or revoked.",
        statusCode: 401,
      });
    }

    const membership = await prisma.externalCustomerMembership.findUnique({
      where: {
        portalId_customerAccountId_identityId: {
          portalId: decoded.portalId,
          customerAccountId: decoded.customerAccountId,
          identityId: decoded.identityId,
        },
      },
      include: {
        identity: true,
        portal: true,
        customerAccount: {
          select: { id: true, name: true, slug: true, lifecycleState: true },
        },
      },
    });

    if (!membership || membership.status !== "ACTIVE") {
      return reply.status(403).send({
        error: "Forbidden",
        message: "Customer portal membership is inactive or revoked.",
        statusCode: 403,
      });
    }

    if (!membership.identity || membership.identity.status !== "ACTIVE") {
      return reply.status(403).send({
        error: "Forbidden",
        message: "External customer account is suspended or deactivated.",
        statusCode: 403,
      });
    }

    if (!membership.portal || membership.portal.status === "ARCHIVED" || membership.portal.status === "DRAFT") {
      return reply.status(403).send({
        error: "Forbidden",
        message: "This customer portal is not currently active.",
        statusCode: 403,
      });
    }

    if (membership.portal.maintenanceMode || membership.portal.status === "MAINTENANCE") {
      return reply.status(503).send({
        error: "ServiceUnavailable",
        message: membership.portal.maintenanceMessage || "Portal is temporarily undergoing scheduled maintenance.",
        statusCode: 503,
      });
    }

    const customPerms = Array.isArray(membership.customPermissions)
      ? (membership.customPermissions as string[])
      : [];

    const context: AuthenticatedExternalCustomer = {
      tokenType: "EXTERNAL_PORTAL",
      workspaceId: membership.workspaceId,
      portalId: membership.portalId,
      portalSlug: membership.portal.slug,
      customerAccountId: membership.customerAccountId,
      customerAccountName: membership.customerAccount.name,
      identityId: membership.identityId,
      membershipId: membership.id,
      email: membership.identity.email,
      name: membership.identity.name,
      role: membership.role,
      permissions: resolveCustomerPermissions(membership.role, customPerms),
      sessionId: session.id,
    };

    request.externalCustomer = context;

    // Best-effort non-blocking activity timestamp update
    prisma.externalCustomerSession
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => {});

    return context;
  } catch {
    return reply.status(401).send({
      error: "Unauthorized",
      message: "Invalid or expired external customer portal token.",
      statusCode: 401,
    });
  }
}

export function requireCustomerPermission(permission: CustomerPortalPermission) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const ext = request.externalCustomer;
    if (!ext) {
      return reply.status(401).send({
        error: "Unauthorized",
        message: "External customer authentication required.",
        statusCode: 401,
      });
    }
    if (!ext.permissions.includes(permission)) {
      return reply.status(403).send({
        error: "Forbidden",
        message: `Role '${ext.role}' lacks permission '${permission}'.`,
        statusCode: 403,
      });
    }
  };
}

export function isOriginAllowed(requestOrigin: string | undefined, allowedOrigins: string[]): boolean {
  if (!allowedOrigins || allowedOrigins.length === 0) return false;
  if (allowedOrigins.includes("*")) return true;
  if (!requestOrigin) return false;
  let normalizedReq = requestOrigin.trim().toLowerCase();
  try {
    normalizedReq = new URL(requestOrigin).origin.toLowerCase();
  } catch {
    // keep raw lowercase if not parseable URL
  }
  return allowedOrigins.some((orig) => {
    try {
      return new URL(orig).origin.toLowerCase() === normalizedReq;
    } catch {
      return orig.trim().toLowerCase() === normalizedReq;
    }
  });
}

export async function authenticateEmbedToken(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<VerifiedEmbedContext | void> {
  const rawToken =
    (request.params as any)?.token ||
    (request.headers["x-portal-embed-token"] as string) ||
    (request.query as any)?.token;

  if (!rawToken || typeof rawToken !== "string") {
    return reply.status(401).send({
      error: "Unauthorized",
      message: "Embed token is required.",
      statusCode: 401,
    });
  }

  const tokenHash = hashPortalToken(rawToken);
  const record = await prisma.customerEmbedToken.findUnique({
    where: { tokenHash },
    include: {
      embedConfig: true,
      portal: true,
    },
  });

  if (!record || record.revokedAt || record.expiresAt < new Date()) {
    return reply.status(401).send({
      error: "Unauthorized",
      message: "Embed token is invalid, expired, or revoked.",
      statusCode: 401,
    });
  }

  if (!record.embedConfig.isActive || record.portal.status !== "ACTIVE" || record.portal.maintenanceMode) {
    return reply.status(403).send({
      error: "Forbidden",
      message: "Embedded experience is disabled or portal is unavailable.",
      statusCode: 403,
    });
  }

  const allowedOrigins =
    record.allowedOrigins && record.allowedOrigins.length > 0
      ? record.allowedOrigins
      : record.embedConfig.allowedOrigins;

  const reqOrigin =
    (request.headers["x-embed-origin"] as string | undefined) ||
    (request.headers.origin as string | undefined) ||
    (request.headers.referer as string | undefined);

  if (reqOrigin && !isOriginAllowed(reqOrigin, allowedOrigins)) {
    return reply.status(403).send({
      error: "Forbidden",
      message: `Origin '${reqOrigin}' is not authorized for this embed token.`,
      statusCode: 403,
    });
  }

  // Set strict frame-ancestors policy matching allowed origins
  const frameAncestors = allowedOrigins.includes("*")
    ? "*"
    : `'self' ${allowedOrigins.join(" ")}`;
  reply.header("Content-Security-Policy", `frame-ancestors ${frameAncestors}`);

  const ctx: VerifiedEmbedContext = {
    tokenId: record.id,
    workspaceId: record.workspaceId,
    portalId: record.portalId,
    embedConfigId: record.embedConfigId,
    customerAccountId: record.customerAccountId,
    widgetType: record.embedConfig.widgetType,
    scopedResourceId: record.scopedResourceId || record.embedConfig.targetResourceId || null,
    allowedOrigins,
    themeConfig: (record.embedConfig.themeConfig as Record<string, any>) || {},
    rateLimitPerMin: record.embedConfig.rateLimitPerMin,
  };

  request.embedContext = ctx;
  prisma.customerEmbedToken
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return ctx;
}
