import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { HttpError } from "./dataIntelligenceErrors.js";
import {
  CreateSurveyDefinitionInput,
  UpdateSurveyDefinitionInput,
  CreateSurveyVersionInput,
  DeliverSurveyInput,
  SubmitSurveyResponseInput,
  PublicSurveyResponseInput,
} from "@flowforge/shared";
import { customerFeedbackService } from "./customerFeedbackService.js";
import { auditLogService } from "./auditLog.js";
import { customerExperienceEventService } from "./customerExperienceEventService.js";

export class CustomerSurveyService {
  private hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  private classifyScore(surveyType: string, score?: number): string | null {
    if (score === undefined || score === null) return null;

    if (surveyType === "NPS") {
      if (score >= 9) return "PROMOTER";
      if (score >= 7) return "PASSIVE";
      return "DETRACTOR";
    }

    if (surveyType === "CSAT") {
      if (score >= 4) return "SATISFIED";
      if (score === 3) return "NEUTRAL";
      return "DISSATISFIED";
    }

    if (surveyType === "CES") {
      if (score >= 5) return "LOW_EFFORT";
      if (score === 4) return "MODERATE_EFFORT";
      return "HIGH_EFFORT";
    }

    return "COMPLETED";
  }

  private mapScoreToSentiment(surveyType: string, score?: number): "POSITIVE" | "NEUTRAL" | "NEGATIVE" | undefined {
    if (score === undefined || score === null) return undefined;
    if (surveyType === "NPS") return score >= 9 ? "POSITIVE" : score >= 7 ? "NEUTRAL" : "NEGATIVE";
    if (surveyType === "CSAT") return score >= 4 ? "POSITIVE" : score === 3 ? "NEUTRAL" : "NEGATIVE";
    if (surveyType === "CES") return score >= 5 ? "POSITIVE" : score === 4 ? "NEUTRAL" : "NEGATIVE";
    return undefined;
  }

  /**
   * Creates a survey definition and publishes immutable Version 1.
   */
  public async createDefinition(workspaceId: string, input: CreateSurveyDefinitionInput, actorUserId?: string) {
    const existing = await prisma.customerSurveyDefinition.findFirst({
      where: { workspaceId, slug: input.slug },
    });
    if (existing) {
      throw new HttpError(409, `Survey definition with slug '${input.slug}' already exists.`);
    }

    const orderedQuestions = input.initialQuestions.map((q, idx) => ({
      ...q,
      orderIndex: q.orderIndex ?? idx,
    }));

    const definition = await prisma.customerSurveyDefinition.create({
      data: {
        workspaceId,
        name: input.name,
        slug: input.slug,
        description: input.description,
        surveyType: input.surveyType,
        status: "ACTIVE",
        targetingRules: input.targetingRules || {},
        consentRequirements: input.consentRequirements || {},
        cooldownDays: input.cooldownDays || 30,
        currentVersionNumber: 1,
        versions: {
          create: {
            workspaceId,
            versionNumber: 1,
            isPublished: true,
            publishedAt: new Date(),
            publishedByUserId: actorUserId,
            title: input.title,
            introText: input.introText,
            thankYouText: input.thankYouText,
            questionsJson: orderedQuestions as any,
          },
        },
      },
      include: {
        versions: true,
        _count: { select: { deliveries: true, responses: true } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "SURVEY_DEFINITION_CREATED",
      entityType: "CustomerSurveyDefinition",
      entityId: definition.id,
      metadata: { surveySlug: definition.slug, surveyType: definition.surveyType, versionNumber: 1 },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "SurveyPublished", {
      surveyDefinitionId: definition.id,
      surveySlug: definition.slug,
      surveyType: definition.surveyType,
      versionNumber: 1,
    });

    return definition;
  }

  public async listDefinitions(workspaceId: string) {
    return prisma.customerSurveyDefinition.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: "desc" },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
        },
        _count: {
          select: {
            deliveries: true,
            responses: true,
          },
        },
      },
    });
  }

  public async getDefinition(workspaceId: string, idOrSlug: string) {
    const survey = await prisma.customerSurveyDefinition.findFirst({
      where: {
        workspaceId,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
        },
        _count: {
          select: { deliveries: true, responses: true },
        },
      },
    });

    if (!survey) {
      throw new HttpError(404, `Survey definition '${idOrSlug}' not found.`);
    }

    return survey;
  }

  public async updateDefinition(workspaceId: string, id: string, input: UpdateSurveyDefinitionInput, actorUserId?: string) {
    const survey = await this.getDefinition(workspaceId, id);

    const updated = await prisma.customerSurveyDefinition.update({
      where: { id: survey.id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.targetingRules ? { targetingRules: input.targetingRules } : {}),
        ...(input.consentRequirements ? { consentRequirements: input.consentRequirements } : {}),
        ...(input.cooldownDays ? { cooldownDays: input.cooldownDays } : {}),
      },
      include: {
        versions: { orderBy: { versionNumber: "desc" } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "SURVEY_DEFINITION_UPDATED",
      entityType: "CustomerSurveyDefinition",
      entityId: survey.id,
      metadata: { surveySlug: survey.slug, status: updated.status },
    });

    return updated;
  }

  /**
   * Creates an immutable new survey version. Existing published versions are never mutated.
   */
  public async createVersion(
    workspaceId: string,
    definitionId: string,
    userId: string,
    input: CreateSurveyVersionInput
  ) {
    const survey = await this.getDefinition(workspaceId, definitionId);
    const maxVersion = survey.versions.reduce((max, v) => Math.max(max, v.versionNumber), survey.currentVersionNumber);
    const nextVersionNumber = maxVersion + 1;

    const orderedQuestions = input.questionsJson.map((q, idx) => ({
      ...q,
      orderIndex: q.orderIndex ?? idx,
    }));

    const version = await prisma.customerSurveyVersion.create({
      data: {
        workspaceId,
        surveyDefinitionId: survey.id,
        versionNumber: nextVersionNumber,
        isPublished: input.publishImmediately || false,
        publishedAt: input.publishImmediately ? new Date() : null,
        publishedByUserId: input.publishImmediately ? userId : null,
        title: input.title,
        introText: input.introText,
        thankYouText: input.thankYouText,
        questionsJson: orderedQuestions as any,
      },
    });

    if (input.publishImmediately) {
      await prisma.customerSurveyDefinition.update({
        where: { id: survey.id },
        data: { currentVersionNumber: nextVersionNumber, status: "ACTIVE" },
      });

      await customerExperienceEventService.publishEvent(workspaceId, "SurveyPublished", {
        surveyDefinitionId: survey.id,
        surveySlug: survey.slug,
        surveyType: survey.surveyType,
        versionNumber: nextVersionNumber,
      });
    }

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "SURVEY_VERSION_CREATED",
      entityType: "CustomerSurveyVersion",
      entityId: version.id,
      metadata: { surveySlug: survey.slug, versionNumber: nextVersionNumber, isPublished: input.publishImmediately },
    });

    return version;
  }

  /**
   * Publishes an existing draft survey version immutably. Rejects re-publishing an already published version.
   */
  public async publishVersion(workspaceId: string, definitionId: string, versionNumber: number, userId: string) {
    const survey = await this.getDefinition(workspaceId, definitionId);

    const version = await prisma.customerSurveyVersion.findUnique({
      where: {
        surveyDefinitionId_versionNumber: {
          surveyDefinitionId: survey.id,
          versionNumber,
        },
      },
    });

    if (!version) {
      throw new HttpError(404, `Survey version ${versionNumber} not found for survey '${survey.name}'.`);
    }

    if (version.isPublished) {
      throw new HttpError(
        409,
        `Survey version ${versionNumber} is already published and immutable. Create a new version to make changes.`
      );
    }

    const updatedVersion = await prisma.customerSurveyVersion.update({
      where: { id: version.id },
      data: {
        isPublished: true,
        publishedAt: new Date(),
        publishedByUserId: userId,
      },
    });

    await prisma.customerSurveyDefinition.update({
      where: { id: survey.id },
      data: {
        currentVersionNumber: versionNumber,
        status: "ACTIVE",
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "SURVEY_VERSION_PUBLISHED",
      entityType: "CustomerSurveyVersion",
      entityId: version.id,
      metadata: { surveySlug: survey.slug, versionNumber },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "SurveyPublished", {
      surveyDefinitionId: survey.id,
      surveySlug: survey.slug,
      surveyType: survey.surveyType,
      versionNumber,
    });

    return updatedVersion;
  }

  /**
   * Delivers a survey to an account / contact, enforcing consent and cooldown policies.
   */
  public async deliverSurvey(workspaceId: string, input: DeliverSurveyInput, actorUserId?: string) {
    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw new HttpError(404, `Customer account '${input.customerAccountId}' not found.`);
    }

    const accountConsent = (account.consentMetadata as Record<string, any>) || {};
    if (accountConsent.surveyOptOut === true || accountConsent.doNotContact === true) {
      throw new HttpError(403, `Cannot send survey: Customer account '${account.name}' has opted out of surveys.`);
    }

    const survey = await this.getDefinition(workspaceId, input.surveyDefinitionId);
    if (survey.status !== "ACTIVE") {
      throw new HttpError(400, `Survey '${survey.name}' is not currently ACTIVE.`);
    }

    const latestPublishedVersion = await prisma.customerSurveyVersion.findFirst({
      where: {
        surveyDefinitionId: survey.id,
        isPublished: true,
      },
      orderBy: { versionNumber: "desc" },
    });
    if (!latestPublishedVersion) {
      throw new HttpError(400, `Survey '${survey.name}' does not have an active published version.`);
    }

    let recipientEmail = input.recipientEmail;
    if (input.contactId) {
      const contact = await prisma.customerContact.findFirst({
        where: { id: input.contactId, customerAccountId: input.customerAccountId, workspaceId },
      });
      if (!contact) {
        throw new HttpError(404, `Contact '${input.contactId}' not found for customer account.`);
      }

      if (contact.consentStatus === "OPTED_OUT") {
        throw new HttpError(
          403,
          `Cannot send survey: Contact has explicitly opted out of communications.`
        );
      }
      recipientEmail = contact.email;

      if (!input.overrideCooldown) {
        const cooldownDate = new Date();
        cooldownDate.setDate(cooldownDate.getDate() - survey.cooldownDays);

        const recentDelivery = await prisma.customerSurveyDelivery.findFirst({
          where: {
            workspaceId,
            surveyDefinitionId: survey.id,
            contactId: contact.id,
            sentAt: { gte: cooldownDate },
            status: { in: ["SENT", "DELIVERED", "OPENED", "RESPONDED"] },
          },
        });

        if (recentDelivery) {
          throw new HttpError(
            429,
            `Survey cooldown in effect: Contact was already surveyed on ${recentDelivery.sentAt.toISOString().slice(0, 10)}. Cooldown is ${survey.cooldownDays} days.`
          );
        }
      }
    }

    if (input.idempotencyKey) {
      const existing = await prisma.customerSurveyDelivery.findUnique({
        where: {
          workspaceId_idempotencyKey: {
            workspaceId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        select: {
          id: true,
          surveyDefinitionId: true,
          surveyVersionId: true,
          customerAccountId: true,
          contactId: true,
          channel: true,
          status: true,
          allowMultipleResponses: true,
          expiresAt: true,
          sentAt: true,
        },
      });
      if (existing) {
        return {
          delivery: existing,
          token: "[IDEMPOTENT_EXISTING_RECORD]",
        };
      }
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const secureTokenHash = this.hashToken(rawToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (input.expirationDays || 14));

    const delivery = await prisma.customerSurveyDelivery.create({
      data: {
        workspaceId,
        surveyDefinitionId: survey.id,
        surveyVersionId: latestPublishedVersion.id,
        customerAccountId: account.id,
        contactId: input.contactId,
        channel: input.channel,
        recipientEmail,
        status: "SENT",
        secureTokenHash,
        allowMultipleResponses: input.allowMultipleResponses || false,
        idempotencyKey: input.idempotencyKey,
        expiresAt,
        sentAt: new Date(),
      },
      include: {
        customerAccount: { select: { id: true, name: true } },
        contact: { select: { id: true, name: true, email: true } },
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "SURVEY_DELIVERED",
      entityType: "CustomerSurveyDelivery",
      entityId: delivery.id,
      metadata: {
        surveySlug: survey.slug,
        customerAccountId: account.id,
        channel: input.channel,
        allowMultipleResponses: delivery.allowMultipleResponses,
      },
    });

    return {
      delivery: {
        id: delivery.id,
        surveyDefinitionId: delivery.surveyDefinitionId,
        surveyVersionId: delivery.surveyVersionId,
        customerAccountId: delivery.customerAccountId,
        contactId: delivery.contactId,
        channel: delivery.channel,
        status: delivery.status,
        allowMultipleResponses: delivery.allowMultipleResponses,
        expiresAt: delivery.expiresAt,
        sentAt: delivery.sentAt,
        customerAccount: delivery.customerAccount,
        contact: delivery.contact,
      },
      token: rawToken, // Returned once to caller for URL dispatch
    };
  }

  /**
   * Lists survey delivery records without exposing token hashes.
   */
  public async listDeliveries(workspaceId: string, filters?: { surveyDefinitionId?: string; customerAccountId?: string }) {
    const where: any = { workspaceId };
    if (filters?.surveyDefinitionId) where.surveyDefinitionId = filters.surveyDefinitionId;
    if (filters?.customerAccountId) where.customerAccountId = filters.customerAccountId;

    return prisma.customerSurveyDelivery.findMany({
      where,
      orderBy: { sentAt: "desc" },
      take: 100,
      select: {
        id: true,
        surveyDefinitionId: true,
        surveyVersionId: true,
        customerAccountId: true,
        contactId: true,
        channel: true,
        status: true,
        allowMultipleResponses: true,
        responseCount: true,
        expiresAt: true,
        sentAt: true,
        respondedAt: true,
        revokedAt: true,
        revokeReason: true,
        surveyDefinition: { select: { id: true, name: true, slug: true, surveyType: true } },
        customerAccount: { select: { id: true, name: true } },
        contact: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Revokes a survey delivery token so it can no longer accept responses.
   */
  public async revokeDelivery(workspaceId: string, deliveryId: string, reason: string, actorUserId?: string) {
    const delivery = await prisma.customerSurveyDelivery.findFirst({
      where: { id: deliveryId, workspaceId },
    });
    if (!delivery) {
      throw new HttpError(404, `Survey delivery '${deliveryId}' not found.`);
    }

    const updated = await prisma.customerSurveyDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokedByUserId: actorUserId || "system",
        revokeReason: reason,
      },
      select: {
        id: true,
        status: true,
        revokedAt: true,
        revokeReason: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "SURVEY_DELIVERY_REVOKED",
      entityType: "CustomerSurveyDelivery",
      entityId: delivery.id,
      metadata: { reason },
    });

    return updated;
  }

  /**
   * Publicly retrieves ONLY non-sensitive survey definition metadata for a valid token.
   * Zero internal database IDs, workspace details, or customer emails are exposed.
   */
  public async getPublicSurveyByToken(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const delivery = await prisma.customerSurveyDelivery.findUnique({
      where: { secureTokenHash: tokenHash },
      include: {
        surveyDefinition: { select: { surveyType: true, status: true } },
        surveyVersion: {
          select: {
            versionNumber: true,
            title: true,
            introText: true,
            thankYouText: true,
            questionsJson: true,
          },
        },
      },
    });

    if (!delivery) {
      throw new HttpError(404, "Invalid or unrecognized survey token.");
    }
    if (delivery.status === "REVOKED" || delivery.revokedAt) {
      throw new HttpError(410, "This survey invitation has been revoked.");
    }
    if (new Date() > delivery.expiresAt) {
      if (delivery.status !== "EXPIRED") {
        await prisma.customerSurveyDelivery.update({
          where: { id: delivery.id },
          data: { status: "EXPIRED" },
        });
      }
      throw new HttpError(410, "This survey link has expired.");
    }
    if (!delivery.allowMultipleResponses && (delivery.status === "RESPONDED" || delivery.responseCount >= 1)) {
      throw new HttpError(409, "This survey invitation has already been completed.");
    }
    if (delivery.surveyDefinition.status !== "ACTIVE") {
      throw new HttpError(410, "This survey is no longer accepting responses.");
    }

    return {
      surveyType: delivery.surveyDefinition.surveyType,
      versionNumber: delivery.surveyVersion.versionNumber,
      title: delivery.surveyVersion.title,
      introText: delivery.surveyVersion.introText,
      thankYouText: delivery.surveyVersion.thankYouText,
      questions: delivery.surveyVersion.questionsJson,
      expiresAt: delivery.expiresAt,
    };
  }

  /**
   * Submits an authenticated or system survey response.
   */
  public async submitResponse(
    workspaceId: string,
    surveyDefinitionId: string,
    input: SubmitSurveyResponseInput,
    actorUserId?: string,
    surveyVersionIdOverride?: string
  ) {
    const survey = await this.getDefinition(workspaceId, surveyDefinitionId);

    const account = await prisma.customerAccount.findFirst({
      where: { id: input.customerAccountId, workspaceId },
    });
    if (!account) {
      throw new HttpError(404, `Customer account '${input.customerAccountId}' not found in workspace.`);
    }

    const versionToUse = surveyVersionIdOverride
      ? await prisma.customerSurveyVersion.findFirst({
          where: { id: surveyVersionIdOverride, surveyDefinitionId: survey.id },
        })
      : await prisma.customerSurveyVersion.findFirst({
          where: { surveyDefinitionId: survey.id, isPublished: true },
          orderBy: { versionNumber: "desc" },
        });

    if (!versionToUse) {
      throw new HttpError(400, "Survey does not have an active published version.");
    }

    const scoreClassification = this.classifyScore(survey.surveyType, input.primaryScore);

    const response = await prisma.customerSurveyResponse.create({
      data: {
        workspaceId,
        surveyDefinitionId: survey.id,
        surveyVersionId: versionToUse.id,
        surveyDeliveryId: input.surveyDeliveryId,
        customerAccountId: input.customerAccountId,
        contactId: input.contactId,
        primaryScore: input.primaryScore,
        scoreClassification,
        freeTextFeedback: input.freeTextFeedback,
        answersJson: input.answersJson || {},
        submittedAt: new Date(),
        isVerified: true,
      },
      include: {
        surveyDefinition: { select: { id: true, name: true, slug: true, surveyType: true } },
        customerAccount: { select: { id: true, name: true, slug: true } },
        contact: { select: { id: true, name: true, email: true } },
      },
    });

    if (input.surveyDeliveryId) {
      await prisma.customerSurveyDelivery.update({
        where: { id: input.surveyDeliveryId },
        data: {
          status: "RESPONDED",
          respondedAt: new Date(),
          responseCount: { increment: 1 },
        },
      });
    }

    if (input.freeTextFeedback && input.freeTextFeedback.trim().length > 0) {
      let feedbackType: any = "UNSOLICITED_FEEDBACK";
      if (survey.surveyType === "NPS") feedbackType = "NPS_COMMENT";
      else if (survey.surveyType === "CSAT") feedbackType = "CSAT_COMMENT";
      else if (survey.surveyType === "CES") feedbackType = "CES_COMMENT";

      await customerFeedbackService.createFeedback(
        workspaceId,
        {
          customerAccountId: input.customerAccountId,
          contactId: input.contactId,
          source: "SURVEY",
          category: "PRODUCT_USABILITY",
          feedbackType,
          rawText: input.freeTextFeedback,
          sentiment: this.mapScoreToSentiment(survey.surveyType, input.primaryScore),
          rating: input.primaryScore,
          sourceSystem: `survey:${survey.slug}`,
          externalRecordId: response.id,
          idempotencyKey: `survey_resp_${response.id}`,
        },
        actorUserId
      );
    }

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "SURVEY_RESPONSE_RECORDED",
      entityType: "CustomerSurveyResponse",
      entityId: response.id,
      metadata: {
        surveySlug: survey.slug,
        scoreClassification,
        hasComment: Boolean(input.freeTextFeedback?.trim()),
      },
    });

    await customerExperienceEventService.publishEvent(
      workspaceId,
      "SurveyResponseReceived",
      {
        responseId: response.id,
        surveyDefinitionId: survey.id,
        surveyType: survey.surveyType,
        customerAccountId: input.customerAccountId,
        primaryScore: input.primaryScore,
        scoreClassification,
      },
      {
        idempotencyKey: `cx_resp_${response.id}`,
        subject: `CustomerAccount:${input.customerAccountId}`,
      }
    );

    return response;
  }

  /**
   * Validates opaque secure token and processes public survey submission without leaking internal data.
   */
  public async submitPublicResponse(input: PublicSurveyResponseInput) {
    const tokenHash = this.hashToken(input.token);

    const delivery = await prisma.customerSurveyDelivery.findUnique({
      where: { secureTokenHash: tokenHash },
      include: {
        surveyDefinition: true,
      },
    });

    if (!delivery) {
      throw new HttpError(404, "Invalid or unrecognized survey response token.");
    }

    if (delivery.status === "REVOKED" || delivery.revokedAt) {
      throw new HttpError(410, "This survey invitation has been revoked.");
    }

    if (new Date() > delivery.expiresAt) {
      await prisma.customerSurveyDelivery.update({
        where: { id: delivery.id },
        data: { status: "EXPIRED" },
      });
      throw new HttpError(410, "This survey link has expired.");
    }

    if (!delivery.allowMultipleResponses && (delivery.status === "RESPONDED" || delivery.responseCount >= 1)) {
      throw new HttpError(409, "This survey invitation has already been completed.");
    }

    return this.submitResponse(
      delivery.workspaceId,
      delivery.surveyDefinitionId,
      {
        surveyDeliveryId: delivery.id,
        customerAccountId: delivery.customerAccountId,
        contactId: delivery.contactId || undefined,
        primaryScore: input.primaryScore,
        freeTextFeedback: input.freeTextFeedback,
        answersJson: input.answersJson,
      },
      undefined,
      delivery.surveyVersionId
    );
  }

  public async listResponses(workspaceId: string, filters?: { surveyDefinitionId?: string; customerAccountId?: string }) {
    const where: any = { workspaceId };
    if (filters?.surveyDefinitionId) where.surveyDefinitionId = filters.surveyDefinitionId;
    if (filters?.customerAccountId) where.customerAccountId = filters.customerAccountId;

    return prisma.customerSurveyResponse.findMany({
      where,
      orderBy: { submittedAt: "desc" },
      take: 100,
      include: {
        surveyDefinition: { select: { id: true, name: true, slug: true, surveyType: true } },
        customerAccount: { select: { id: true, name: true, slug: true } },
        contact: { select: { id: true, name: true, email: true } },
      },
    });
  }
}

export const customerSurveyService = new CustomerSurveyService();
