import crypto from "crypto";
import { outboxService } from "./outboxService.js";
import { eventIngestionService } from "./eventIngestionService.js";
import { dataLineageService } from "./dataLineageService.js";
import { dataProductRegistryService } from "./dataProductRegistryService.js";
import { prisma } from "@flowforge/database";

export type CustomerExperienceDomainEvent =
  | "FeedbackReceived"
  | "SurveyPublished"
  | "SurveyResponseReceived"
  | "ExperienceMetricEvaluated"
  | "FeedbackThemeClassified"
  | "ExperienceIssueCreated"
  | "ExperienceIssueUpdated"
  | "ExperienceActionPlanCreated"
  | "ExperienceActionCompleted"
  | "ExperienceOutcomeVerified";

const EVENT_TYPE_MAP: Record<CustomerExperienceDomainEvent, string> = {
  FeedbackReceived: "experience.feedback_received",
  SurveyPublished: "experience.survey_published",
  SurveyResponseReceived: "experience.survey_response_received",
  ExperienceMetricEvaluated: "experience.metric_evaluated",
  FeedbackThemeClassified: "experience.feedback_theme_classified",
  ExperienceIssueCreated: "experience.issue_created",
  ExperienceIssueUpdated: "experience.issue_updated",
  ExperienceActionPlanCreated: "experience.action_plan_created",
  ExperienceActionCompleted: "experience.action_completed",
  ExperienceOutcomeVerified: "experience.outcome_verified",
};

export class CustomerExperienceEventService {
  /**
   * Publishes a minimized, non-PII Customer Experience domain event via transactional outbox
   * and platform event ingestion infrastructure.
   */
  public async publishEvent(
    workspaceId: string,
    eventName: CustomerExperienceDomainEvent,
    payload: Record<string, any>,
    options?: { idempotencyKey?: string; subject?: string; correlationId?: string }
  ) {
    const eventType = EVENT_TYPE_MAP[eventName];
    // Strict data minimization: strip rawText/freeTextFeedback/email keys if accidentally passed
    const { rawText: _raw, freeTextFeedback: _ft, recipientEmail: _em, email: _e, ...safePayload } = payload;

    const envelope = {
      domainEvent: eventName,
      occurredAt: new Date().toISOString(),
      ...safePayload,
    };

    try {
      await outboxService.enqueueEvent({
        workspaceId,
        eventType,
        payload: envelope,
        idempotencyKey: options?.idempotencyKey,
      });
    } catch (_err) {
      // Outbox errors must not break primary API flow in degraded states
    }

    try {
      await eventIngestionService.ingestSingleEvent(workspaceId, {
        eventType,
        schemaVersion: 1,
        source: "flowforge.customer-experience",
        subject: options?.subject,
        correlationId: options?.correlationId,
        deliveryKey: options?.idempotencyKey || `${eventType}_${crypto.randomBytes(6).toString("hex")}`,
        classification: "INTERNAL",
        data: envelope,
        metadata: { domain: "customer-experience", eventName },
      });
    } catch (_err) {
      // Subscription delivery errors are tracked separately
    }
  }

  /**
   * Registers Customer Experience data lineage nodes and edges for governance and traceability.
   */
  public async recordMetricLineage(workspaceId: string, metricType: string, customerAccountId?: string) {
    try {
      await dataLineageService.registerNode(workspaceId, {
        nodeKey: "source:customer-surveys",
        nodeType: "EVENT_SCHEMA",
        name: "Customer Survey Responses",
        version: "1",
      });

      const targetKey = customerAccountId
        ? `product:cx:${metricType.toLowerCase()}:${customerAccountId}`
        : `product:cx:${metricType.toLowerCase()}`;

      await dataLineageService.registerNode(workspaceId, {
        nodeKey: targetKey,
        nodeType: "DATA_PRODUCT",
        name: `Experience Metric (${metricType})`,
        version: "1",
      });

      await dataLineageService.registerEdge(workspaceId, {
        sourceNodeKey: "source:customer-surveys",
        targetNodeKey: targetKey,
        relationType: "PRODUCES",
        metadata: { deterministic: true, domain: "CUSTOMER_EXPERIENCE" },
      });
    } catch (_err) {
      // Non-blocking lineage capture
    }
  }

  /**
   * Registers or retrieves the governed Customer Experience Intelligence Data Product and links lineage.
   */
  public async syncExperienceDataProduct(workspaceId: string, actorUserId?: string) {
    const slug = "customer-experience-intelligence";
    let product = await prisma.dataProductDefinition.findUnique({
      where: { workspaceId_slug: { workspaceId, slug } },
    });

    if (!product) {
      product = await dataProductRegistryService.createProduct(
        workspaceId,
        {
          slug,
          name: "Customer Experience Intelligence & VoC",
          description: "Redacted customer feedback classifications, deterministic NPS/CSAT/CES metrics, and experience issues.",
          businessDomain: "CUSTOMER_EXPERIENCE",
          criticality: "HIGH",
          dataClassification: "INTERNAL",
          refreshStrategy: "ON_DEMAND",
          initialSchema: {
            type: "object",
            properties: {
              npsScore: { type: ["number", "null"] },
              csatRate: { type: ["number", "null"] },
              cesAverage: { type: ["number", "null"] },
              openHighSeverityIssues: { type: "number" },
              topThemes: { type: "array" },
            },
            required: ["openHighSeverityIssues", "topThemes"],
          },
        },
        actorUserId
      );
    }

    await dataLineageService.registerNode(workspaceId, {
      nodeKey: "source:customer-feedback",
      nodeType: "EVENT_SCHEMA",
      name: "Redacted Customer Feedback Registry",
      version: "1",
    });

    await dataLineageService.registerEdge(workspaceId, {
      sourceNodeKey: "source:customer-feedback",
      targetNodeKey: `product:${slug}`,
      relationType: "PRODUCES",
      metadata: { piiRedacted: true },
    });

    await dataLineageService.registerEdge(workspaceId, {
      sourceNodeKey: "source:customer-surveys",
      targetNodeKey: `product:${slug}`,
      relationType: "MATERIALIZES",
      metadata: { aggregatedMetrics: true },
    });

    return product;
  }
}

export const customerExperienceEventService = new CustomerExperienceEventService();
