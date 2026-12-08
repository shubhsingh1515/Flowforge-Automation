import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { canonicalJson } from "@flowforge/shared";
import { redactSensitiveData } from "./tracing.js";
import { auditLogService } from "./auditLog.js";

function toCsv(rows: any[]): string {
  if (!rows || rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const row of rows) {
    const vals = headers.map((h) => {
      const raw = row[h];
      const str = raw === null || raw === undefined ? "" : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
      return `"${str.replace(/"/g, '""')}"`;
    });
    lines.push(vals.join(","));
  }
  return lines.join("\n");
}

export const governanceReportService = {
  async generateReport(
    workspaceId: string,
    actorUserId: string,
    input: { reportType: string; format?: "JSON" | "CSV"; filters?: Record<string, any> }
  ) {
    const [policies, evaluations, approvals, exceptions, risks, deployments, connectors, residency, violations] =
      await Promise.all([
        prisma.governancePolicy.findMany({
          where: { workspaceId },
          select: {
            id: true,
            slug: true,
            name: true,
            category: true,
            scopeType: true,
            enforcementMode: true,
            defaultDecision: true,
            status: true,
            currentVersionNumber: true,
            isWaivable: true,
            updatedAt: true,
          },
        }),
        prisma.governancePolicyEvaluation.findMany({
          where: { workspaceId },
          select: {
            id: true,
            correlationId: true,
            action: true,
            actorType: true,
            workflowId: true,
            decision: true,
            allowed: true,
            mandatoryBlocked: true,
            explanation: true,
            evaluatedAt: true,
          },
          orderBy: { evaluatedAt: "desc" },
          take: 250,
        }),
        prisma.governanceApprovalRequest.findMany({
          where: { workspaceId },
          include: { decisions: { select: { approverUserId: true, decision: true, decidedAt: true } } },
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
        prisma.governancePolicyException.findMany({
          where: { workspaceId },
          select: {
            id: true,
            policyId: true,
            workflowId: true,
            status: true,
            expiresAt: true,
            usageCount: true,
            compensatingControls: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
        prisma.workflowRiskEvaluation.findMany({
          where: { workspaceId, isLatest: true },
          include: { workflow: { select: { name: true, status: true, dataClassification: true } } },
        }),
        prisma.workflowDeployment.findMany({
          where: { workspaceId },
          select: {
            id: true,
            workflowId: true,
            releaseArtifactId: true,
            environmentId: true,
            status: true,
            deployedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
        prisma.connectorReleaseArtifact.findMany({
          where: { publisherWorkspaceId: workspaceId },
          select: { id: true, connectorKey: true, version: true, status: true, certificationStatus: true, createdAt: true },
        }),
        prisma.workspaceResidencyPolicy.findUnique({ where: { workspaceId } }),
        prisma.governancePolicyViolation.findMany({
          where: { workspaceId },
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
      ]);

    const datasetMap: Record<string, any> = {
      POLICY_INVENTORY: policies,
      POLICY_EVALUATIONS: evaluations,
      APPROVAL_HISTORY: approvals,
      EXCEPTION_HISTORY: exceptions,
      WORKFLOW_RISK_INVENTORY: risks,
      DEPLOYMENT_CHECKS: deployments,
      CONNECTOR_COMPLIANCE: connectors,
      DATA_GOVERNANCE: { residency, riskClassifications: risks.map((r) => ({ workflowId: r.workflowId, dataClassification: r.dataClassification })) },
      VIOLATIONS_SUMMARY: violations,
    };

    const rawRecords = datasetMap[input.reportType] ?? evaluations;
    const sanitizedRecords = redactSensitiveData(rawRecords);
    const policyVersionsSnapshot = policies.map((p) => ({
      policyId: p.id,
      slug: p.slug,
      versionNumber: p.currentVersionNumber,
      status: p.status,
    }));

    const payloadJson = {
      reportType: input.reportType,
      workspaceId,
      generatedAt: new Date().toISOString(),
      generatedByUserId: actorUserId,
      filters: input.filters || {},
      policyVersionsSnapshot,
      records: sanitizedRecords,
      ...(input.format === "CSV" && Array.isArray(sanitizedRecords)
        ? { csvContent: toCsv(sanitizedRecords) }
        : {}),
      disclaimer:
        "Point-in-time FlowForge governance evidence export; does not constitute formal third-party compliance certification.",
    };

    const integritySha256 = crypto
      .createHash("sha256")
      .update(canonicalJson(payloadJson))
      .digest("hex");

    const report = await prisma.governanceReport.create({
      data: {
        workspaceId,
        reportType: input.reportType,
        format: input.format || "JSON",
        filters: input.filters || {},
        policyVersionsSnapshot,
        sourceReferences: {
          evaluationsCount: evaluations.length,
          policiesCount: policies.length,
          violationsCount: violations.length,
        },
        payloadJson,
        integritySha256,
        generatedByUserId: actorUserId,
      },
    });

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "GOVERNANCE_REPORT_GENERATED",
      entityType: "GovernanceReport",
      entityId: report.id,
      metadata: { reportType: input.reportType, integritySha256 },
    });

    return report;
  },

  async listReports(workspaceId: string) {
    return prisma.governanceReport.findMany({
      where: { workspaceId },
      select: {
        id: true,
        reportType: true,
        format: true,
        integritySha256: true,
        generatedByUserId: true,
        generatedAt: true,
        disclaimer: true,
        sourceReferences: true,
      },
      orderBy: { generatedAt: "desc" },
      take: 50,
    });
  },

  async getReport(workspaceId: string, reportId: string) {
    const rep = await prisma.governanceReport.findFirst({
      where: { id: reportId, workspaceId },
    });
    if (!rep) {
      throw Object.assign(new Error("Governance report not found"), { statusCode: 404 });
    }
    return rep;
  },

  async getOverviewSummary(workspaceId: string) {
    const now = new Date();
    const soon = new Date(Date.now() + 7 * 86400000);

    const [
      activeMandatoryPolicies,
      activeAdvisoryPolicies,
      policyViolations,
      pendingApprovals,
      expiringExceptions,
      highRiskWorkflows,
      blockedDeployments,
      certifiedConnectors,
      totalConnectors,
      totalWorkflows,
    ] = await Promise.all([
      prisma.governancePolicy.count({ where: { workspaceId, status: "ACTIVE", enforcementMode: "MANDATORY" } }),
      prisma.governancePolicy.count({ where: { workspaceId, status: "ACTIVE", enforcementMode: "ADVISORY" } }),
      prisma.governancePolicyViolation.count({ where: { workspaceId, resolvedAt: null } }),
      prisma.governanceApprovalRequest.count({ where: { workspaceId, status: "PENDING", expiresAt: { gt: now } } }),
      prisma.governancePolicyException.count({
        where: { workspaceId, status: "APPROVED", expiresAt: { gt: now, lte: soon } },
      }),
      prisma.workflowRiskEvaluation.count({
        where: { workspaceId, isLatest: true, riskLevel: { in: ["HIGH", "CRITICAL"] } },
      }),
      prisma.governancePolicyEvaluation.count({
        where: { workspaceId, action: { in: ["DEPLOYMENT_REQUEST", "PRODUCTION_PROMOTE"] }, mandatoryBlocked: true },
      }),
      prisma.connectorReleaseArtifact.count({ where: { publisherWorkspaceId: workspaceId, certificationStatus: "PASSED" } }),
      prisma.connectorReleaseArtifact.count({ where: { publisherWorkspaceId: workspaceId } }),
      prisma.workflow.count({ where: { workspaceId, archivedAt: null } }),
    ]);

    return {
      activeMandatoryPolicies,
      activeAdvisoryPolicies,
      policyViolations,
      pendingApprovals,
      expiringExceptions,
      highRiskWorkflows,
      blockedDeployments,
      connectorGovernance: {
        certifiedArtifacts: certifiedConnectors,
        totalArtifacts: totalConnectors,
      },
      complianceCoverage: {
        workflowsEvaluated: await prisma.workflowRiskEvaluation.count({ where: { workspaceId, isLatest: true } }),
        totalActiveWorkflows: totalWorkflows,
      },
    };
  },
};
