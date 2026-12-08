import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { hashPortalToken } from "../plugins/portalAuth.js";
import { auditLogService } from "./auditLog.js";
import { customerPortalAnalyticsService } from "./customerPortalAnalyticsService.js";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/json",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function inspectPayloadSafety(mimeType: string, fileName: string, buffer: Buffer): "CLEAN" | "QUARANTINED" {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith(".exe") || lowerName.endsWith(".bat") || lowerName.endsWith(".sh") || lowerName.endsWith(".dll")) {
    return "QUARANTINED";
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return "QUARANTINED";
  }
  // Reject MZ PE executables even if renamed
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return "QUARANTINED";
  }
  return "CLEAN";
}

export const customerPortalDocumentService = {
  async uploadDocument(input: {
    workspaceId: string;
    portalId?: string | null;
    customerAccountId: string;
    title: string;
    description?: string;
    category?: string;
    fileName: string;
    mimeType: string;
    contentBase64: string;
    uploadedByType: "INTERNAL_USER" | "EXTERNAL_CUSTOMER";
    uploadedById: string;
    uploadedByName: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
    expiresAt?: string;
    legalHold?: boolean;
  }) {
    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId: input.workspaceId },
    });
    if (!account) {
      throw Object.assign(new Error("Customer account not found in workspace"), { statusCode: 404 });
    }

    const cleanedBase64 = input.contentBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(cleanedBase64, "base64");
    if (buffer.length === 0) {
      throw Object.assign(new Error("Document content cannot be empty"), { statusCode: 400 });
    }
    if (buffer.length > MAX_FILE_BYTES) {
      throw Object.assign(new Error(`Document exceeds maximum allowed size (${MAX_FILE_BYTES} bytes)`), {
        statusCode: 413,
      });
    }

    const scanStatus = inspectPayloadSafety(input.mimeType, input.fileName, buffer);
    if (scanStatus === "QUARANTINED") {
      throw Object.assign(
        new Error(`File '${input.fileName}' with MIME '${input.mimeType}' failed security validation and was blocked.`),
        { statusCode: 400 }
      );
    }

    const checksumSha256 = crypto.createHash("sha256").update(buffer).digest("hex");

    const doc = await prisma.customerPortalDocument.create({
      data: {
        workspaceId: input.workspaceId,
        portalId: input.portalId || null,
        customerAccountId: input.customerAccountId,
        title: input.title,
        description: input.description,
        category: input.category || "DELIVERABLE",
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: buffer.length,
        checksumSha256,
        contentBase64: cleanedBase64,
        scanStatus,
        uploadedByType: input.uploadedByType,
        uploadedById: input.uploadedById,
        uploadedByName: input.uploadedByName,
        relatedEntityType: input.relatedEntityType,
        relatedEntityId: input.relatedEntityId,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        legalHold: input.legalHold ?? false,
      },
      select: {
        id: true,
        workspaceId: true,
        portalId: true,
        customerAccountId: true,
        title: true,
        description: true,
        category: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        checksumSha256: true,
        scanStatus: true,
        uploadedByType: true,
        uploadedByName: true,
        relatedEntityType: true,
        relatedEntityId: true,
        expiresAt: true,
        legalHold: true,
        downloadCount: true,
        createdAt: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.uploadedByType === "INTERNAL_USER" ? input.uploadedById : undefined,
      action: "PORTAL_DOCUMENT_UPLOADED",
      entityType: "CustomerPortalDocument",
      entityId: doc.id,
      metadata: {
        customerAccountId: input.customerAccountId,
        fileName: input.fileName,
        sizeBytes: buffer.length,
        uploadedByType: input.uploadedByType,
      },
    });

    if (input.portalId) {
      await customerPortalAnalyticsService.recordEvent({
        workspaceId: input.workspaceId,
        portalId: input.portalId,
        customerAccountId: input.customerAccountId,
        identityId: input.uploadedByType === "EXTERNAL_CUSTOMER" ? input.uploadedById : null,
        eventType: "DOCUMENT_UPLOADED",
        resourceType: "CustomerPortalDocument",
        resourceId: doc.id,
      });
    }

    return doc;
  },

  async listDocuments(workspaceId: string, customerAccountId?: string, portalId?: string) {
    return prisma.customerPortalDocument.findMany({
      where: {
        workspaceId,
        revokedAt: null,
        ...(customerAccountId ? { customerAccountId } : {}),
        ...(portalId ? { OR: [{ portalId }, { portalId: null }] } : {}),
      },
      select: {
        id: true,
        workspaceId: true,
        portalId: true,
        customerAccountId: true,
        title: true,
        description: true,
        category: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        checksumSha256: true,
        scanStatus: true,
        uploadedByType: true,
        uploadedByName: true,
        relatedEntityType: true,
        relatedEntityId: true,
        expiresAt: true,
        legalHold: true,
        downloadCount: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async issueDownloadToken(input: {
    workspaceId: string;
    documentId: string;
    customerAccountId?: string;
    issuedToType: "INTERNAL_USER" | "EXTERNAL_CUSTOMER";
    issuedToId: string;
  }) {
    const doc = await prisma.customerPortalDocument.findFirst({
      where: {
        id: input.documentId,
        workspaceId: input.workspaceId,
        ...(input.customerAccountId ? { customerAccountId: input.customerAccountId } : {}),
      },
    });
    if (!doc || doc.revokedAt) {
      throw Object.assign(new Error("Document not found or access has been revoked"), { statusCode: 404 });
    }
    if (doc.expiresAt && doc.expiresAt < new Date()) {
      throw Object.assign(new Error("Document download window has expired"), { statusCode: 410 });
    }
    if (doc.scanStatus !== "CLEAN") {
      throw Object.assign(new Error("Document cannot be downloaded while quarantined or pending scan"), {
        statusCode: 403,
      });
    }

    const rawToken = `ffp_doc_${crypto.randomBytes(24).toString("hex")}`;
    await prisma.customerPortalDocumentAccess.create({
      data: {
        workspaceId: input.workspaceId,
        documentId: doc.id,
        customerAccountId: doc.customerAccountId,
        tokenHash: hashPortalToken(rawToken),
        issuedToType: input.issuedToType,
        issuedToId: input.issuedToId,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes short-lived URL
      },
    });

    return {
      downloadToken: rawToken,
      expiresInSeconds: 300,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
    };
  },

  async consumeDownloadToken(documentId: string, rawToken: string) {
    const tokenHash = hashPortalToken(rawToken);
    const access = await prisma.customerPortalDocumentAccess.findUnique({
      where: { tokenHash },
      include: { document: true },
    });

    if (!access || access.documentId !== documentId) {
      throw Object.assign(new Error("Invalid document download token"), { statusCode: 403 });
    }
    if (access.expiresAt < new Date()) {
      throw Object.assign(new Error("Document download token expired"), { statusCode: 410 });
    }
    if (access.document.revokedAt || access.document.scanStatus !== "CLEAN") {
      throw Object.assign(new Error("Document is no longer available"), { statusCode: 403 });
    }

    await prisma.$transaction([
      prisma.customerPortalDocumentAccess.update({
        where: { id: access.id },
        data: { consumedAt: new Date() },
      }),
      prisma.customerPortalDocument.update({
        where: { id: access.documentId },
        data: { downloadCount: { increment: 1 } },
      }),
    ]);

    if (access.document.portalId) {
      await customerPortalAnalyticsService.recordEvent({
        workspaceId: access.workspaceId,
        portalId: access.document.portalId,
        customerAccountId: access.customerAccountId,
        identityId: access.issuedToType === "EXTERNAL_CUSTOMER" ? access.issuedToId : null,
        eventType: "DOCUMENT_DOWNLOADED",
        resourceType: "CustomerPortalDocument",
        resourceId: access.documentId,
      });
    }

    return {
      fileName: access.document.fileName,
      mimeType: access.document.mimeType,
      buffer: Buffer.from(access.document.contentBase64, "base64"),
    };
  },

  async revokeDocument(workspaceId: string, documentId: string, actorUserId: string) {
    const doc = await prisma.customerPortalDocument.findFirst({
      where: { id: documentId, workspaceId },
    });
    if (!doc) {
      throw Object.assign(new Error("Document not found"), { statusCode: 404 });
    }
    if (doc.legalHold) {
      throw Object.assign(new Error("Cannot delete or revoke a document under active legal hold"), {
        statusCode: 409,
      });
    }
    return prisma.customerPortalDocument.update({
      where: { id: doc.id },
      data: { revokedAt: new Date(), revokedByUserId: actorUserId },
      select: { id: true, revokedAt: true },
    });
  },
};
