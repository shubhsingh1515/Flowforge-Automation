import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { authenticateRequest } from "../plugins/auth.js";
import { customerFeedbackService } from "../services/customerFeedbackService.js";
import { customerSurveyService } from "../services/customerSurveyService.js";
import { customerExperienceMetricsService } from "../services/customerExperienceMetricsService.js";
import { voiceOfCustomerService } from "../services/voiceOfCustomerService.js";
import { customerExperienceIssueService } from "../services/customerExperienceIssueService.js";
import { customerExperienceOverviewService } from "../services/customerExperienceOverviewService.js";
import { customerExperienceAiService } from "../services/customerExperienceAiService.js";
import { customerExperienceEventService } from "../services/customerExperienceEventService.js";
import {
  CreateFeedbackRecordSchema,
  UpdateFeedbackStatusSchema,
  ResolveFeedbackSchema,
  LinkFeedbackDuplicateSchema,
  CreateSurveyDefinitionSchema,
  UpdateSurveyDefinitionSchema,
  CreateSurveyVersionSchema,
  DeliverSurveySchema,
  RevokeSurveyDeliverySchema,
  SubmitSurveyResponseSchema,
  PublicSurveyResponseSchema,
  CreateFeedbackThemeSchema,
  ClassifyFeedbackSchema,
  ReviewClassificationSchema,
  CreateExperienceIssueSchema,
  UpdateExperienceIssueSchema,
  LinkFeedbackToIssueSchema,
  CreateActionPlanSchema,
  UpdateActionPlanSchema,
  ApproveActionPlanSchema,
  VerifyActionOutcomeSchema,
  AiExperienceAnalysisSchema,
  FeedbackFilterSchema,
  ExperienceMetricQuerySchema,
} from "@flowforge/shared";

function requireWorkspaceRoles(allowedRoles: readonly string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const role = request.authUser?.workspaceRole;
    if (!role || !allowedRoles.includes(role)) {
      return reply.status(403).send({
        error: "Forbidden",
        message: `Workspace role '${role || "NONE"}' is not authorized for this action. Required: ${allowedRoles.join(", ")}`,
        statusCode: 403,
      });
    }
  };
}

const WRITE_ROLES = ["OWNER", "ADMIN", "OPERATOR", "MEMBER"] as const;
const GOVERNANCE_ROLES = ["OWNER", "ADMIN"] as const;

export async function customerExperienceRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // ==========================================
  // 1. EXECUTIVE EXPERIENCE OVERVIEW & AI / DATA PRODUCT GOVERNANCE
  // ==========================================

  app.get(
    "/customer-experience/overview",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Experience"],
        summary: "Executive overview of customer satisfaction, feedback, and issues",
        querystring: z.object({
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const overview = await customerExperienceOverviewService.getOverview(
        workspaceId,
        request.query.customerAccountId
      );
      return reply.send({ data: overview });
    }
  );

  app.post(
    "/customer-experience/ai/analyze",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Experience AI"],
        summary: "Generate cited, reviewable AI analysis proposal for customer experience signals",
        body: AiExperienceAnalysisSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const proposal = await customerExperienceAiService.generateExperienceAnalysis(
        workspaceId,
        request.body,
        userId
      );
      return reply.status(200).send({ data: proposal });
    }
  );

  app.post(
    "/customer-experience/data-products/sync",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Experience"],
        summary: "Register and synchronize Customer Experience Intelligence data product & lineage",
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const product = await customerExperienceEventService.syncExperienceDataProduct(workspaceId, userId);
      return reply.send({ data: product });
    }
  );

  // ==========================================
  // 2. CUSTOMER FEEDBACK REGISTRY
  // ==========================================

  app.post(
    "/customer-feedback",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Feedback"],
        summary: "Create a customer feedback record",
        body: CreateFeedbackRecordSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const feedback = await customerFeedbackService.createFeedback(workspaceId, request.body as any, userId);
      return reply.status(201).send({ data: feedback });
    }
  );

  app.get(
    "/customer-feedback",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Feedback"],
        summary: "List customer feedback records with filtering, sorting, and pagination",
        querystring: FeedbackFilterSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const result = await customerFeedbackService.listFeedback(workspaceId, request.query as any);
      return reply.send({ data: result });
    }
  );

  app.get(
    "/customer-feedback/:id",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Feedback"],
        summary: "Get customer feedback details by ID",
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const feedback = await customerFeedbackService.getFeedback(workspaceId, request.params.id);
      return reply.send({ data: feedback });
    }
  );

  app.patch(
    "/customer-feedback/:id/status",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Feedback"],
        summary: "Update feedback status or owner",
        params: z.object({ id: z.string().uuid() }),
        body: UpdateFeedbackStatusSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerFeedbackService.updateStatus(workspaceId, request.params.id, request.body, userId);
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-feedback/:id/resolve",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Feedback"],
        summary: "Resolve customer feedback with verified evidence",
        params: z.object({ id: z.string().uuid() }),
        body: ResolveFeedbackSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const resolved = await customerFeedbackService.resolveFeedback(
        workspaceId,
        request.params.id,
        userId || "system",
        request.body
      );
      return reply.send({ data: resolved });
    }
  );

  app.post(
    "/customer-feedback/:id/duplicate",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Feedback"],
        summary: "Mark feedback as duplicate of an existing record",
        params: z.object({ id: z.string().uuid() }),
        body: LinkFeedbackDuplicateSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerFeedbackService.linkDuplicate(
        workspaceId,
        request.params.id,
        request.body.duplicateOfFeedbackId,
        userId
      );
      return reply.send({ data: updated });
    }
  );

  // ==========================================
  // 3. SURVEYS, DELIVERIES & SECURE PUBLIC TOKENS
  // ==========================================

  app.post(
    "/customer-surveys",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Create a survey definition and publish version 1",
        body: CreateSurveyDefinitionSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const survey = await customerSurveyService.createDefinition(workspaceId, request.body, userId);
      return reply.status(201).send({ data: survey });
    }
  );

  app.get(
    "/customer-surveys",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Surveys"],
        summary: "List survey definitions in workspace",
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const surveys = await customerSurveyService.listDefinitions(workspaceId);
      return reply.send({ data: surveys });
    }
  );

  app.get(
    "/customer-surveys/deliveries",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Surveys"],
        summary: "List survey deliveries (without token secrets)",
        querystring: z.object({
          surveyDefinitionId: z.string().uuid().optional(),
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const deliveries = await customerSurveyService.listDeliveries(workspaceId, request.query);
      return reply.send({ data: deliveries });
    }
  );

  app.post(
    "/customer-surveys/deliveries/:id/revoke",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Revoke an active survey response token",
        params: z.object({ id: z.string().uuid() }),
        body: RevokeSurveyDeliverySchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const revoked = await customerSurveyService.revokeDelivery(
        workspaceId,
        request.params.id,
        request.body.reason,
        userId
      );
      return reply.send({ data: revoked });
    }
  );

  app.get(
    "/customer-surveys/responses",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Surveys"],
        summary: "List survey responses",
        querystring: z.object({
          surveyDefinitionId: z.string().uuid().optional(),
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const responses = await customerSurveyService.listResponses(workspaceId, request.query);
      return reply.send({ data: responses });
    }
  );

  app.get(
    "/customer-surveys/:id",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Get survey definition details by ID or slug",
        params: z.object({ id: z.string() }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const survey = await customerSurveyService.getDefinition(workspaceId, request.params.id);
      return reply.send({ data: survey });
    }
  );

  app.patch(
    "/customer-surveys/:id",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Update survey definition metadata",
        params: z.object({ id: z.string().uuid() }),
        body: UpdateSurveyDefinitionSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerSurveyService.updateDefinition(workspaceId, request.params.id, request.body, userId);
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-surveys/:id/versions",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Create a new immutable survey version",
        params: z.object({ id: z.string().uuid() }),
        body: CreateSurveyVersionSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const version = await customerSurveyService.createVersion(
        workspaceId,
        request.params.id,
        userId || "system",
        request.body
      );
      return reply.status(201).send({ data: version });
    }
  );

  app.post(
    "/customer-surveys/:id/versions/:versionNumber/publish",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Publish a draft survey version immutably",
        params: z.object({ id: z.string().uuid(), versionNumber: z.coerce.number().int() }),
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const version = await customerSurveyService.publishVersion(
        workspaceId,
        request.params.id,
        request.params.versionNumber,
        userId || "system"
      );
      return reply.send({ data: version });
    }
  );

  app.post(
    "/customer-surveys/deliver",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Deliver survey invitation enforcing consent and cooldown limits",
        body: DeliverSurveySchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      if (request.body.overrideCooldown && !GOVERNANCE_ROLES.includes(request.authUser!.workspaceRole as any)) {
        return reply.status(403).send({
          error: "Forbidden",
          message: "Only workspace ADMIN or OWNER may override survey delivery cooldowns.",
          statusCode: 403,
        });
      }
      const deliveryResult = await customerSurveyService.deliverSurvey(workspaceId, request.body, userId);
      return reply.status(201).send({ data: deliveryResult });
    }
  );

  app.post(
    "/customer-surveys/:id/responses",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Customer Surveys"],
        summary: "Submit an authenticated survey response",
        params: z.object({ id: z.string().uuid() }),
        body: SubmitSurveyResponseSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const response = await customerSurveyService.submitResponse(
        workspaceId,
        request.params.id,
        request.body,
        userId
      );
      return reply.status(201).send({ data: response });
    }
  );

  // Public Survey Fetch by Token (strictly rate-limited, zero internal identifiers)
  app.get(
    "/customer-surveys/public/:token",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        tags: ["Customer Surveys Public"],
        summary: "Fetch non-sensitive public survey schema using secure token",
        params: z.object({ token: z.string().min(16) }),
      },
    },
    async (request, reply) => {
      const publicSurvey = await customerSurveyService.getPublicSurveyByToken(request.params.token);
      return reply.send({ data: publicSurvey });
    }
  );

  // Public Survey Response Submission (strictly rate-limited, token-validated)
  app.post(
    "/customer-surveys/public/respond",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        tags: ["Customer Surveys Public"],
        summary: "Submit a survey response via public secure token",
        body: PublicSurveyResponseSchema,
      },
    },
    async (request, reply) => {
      const response = await customerSurveyService.submitPublicResponse(request.body);
      return reply.status(201).send({ data: { success: true, responseId: response.id } });
    }
  );

  // ==========================================
  // 4. EXPERIENCE METRICS ENGINE
  // ==========================================

  app.get(
    "/customer-experience/metrics/evaluate",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Experience Metrics"],
        summary: "Evaluate NPS, CSAT, or CES metrics",
        querystring: ExperienceMetricQuerySchema,
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const result = await customerExperienceMetricsService.evaluateMetrics(workspaceId, request.query);
      return reply.send({ data: result });
    }
  );

  app.get(
    "/customer-experience/metrics/history",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Customer Experience Metrics"],
        summary: "Get past metric evaluation snapshots",
        querystring: z.object({
          metricType: z.string().optional(),
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const history = await customerExperienceMetricsService.getHistory(
        workspaceId,
        request.query.metricType,
        request.query.customerAccountId
      );
      return reply.send({ data: history });
    }
  );

  // ==========================================
  // 5. VOICE OF CUSTOMER: THEMES & CLASSIFICATION
  // ==========================================

  app.get(
    "/customer-experience/themes",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Voice of Customer Themes"],
        summary: "List Voice of Customer themes",
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const themes = await voiceOfCustomerService.listThemes(workspaceId);
      return reply.send({ data: themes });
    }
  );

  app.post(
    "/customer-experience/themes",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Voice of Customer Themes"],
        summary: "Create a Voice of Customer theme",
        body: CreateFeedbackThemeSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const theme = await voiceOfCustomerService.createTheme(workspaceId, request.body, userId);
      return reply.status(201).send({ data: theme });
    }
  );

  app.get(
    "/customer-experience/themes/analytics",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Voice of Customer Themes"],
        summary: "Retrieve theme analytics, frequency, and sentiment distribution",
        querystring: z.object({
          windowDays: z.coerce.number().int().min(1).max(365).default(30),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const analytics = await voiceOfCustomerService.getThemeAnalytics(workspaceId, request.query.windowDays);
      return reply.send({ data: analytics });
    }
  );

  app.post(
    "/customer-feedback/:id/classify",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Voice of Customer Themes"],
        summary: "Classify feedback text deterministically or via governed AI proposal",
        params: z.object({ id: z.string().uuid() }),
        body: ClassifyFeedbackSchema.partial().optional(),
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const classification = await voiceOfCustomerService.classifyFeedback(
        workspaceId,
        request.params.id,
        request.body,
        userId
      );
      return reply.status(201).send({ data: classification });
    }
  );

  app.post(
    "/customer-experience/classifications/:id/review",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Voice of Customer Themes"],
        summary: "Confirm, correct, or reject feedback classification",
        params: z.object({ id: z.string().uuid() }),
        body: ReviewClassificationSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await voiceOfCustomerService.reviewClassification(
        workspaceId,
        request.params.id,
        userId || "system",
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  // ==========================================
  // 6. EXPERIENCE ISSUES & CLOSED-LOOP ACTION PLANS
  // ==========================================

  app.post(
    "/customer-experience/issues/check-duplicates",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Experience Issues"],
        summary: "Deterministically check for existing similar experience issues before creating a duplicate",
        body: z.object({
          title: z.string().min(3),
          category: z.string().default("PRODUCT_USABILITY"),
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const matches = await customerExperienceIssueService.findPotentialDuplicates(
        workspaceId,
        request.body.title,
        request.body.category,
        request.body.customerAccountId
      );
      return reply.send({ data: matches });
    }
  );

  app.post(
    "/customer-experience/issues",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Create an experience issue linked to customer feedback",
        body: CreateExperienceIssueSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const issue = await customerExperienceIssueService.createIssue(workspaceId, request.body, userId);
      return reply.status(201).send({ data: issue });
    }
  );

  app.get(
    "/customer-experience/issues",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Experience Issues"],
        summary: "List experience issues with status and severity filters",
        querystring: z.object({
          status: z.string().optional(),
          severity: z.string().optional(),
          customerAccountId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const issues = await customerExperienceIssueService.listIssues(workspaceId, request.query);
      return reply.send({ data: issues });
    }
  );

  app.get(
    "/customer-experience/issues/:id",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Experience Issues"],
        summary: "Get experience issue details by ID",
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const issue = await customerExperienceIssueService.getIssue(workspaceId, request.params.id);
      return reply.send({ data: issue });
    }
  );

  app.patch(
    "/customer-experience/issues/:id",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Update experience issue lifecycle status or root cause",
        params: z.object({ id: z.string().uuid() }),
        body: UpdateExperienceIssueSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerExperienceIssueService.updateIssue(
        workspaceId,
        request.params.id,
        request.body,
        userId
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-experience/issues/:id/feedback",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Link feedback record to experience issue",
        params: z.object({ id: z.string().uuid() }),
        body: LinkFeedbackToIssueSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const link = await customerExperienceIssueService.linkFeedback(
        workspaceId,
        request.params.id,
        request.body.feedbackId,
        userId
      );
      return reply.status(201).send({ data: link });
    }
  );

  app.post(
    "/customer-experience/issues/:id/actions",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Create a closed-loop action plan for an issue",
        params: z.object({ id: z.string().uuid() }),
        body: CreateActionPlanSchema.omit({ issueId: true }),
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const actionPlan = await customerExperienceIssueService.createActionPlan(
        workspaceId,
        { ...request.body, issueId: request.params.id },
        userId
      );
      return reply.status(201).send({ data: actionPlan });
    }
  );

  app.patch(
    "/customer-experience/actions/:id",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Update action plan milestones, progress, or completion",
        params: z.object({ id: z.string().uuid() }),
        body: UpdateActionPlanSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerExperienceIssueService.updateActionPlan(
        workspaceId,
        request.params.id,
        request.body,
        userId
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-experience/actions/:id/approve",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(GOVERNANCE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Approve or reject a corrective action plan (ADMIN/OWNER governance)",
        params: z.object({ id: z.string().uuid() }),
        body: ApproveActionPlanSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const updated = await customerExperienceIssueService.approveActionPlan(
        workspaceId,
        request.params.id,
        userId || "system",
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/customer-experience/actions/:id/verify-outcome",
    {
      preHandler: [authenticateRequest, requireWorkspaceRoles(WRITE_ROLES)],
      schema: {
        tags: ["Experience Issues"],
        summary: "Verify post-action metric outcome against equivalent pre-action baseline",
        params: z.object({ id: z.string().uuid() }),
        body: VerifyActionOutcomeSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, userId } = request.authUser!;
      const verified = await customerExperienceIssueService.verifyActionOutcome(
        workspaceId,
        request.params.id,
        userId || "system",
        request.body
      );
      return reply.send({ data: verified });
    }
  );
}
