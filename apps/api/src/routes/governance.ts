import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "@flowforge/database";
import {
  UpdateGovernancePolicySchema,
  CreateGovernancePolicySchema,
  UpdateGovernancePolicyDraftSchema,
  TestGovernancePolicySchema,
  AssignGovernancePolicySchema,
  EvaluateGovernanceActionSchema,
  CreateGovernanceApprovalRequestSchema,
  DecideGovernanceApprovalSchema,
  CreatePolicyExceptionSchema,
  DecidePolicyExceptionSchema,
  GenerateGovernanceReportSchema,
} from "@flowforge/shared";
import { authenticateRequest } from "../plugins/auth.js";
import { governanceService } from "../services/governance.js";
import { policyEngineService } from "../services/policyEngineService.js";
import { governanceApprovalService } from "../services/governanceApprovalService.js";
import { governanceExceptionService } from "../services/governanceExceptionService.js";
import { workflowRiskService } from "../services/workflowRiskService.js";
import { governanceReportService } from "../services/governanceReportService.js";
import { deploymentService } from "../services/deployments.js";

async function requireAdminRoles(request: FastifyRequest, reply: FastifyReply) {
  const role = request.authUser?.workspaceRole;
  if (role !== "OWNER" && role !== "ADMIN") {
    return reply.status(403).send({
      error: "Forbidden",
      message: "Only workspace OWNER or ADMIN users may manage governance policies.",
      statusCode: 403,
    });
  }
}

export async function governanceRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Legacy Workspace Governance Policy Endpoints (Preserved)
  app.get(
    "/governance/policy",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Enterprise Governance"],
        summary: "Retrieve the active governance policy for the workspace",
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const policy = await governanceService.getEffectivePolicy(workspaceId);
      return reply.send(policy);
    }
  );

  app.patch(
    "/governance/policy",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Enterprise Governance"],
        summary: "Update workspace governance policies (Admin / Owner only)",
        body: UpdateGovernancePolicySchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, id: userId, workspaceRole } = request.authUser!;
      const updated = await governanceService.updatePolicy(
        workspaceId,
        userId,
        workspaceRole,
        request.body
      );
      return reply.send(updated);
    }
  );

  app.get(
    "/governance/audit-logs",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Enterprise Governance"],
        summary: "Query paginated audit logs for the workspace",
        querystring: z.object({
          page: z.coerce.number().optional().default(1),
          limit: z.coerce.number().optional().default(20),
          action: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      const result = await governanceService.queryAuditLogs(workspaceId, request.query);
      return reply.send(result);
    }
  );

  // ==========================================
  // PHASE 30: ADVANCED WORKFLOW GOVERNANCE & POLICY ENGINE
  // ==========================================

  app.get(
    "/governance/overview",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Workflow Governance (P30)"], summary: "Live governance metrics overview" },
    },
    async (request, reply) => {
      const summary = await governanceReportService.getOverviewSummary(request.authUser!.workspaceId);
      return reply.send({ data: summary });
    }
  );

  app.get(
    "/governance/policies",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({
          category: z.string().optional(),
          status: z.string().optional(),
          search: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const list = await policyEngineService.listPolicies(request.authUser!.workspaceId, request.query);
      return reply.send({ data: list });
    }
  );

  app.post(
    "/governance/policies",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        body: CreateGovernancePolicySchema,
      },
    },
    async (request, reply) => {
      const created = await policyEngineService.createPolicy(
        request.authUser!.workspaceId,
        request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: created });
    }
  );

  app.get(
    "/governance/policies/:policyId",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const policy = await policyEngineService.getPolicy(
        request.authUser!.workspaceId,
        request.params.policyId
      );
      return reply.send({ data: policy });
    }
  );

  app.patch(
    "/governance/policies/:policyId",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
        body: UpdateGovernancePolicyDraftSchema,
      },
    },
    async (request, reply) => {
      const updated = await policyEngineService.updateDraft(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id,
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/governance/policies/:policyId/publish",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const updated = await policyEngineService.publishPolicyVersion(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/governance/policies/:policyId/clone",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
        body: z.object({
          slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
          name: z.string().min(3).max(140),
        }),
      },
    },
    async (request, reply) => {
      const cloned = await policyEngineService.clonePolicy(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id,
        request.body.slug,
        request.body.name
      );
      return reply.status(201).send({ data: cloned });
    }
  );

  app.post(
    "/governance/policies/:policyId/disable",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const updated = await policyEngineService.setPolicyStatus(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id,
        "DISABLED"
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/governance/policies/:policyId/retire",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const updated = await policyEngineService.setPolicyStatus(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id,
        "RETIRED"
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/governance/policies/:policyId/assign",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
        body: AssignGovernancePolicySchema,
      },
    },
    async (request, reply) => {
      const assignment = await policyEngineService.assignScope(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: assignment });
    }
  );

  app.get(
    "/governance/policies/:policyId/versions/compare",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
        querystring: z.object({
          fromVersion: z.coerce.number().int().min(1),
          toVersion: z.coerce.number().int().min(1),
        }),
      },
    },
    async (request, reply) => {
      const diff = await policyEngineService.compareVersions(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.query.fromVersion,
        request.query.toVersion
      );
      return reply.send({ data: diff });
    }
  );

  app.post(
    "/governance/policies/:policyId/test",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ policyId: z.string().uuid() }),
        body: TestGovernancePolicySchema,
      },
    },
    async (request, reply) => {
      const res = await policyEngineService.testPolicy(
        request.authUser!.workspaceId,
        request.params.policyId,
        request.body
      );
      return reply.send({ data: res });
    }
  );

  app.post(
    "/governance/evaluations/evaluate",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        body: EvaluateGovernanceActionSchema,
      },
    },
    async (request, reply) => {
      const { workspaceId, id: actorUserId, workspaceRole, isApiKey } = request.authUser!;
      const res = await policyEngineService.evaluatePolicy({
        workspaceId,
        actorUserId,
        actorRole: workspaceRole,
        actorType: isApiKey ? "API_KEY" : "USER",
        ...request.body,
      });
      return reply.send({ data: res });
    }
  );

  app.get(
    "/governance/evaluations",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({
          decision: z.string().optional(),
          workflowId: z.string().uuid().optional(),
          action: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(200).optional(),
        }),
      },
    },
    async (request, reply) => {
      const list = await policyEngineService.listEvaluations(request.authUser!.workspaceId, request.query);
      return reply.send({ data: list });
    }
  );

  app.get(
    "/governance/approvals",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({
          status: z.string().optional(),
          workflowId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const list = await governanceApprovalService.listApprovalRequests(
        request.authUser!.workspaceId,
        request.query.status,
        request.query.workflowId
      );
      return reply.send({ data: list });
    }
  );

  app.post(
    "/governance/approvals",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        body: CreateGovernanceApprovalRequestSchema,
      },
    },
    async (request, reply) => {
      const req = await governanceApprovalService.createApprovalRequest(
        request.authUser!.workspaceId,
        request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: req });
    }
  );

  app.post(
    "/governance/approvals/:requestId/decide",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ requestId: z.string().uuid() }),
        body: DecideGovernanceApprovalSchema,
      },
    },
    async (request, reply) => {
      const updated = await governanceApprovalService.decideApprovalRequest(
        request.authUser!.workspaceId,
        request.params.requestId,
        request.authUser!.id,
        request.authUser!.workspaceRole,
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  app.get(
    "/governance/exceptions",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({
          status: z.string().optional(),
          policyId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const list = await governanceExceptionService.listExceptions(
        request.authUser!.workspaceId,
        request.query.status,
        request.query.policyId
      );
      return reply.send({ data: list });
    }
  );

  app.post(
    "/governance/exceptions",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        body: CreatePolicyExceptionSchema,
      },
    },
    async (request, reply) => {
      const exc = await governanceExceptionService.requestException(
        request.authUser!.workspaceId,
        request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: exc });
    }
  );

  app.post(
    "/governance/exceptions/:exceptionId/decide",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ exceptionId: z.string().uuid() }),
        body: DecidePolicyExceptionSchema,
      },
    },
    async (request, reply) => {
      const updated = await governanceExceptionService.decideException(
        request.authUser!.workspaceId,
        request.params.exceptionId,
        request.authUser!.id,
        request.authUser!.workspaceRole,
        request.body
      );
      return reply.send({ data: updated });
    }
  );

  app.post(
    "/governance/exceptions/:exceptionId/revoke",
    {
      preHandler: [authenticateRequest, requireAdminRoles],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ exceptionId: z.string().uuid() }),
        body: z.object({ reason: z.string().max(1000).optional() }).optional(),
      },
    },
    async (request, reply) => {
      const updated = await governanceExceptionService.revokeException(
        request.authUser!.workspaceId,
        request.params.exceptionId,
        request.authUser!.id,
        request.body?.reason
      );
      return reply.send({ data: updated });
    }
  );

  app.get(
    "/governance/risks",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({ riskLevel: z.string().optional() }),
      },
    },
    async (request, reply) => {
      const risks = await workflowRiskService.listLatestRisks(
        request.authUser!.workspaceId,
        request.query.riskLevel
      );
      return reply.send({ data: risks });
    }
  );

  app.post(
    "/governance/risks/evaluate/:workflowId",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ workflowId: z.string().uuid() }),
        body: z.object({ environmentType: z.string().optional() }).optional(),
      },
    },
    async (request, reply) => {
      const risk = await workflowRiskService.evaluateAndPersistForWorkflow(
        request.authUser!.workspaceId,
        request.params.workflowId,
        request.body?.environmentType
      );
      return reply.send({ data: risk });
    }
  );

  app.get(
    "/governance/deployment-readiness",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        querystring: z.object({
          releaseArtifactId: z.string().uuid().optional(),
          environmentId: z.string().uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workspaceId } = request.authUser!;
      if (request.query.releaseArtifactId && request.query.environmentId) {
        const result = await deploymentService.validateReleaseForEnvironment(
          workspaceId,
          request.query.releaseArtifactId,
          request.query.environmentId
        );
        return reply.send({ data: { singleValidation: result, checks: [] } });
      }

      const [artifacts, environments] = await Promise.all([
        prisma.workflowReleaseArtifact.findMany({
          where: { workspaceId },
          include: { workflow: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
        prisma.workflowEnvironment.findMany({
          where: { workspaceId },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      const checks: any[] = [];
      for (const art of artifacts) {
        const prodEnv = environments.find((e) => e.type === "PRODUCTION") || environments[0];
        if (!prodEnv) continue;
        const val = await deploymentService
          .validateReleaseForEnvironment(workspaceId, art.id, prodEnv.id)
          .catch((e) => ({ valid: false, errors: [e.message], warnings: [] }));
        checks.push({
          releaseArtifactId: art.id,
          releaseNumber: art.releaseNumber,
          contentHash: art.contentHash,
          workflowId: art.workflowId,
          workflowName: art.workflow.name,
          environmentId: prodEnv.id,
          environmentName: prodEnv.name,
          environmentType: prodEnv.type,
          ...val,
        });
      }

      return reply.send({ data: { singleValidation: null, checks } });
    }
  );

  app.get(
    "/governance/reports",
    {
      preHandler: [authenticateRequest],
      schema: { tags: ["Workflow Governance (P30)"] },
    },
    async (request, reply) => {
      const list = await governanceReportService.listReports(request.authUser!.workspaceId);
      return reply.send({ data: list });
    }
  );

  app.post(
    "/governance/reports",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        body: GenerateGovernanceReportSchema,
      },
    },
    async (request, reply) => {
      const report = await governanceReportService.generateReport(
        request.authUser!.workspaceId,
        request.authUser!.id,
        request.body
      );
      return reply.status(201).send({ data: report });
    }
  );

  app.get(
    "/governance/reports/:reportId",
    {
      preHandler: [authenticateRequest],
      schema: {
        tags: ["Workflow Governance (P30)"],
        params: z.object({ reportId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const rep = await governanceReportService.getReport(
        request.authUser!.workspaceId,
        request.params.reportId
      );
      return reply.send({ data: rep });
    }
  );
}
