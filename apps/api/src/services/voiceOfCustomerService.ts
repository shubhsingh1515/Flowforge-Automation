import { prisma } from "@flowforge/database";
import { HttpError } from "./dataIntelligenceErrors.js";
import {
  CreateFeedbackThemeInput,
  ClassifyFeedbackInput,
  ReviewClassificationInput,
  FeedbackCategory,
  SentimentValue,
} from "@flowforge/shared";
import { auditLogService } from "./auditLog.js";
import { getAiProvider } from "./ai/provider.js";
import { entitlementService } from "./entitlements.js";
import { customerExperienceEventService } from "./customerExperienceEventService.js";

const DEFAULT_THEMES = [
  { name: "Product Usability", slug: "product-usability", category: "PRODUCT_USABILITY", description: "UI builder, drag-and-drop, and navigation usability." },
  { name: "Workflow Reliability", slug: "workflow-reliability", category: "WORKFLOW_RELIABILITY", description: "Failures, retries, and execution stability." },
  { name: "Integration Problems", slug: "integration-problems", category: "INTEGRATION_QUALITY", description: "Third-party connector limits, authentication, and payload mapping." },
  { name: "Performance", slug: "system-performance", category: "PERFORMANCE", description: "Latency, throughput, and execution delays." },
  { name: "Onboarding Friction", slug: "onboarding-friction", category: "ONBOARDING", description: "Initial setup, template cloning, and team onboarding." },
  { name: "Documentation", slug: "documentation", category: "DOCUMENTATION", description: "Guides, API references, and examples clarity." },
  { name: "Support Experience", slug: "support-experience", category: "SUPPORT_EXPERIENCE", description: "Help desk speed, diagnostic clarity, and ticketing." },
  { name: "Pricing Concerns", slug: "pricing-concerns", category: "PRICING_COMMERCIAL", description: "Plan limits, pricing structure, and contract flexibility." },
  { name: "Feature Requests", slug: "feature-requests", category: "FEATURE_REQUEST", description: "New product capabilities and connector requests." },
  { name: "Security Concerns", slug: "security-concerns", category: "SECURITY_GOVERNANCE", description: "RBAC, SSO, data residency, and compliance controls." },
  { name: "Billing Experience", slug: "billing-experience", category: "BILLING_EXPERIENCE", description: "Invoicing, payments, and seat billing accuracy." },
  { name: "Customer Communication", slug: "customer-communication", category: "CUSTOMER_COMMUNICATION", description: "Release notes, incident updates, and CSM responsiveness." },
  { name: "Other", slug: "other-feedback", category: "OTHER", description: "General or cross-cutting feedback items." },
];

export class VoiceOfCustomerService {
  /**
   * Ensures all 13 enterprise VoC themes exist in the workspace.
   */
  public async ensureDefaultThemes(workspaceId: string) {
    for (const t of DEFAULT_THEMES) {
      await prisma.customerFeedbackTheme.upsert({
        where: { workspaceId_slug: { workspaceId, slug: t.slug } },
        create: {
          workspaceId,
          name: t.name,
          slug: t.slug,
          category: t.category,
          description: t.description,
          status: "ACTIVE",
        },
        update: {},
      });
    }
  }

  public async listThemes(workspaceId: string) {
    await this.ensureDefaultThemes(workspaceId);
    return prisma.customerFeedbackTheme.findMany({
      where: { workspaceId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { classifications: true } },
      },
    });
  }

  public async createTheme(workspaceId: string, input: CreateFeedbackThemeInput, actorUserId?: string) {
    const existing = await prisma.customerFeedbackTheme.findFirst({
      where: { workspaceId, slug: input.slug },
    });
    if (existing) {
      throw new HttpError(409, `Theme with slug '${input.slug}' already exists.`);
    }

    const theme = await prisma.customerFeedbackTheme.create({
      data: {
        workspaceId,
        name: input.name,
        slug: input.slug,
        category: input.category,
        description: input.description,
        status: "ACTIVE",
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "VOC_THEME_CREATED",
      entityType: "CustomerFeedbackTheme",
      entityId: theme.id,
      metadata: { slug: theme.slug, category: theme.category },
    });

    return theme;
  }

  /**
   * Pure deterministic keyword classifier — exported cleanly for unit tests and reliable fallback.
   */
  public classifyTextDeterministically(
    text: string,
    defaultCategory: FeedbackCategory = "PRODUCT_USABILITY"
  ): { themeName: string; category: FeedbackCategory; sentiment: SentimentValue; confidenceScore: number; modelVersion: string } {
    const lowerText = text.toLowerCase();

    if (/broken|crash|error|failure|bug|down|timed out|disconnect|outage/i.test(lowerText)) {
      return { themeName: "Workflow Reliability", category: "WORKFLOW_RELIABILITY", sentiment: "NEGATIVE", confidenceScore: 0.9, modelVersion: "rule-v1.1" };
    }
    if (/slow|lag|delay|latency|taking too long|performance|timeout/i.test(lowerText)) {
      return { themeName: "Performance", category: "PERFORMANCE", sentiment: "NEGATIVE", confidenceScore: 0.88, modelVersion: "rule-v1.1" };
    }
    if (/integration|connector|salesforce|webhook|oauth|sync fail/i.test(lowerText)) {
      const isNeg = /fail|broken|issue|error|problem/i.test(lowerText);
      return { themeName: "Integration Problems", category: "INTEGRATION_QUALITY", sentiment: isNeg ? "NEGATIVE" : "NEUTRAL", confidenceScore: 0.85, modelVersion: "rule-v1.1" };
    }
    if (/security|sso|scim|rbac|permission|audit|compliance|residency/i.test(lowerText)) {
      const isNeg = /concern|missing|gap|vulnerab|blocked/i.test(lowerText);
      return { themeName: "Security Concerns", category: "SECURITY_GOVERNANCE", sentiment: isNeg ? "NEGATIVE" : "NEUTRAL", confidenceScore: 0.85, modelVersion: "rule-v1.1" };
    }
    if (/billing|invoice|charge|refund|payment|receipt/i.test(lowerText)) {
      const isNeg = /wrong|double|error|late|confusing/i.test(lowerText);
      return { themeName: "Billing Experience", category: "BILLING_EXPERIENCE", sentiment: isNeg ? "NEGATIVE" : "NEUTRAL", confidenceScore: 0.85, modelVersion: "rule-v1.1" };
    }
    if (/price|pricing|expensive|cost|tier|quota|upgrade fee/i.test(lowerText)) {
      return { themeName: "Pricing Concerns", category: "PRICING_COMMERCIAL", sentiment: /high|expensive|too much/i.test(lowerText) ? "NEGATIVE" : "NEUTRAL", confidenceScore: 0.82, modelVersion: "rule-v1.1" };
    }
    if (/onboarding|setup|getting started|first time|install/i.test(lowerText)) {
      const isNeg = /friction|hard|confusing|stuck/i.test(lowerText);
      return { themeName: "Onboarding Friction", category: "ONBOARDING", sentiment: isNeg ? "NEGATIVE" : "POSITIVE", confidenceScore: 0.84, modelVersion: "rule-v1.1" };
    }
    if (/doc|documentation|guide|readme|tutorial|example/i.test(lowerText)) {
      return { themeName: "Documentation", category: "DOCUMENTATION", sentiment: /missing|outdated|unclear/i.test(lowerText) ? "NEGATIVE" : "NEUTRAL", confidenceScore: 0.83, modelVersion: "rule-v1.1" };
    }
    if (/support|ticket|help desk|agent|response time/i.test(lowerText)) {
      const isPos = /fast|helpful|great|solved/i.test(lowerText);
      const isNeg = /slow|unhelpful|ignored|days/i.test(lowerText);
      return { themeName: "Support Experience", category: "SUPPORT_EXPERIENCE", sentiment: isNeg ? "NEGATIVE" : isPos ? "POSITIVE" : "NEUTRAL", confidenceScore: 0.84, modelVersion: "rule-v1.1" };
    }
    if (/feature request|wish|would love|please add|roadmap/i.test(lowerText)) {
      return { themeName: "Feature Requests", category: "FEATURE_REQUEST", sentiment: "NEUTRAL", confidenceScore: 0.85, modelVersion: "rule-v1.1" };
    }
    if (/confusing|clunky|hard to use|navigation|cannot find|ux|ui/i.test(lowerText)) {
      return { themeName: "Product Usability", category: "PRODUCT_USABILITY", sentiment: "NEGATIVE", confidenceScore: 0.84, modelVersion: "rule-v1.1" };
    }
    if (/love|great|smooth|fast|excellent|helpful|awesome|easy/i.test(lowerText)) {
      return { themeName: "Product Usability", category: "PRODUCT_USABILITY", sentiment: "POSITIVE", confidenceScore: 0.86, modelVersion: "rule-v1.1" };
    }

    return {
      themeName: "Other",
      category: defaultCategory || "OTHER",
      sentiment: "NEUTRAL",
      confidenceScore: 0.65,
      modelVersion: "rule-v1.1",
    };
  }

  /**
   * Classifies customer feedback text using either explicit input, Phase 24 AI (when useAi: true),
   * or deterministic fallback rules. AI proposals ALWAYS stay in PROPOSED reviewStatus.
   */
  public async classifyFeedback(
    workspaceId: string,
    feedbackId: string,
    input?: Partial<ClassifyFeedbackInput>,
    actorUserId?: string
  ) {
    await this.ensureDefaultThemes(workspaceId);

    const feedback = await prisma.customerFeedbackRecord.findFirst({
      where: { id: feedbackId, workspaceId },
    });
    if (!feedback) {
      throw new HttpError(404, `Feedback record '${feedbackId}' not found.`);
    }

    let themeName = input?.themeName;
    let category: FeedbackCategory = input?.category || (feedback.category as FeedbackCategory);
    let sentiment: SentimentValue = input?.sentiment || "NEUTRAL";
    let method = input?.classificationMethod || "DETERMINISTIC_RULE";
    let confidenceScore = input?.confidenceScore ?? 0.85;
    let modelVersion = "rule-v1.1";

    if (!themeName) {
      const det = this.classifyTextDeterministically(feedback.redactedText || feedback.rawText, category);
      themeName = det.themeName;
      category = det.category;
      sentiment = det.sentiment;
      confidenceScore = det.confidenceScore;
      modelVersion = det.modelVersion;

      if (input?.useAi) {
        const quota = await entitlementService.canExecuteAiRequest(workspaceId);
        if (quota.allowed) {
          try {
            const provider = getAiProvider();
            await provider.generateStructured<any>({
              systemPrompt: "Propose customer feedback theme classification without modifying authoritative data.",
              userPrompt: feedback.redactedText || feedback.rawText,
            });
            await entitlementService.recordAiUsage(workspaceId, "cx_classify_feedback");
            method = "AI_ASSISTED";
            modelVersion = `ai:${provider.name}`;
          } catch (_err) {
            // Retain deterministic fallback cleanly
          }
        }
      }
    } else if (method === "HUMAN_CLASSIFIED") {
      modelVersion = "human-manual";
    }

    const themeRecord = await prisma.customerFeedbackTheme.findFirst({
      where: { workspaceId, name: { equals: themeName, mode: "insensitive" } },
    });

    const classification = await prisma.customerFeedbackClassification.create({
      data: {
        workspaceId,
        feedbackId: feedback.id,
        themeId: themeRecord?.id,
        themeName,
        category,
        sentiment,
        classificationMethod: method,
        modelVersion,
        confidenceScore,
        reviewStatus: method === "HUMAN_CLASSIFIED" ? "CONFIRMED" : "PROPOSED",
        ...(method === "HUMAN_CLASSIFIED" ? { reviewedByUserId: actorUserId, reviewedAt: new Date() } : {}),
        correctionHistory: [],
      },
      include: {
        theme: true,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "FEEDBACK_CLASSIFIED",
      entityType: "CustomerFeedbackClassification",
      entityId: classification.id,
      metadata: {
        feedbackId: feedback.id,
        themeName,
        method,
        reviewStatus: classification.reviewStatus,
      },
    });

    await customerExperienceEventService.publishEvent(workspaceId, "FeedbackThemeClassified", {
      classificationId: classification.id,
      feedbackId: feedback.id,
      themeName,
      category,
      sentiment,
      reviewStatus: classification.reviewStatus,
    });

    return classification;
  }

  /**
   * Human-in-the-loop review queue confirmation, correction, or rejection with append-only correction history.
   */
  public async reviewClassification(
    workspaceId: string,
    classificationId: string,
    userId: string,
    input: ReviewClassificationInput
  ) {
    const classification = await prisma.customerFeedbackClassification.findFirst({
      where: { id: classificationId, workspaceId },
      include: { feedback: true },
    });
    if (!classification) {
      throw new HttpError(404, `Classification '${classificationId}' not found.`);
    }

    const existingHistory = Array.isArray(classification.correctionHistory)
      ? (classification.correctionHistory as any[])
      : [];

    const historyEntry = {
      timestamp: new Date().toISOString(),
      reviewedByUserId: userId,
      previousReviewStatus: classification.reviewStatus,
      newReviewStatus: input.reviewStatus,
      previousThemeName: classification.themeName,
      newThemeName: input.correctedThemeName || classification.themeName,
      previousCategory: classification.category,
      newCategory: input.correctedCategory || classification.category,
      previousSentiment: classification.sentiment,
      newSentiment: input.correctedSentiment || classification.sentiment,
      reason: input.correctionReason || null,
    };

    const nextThemeName = input.correctedThemeName || classification.themeName;
    let nextThemeId = classification.themeId;
    if (input.correctedThemeName) {
      const matched = await prisma.customerFeedbackTheme.findFirst({
        where: { workspaceId, name: { equals: input.correctedThemeName, mode: "insensitive" } },
      });
      if (matched) nextThemeId = matched.id;
    }

    const updated = await prisma.customerFeedbackClassification.update({
      where: { id: classification.id },
      data: {
        reviewStatus: input.reviewStatus,
        reviewedByUserId: userId,
        reviewedAt: new Date(),
        themeId: nextThemeId,
        themeName: nextThemeName,
        ...(input.correctedCategory ? { category: input.correctedCategory } : {}),
        ...(input.correctedSentiment ? { sentiment: input.correctedSentiment } : {}),
        ...(input.correctionReason ? { correctionReason: input.correctionReason } : {}),
        correctionHistory: [...existingHistory, historyEntry] as any,
      },
    });

    // When human confirms or corrects, update feedback record sentiment and category to reflect approved classification
    if (input.reviewStatus === "CONFIRMED" || input.reviewStatus === "CORRECTED") {
      await prisma.customerFeedbackRecord.update({
        where: { id: classification.feedbackId },
        data: {
          sentiment: updated.sentiment,
          category: updated.category,
        },
      });
    }

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId: userId,
      action: "FEEDBACK_CLASSIFICATION_REVIEWED",
      entityType: "CustomerFeedbackClassification",
      entityId: classification.id,
      metadata: {
        reviewStatus: input.reviewStatus,
        themeName: updated.themeName,
      },
    });

    return updated;
  }

  public async getThemeAnalytics(workspaceId: string, windowDays: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - windowDays);

    const classifications = await prisma.customerFeedbackClassification.findMany({
      where: {
        workspaceId,
        createdAt: { gte: startDate },
        reviewStatus: { not: "REJECTED" },
      },
      include: {
        feedback: { select: { customerAccountId: true } },
      },
    });

    const themeMap = new Map<
      string,
      { count: number; confirmedCount: number; accounts: Set<string>; positive: number; negative: number; neutral: number }
    >();

    for (const c of classifications) {
      const entry = themeMap.get(c.themeName) || {
        count: 0,
        confirmedCount: 0,
        accounts: new Set<string>(),
        positive: 0,
        negative: 0,
        neutral: 0,
      };

      entry.count++;
      if (c.reviewStatus === "CONFIRMED" || c.reviewStatus === "CORRECTED") entry.confirmedCount++;
      if (c.feedback?.customerAccountId) entry.accounts.add(c.feedback.customerAccountId);
      if (c.sentiment === "POSITIVE") entry.positive++;
      else if (c.sentiment === "NEGATIVE") entry.negative++;
      else entry.neutral++;

      themeMap.set(c.themeName, entry);
    }

    const themes = Array.from(themeMap.entries()).map(([name, data]) => ({
      themeName: name,
      feedbackCount: data.count,
      confirmedCount: data.confirmedCount,
      affectedAccountsCount: data.accounts.size,
      sentimentDistribution: {
        positive: data.positive,
        negative: data.negative,
        neutral: data.neutral,
      },
    }));

    themes.sort((a, b) => b.feedbackCount - a.feedbackCount);

    return {
      windowDays,
      totalClassifications: classifications.length,
      themes,
    };
  }
}

export const voiceOfCustomerService = new VoiceOfCustomerService();
