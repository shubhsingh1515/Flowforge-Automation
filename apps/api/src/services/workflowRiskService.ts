import { prisma } from "@flowforge/database";
import { WORKFLOW_RISK_MODEL_V1 } from "@flowforge/shared";

export interface RiskFactorItem {
  factor: string;
  points: number;
  description: string;
  evidence: string;
}

export interface RiskEvaluationSummary {
  workflowId?: string;
  workflowVersionId?: string | null;
  riskScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  classificationVersion: string;
  riskFactors: RiskFactorItem[];
  evidenceReferences: string[];
  connectorExposure: string[];
  dataClassification: string;
  requiredActions: string[];
}

const PRIVILEGED_SCOPE_PATTERNS = ["admin", "write_all", "billing", "delete", "root", "*"];
const DESTRUCTIVE_KEYWORDS = ["delete", "drop", "truncate", "destroy", "purge", "terminate"];
const FINANCIAL_KEYWORDS = ["stripe", "billing", "invoice", "payment", "refund", "payout"];

export const workflowRiskService = {
  async computeDeterministicRisk(params: {
    workspaceId: string;
    workflowId?: string;
    workflowVersionId?: string | null;
    nodes: any[];
    dataClassification?: string;
    environmentType?: string;
    aiGenerated?: boolean;
    executionFrequencyPerDay?: number;
  }): Promise<RiskEvaluationSummary> {
    const factors: RiskFactorItem[] = [];
    const evidenceRefs: string[] = [];
    const connectorKeys = new Set<string>();

    for (const node of params.nodes || []) {
      const intKey = node?.data?.integrationKey || node?.integrationKey || node?.type;
      if (intKey && typeof intKey === "string") {
        connectorKeys.add(intKey.toLowerCase());
      }
    }

    // Look up certified connector statuses, connected account scopes, and residency policy safely (no secrets!)
    const keysList = Array.from(connectorKeys);
    const [builtinDefs, certifiedArtifacts, connectedAccounts, residencyPolicy] = await Promise.all([
      keysList.length > 0
        ? prisma.integrationDefinition.findMany({
            where: { key: { in: keysList } },
            select: { key: true, isBuiltin: true, authType: true },
          })
        : [],
      keysList.length > 0
        ? prisma.connectorReleaseArtifact.findMany({
            where: {
              publisherWorkspaceId: params.workspaceId,
              connectorKey: { in: keysList },
              certificationStatus: "PASSED",
            },
            select: { id: true, connectorKey: true },
          })
        : [],
      keysList.length > 0
        ? prisma.connectedAccount.findMany({
            where: { workspaceId: params.workspaceId, integrationKey: { in: keysList } },
            select: { id: true, integrationKey: true, scopes: true, status: true },
          })
        : [],
      prisma.workspaceResidencyPolicy.findUnique({
        where: { workspaceId: params.workspaceId },
        select: { crossRegionReplicationAllowed: true, homeRegion: true, permittedProcessingRegions: true },
      }),
    ]);

    const builtinSet = new Set(builtinDefs.filter((d) => d.isBuiltin).map((d) => d.key.toLowerCase()));
    const certifiedSet = new Set<string>();
    for (const art of certifiedArtifacts) {
      if (art.connectorKey) certifiedSet.add(String(art.connectorKey).toLowerCase());
    }

    const coreStructuralNodes = new Set(["trigger", "manual", "webhook", "schedule", "condition", "transform", "loop", "delay", "approval", "action"]);
    let hasUncertifiedConnector = false;
    let hasExternalHttp = false;
    let hasDestructiveNode = false;
    let hasFinancialNode = false;

    for (const node of params.nodes || []) {
      const intKey = String(node?.data?.integrationKey || node?.type || "").toLowerCase();
      const label = String(node?.data?.label || node?.data?.actionKey || "").toLowerCase();

      if (intKey === "http" || intKey === "webhook_out" || intKey === "rest") {
        hasExternalHttp = true;
      } else if (intKey && !coreStructuralNodes.has(intKey) && !builtinSet.has(intKey) && !certifiedSet.has(intKey)) {
        hasUncertifiedConnector = true;
        evidenceRefs.push(`connector:${intKey}:uncertified`);
      }

      if (DESTRUCTIVE_KEYWORDS.some((kw) => label.includes(kw) || intKey.includes(kw))) {
        hasDestructiveNode = true;
      }
      if (FINANCIAL_KEYWORDS.some((kw) => label.includes(kw) || intKey.includes(kw))) {
        hasFinancialNode = true;
      }
    }

    if (hasUncertifiedConnector) {
      factors.push({
        factor: "UNCERTIFIED_CONNECTOR",
        points: WORKFLOW_RISK_MODEL_V1.weights.UNCERTIFIED_CONNECTOR,
        description: "Workflow references custom or uncertified third-party connectors.",
        evidence: evidenceRefs.join(", "),
      });
    }

    if (hasExternalHttp) {
      factors.push({
        factor: "EXTERNAL_HTTP_CONNECTOR",
        points: WORKFLOW_RISK_MODEL_V1.weights.EXTERNAL_HTTP_CONNECTOR,
        description: "Workflow performs outbound HTTP requests.",
        evidence: "node:http",
      });
    }

    const privilegedScopes: string[] = [];
    for (const acc of connectedAccounts) {
      for (const s of acc.scopes || []) {
        if (PRIVILEGED_SCOPE_PATTERNS.some((pat) => s.toLowerCase().includes(pat))) {
          privilegedScopes.push(`${acc.integrationKey}:${s}`);
        }
      }
    }
    if (privilegedScopes.length > 0) {
      factors.push({
        factor: "PRIVILEGED_CREDENTIAL_SCOPE",
        points: WORKFLOW_RISK_MODEL_V1.weights.PRIVILEGED_CREDENTIAL_SCOPE,
        description: "Bound credentials hold elevated write/admin scopes.",
        evidence: privilegedScopes.slice(0, 5).join(", "),
      });
      evidenceRefs.push(...privilegedScopes.slice(0, 5));
    }

    if (hasDestructiveNode) {
      factors.push({
        factor: "DESTRUCTIVE_OR_DELETE_OPERATION",
        points: WORKFLOW_RISK_MODEL_V1.weights.DESTRUCTIVE_OR_DELETE_OPERATION,
        description: "Workflow contains destructive or delete operations.",
        evidence: "node_operation:destructive",
      });
    }

    if (hasFinancialNode) {
      factors.push({
        factor: "FINANCIAL_OR_BILLING_ACTION",
        points: WORKFLOW_RISK_MODEL_V1.weights.FINANCIAL_OR_BILLING_ACTION,
        description: "Workflow touches billing or financial transaction APIs.",
        evidence: "connector:financial",
      });
    }

    const classification = (params.dataClassification || "INTERNAL").toUpperCase();
    if (classification === "RESTRICTED") {
      factors.push({
        factor: "RESTRICTED_DATA_CLASSIFICATION",
        points: WORKFLOW_RISK_MODEL_V1.weights.RESTRICTED_DATA_CLASSIFICATION,
        description: "Workflow processes RESTRICTED data classification.",
        evidence: `classification:${classification}`,
      });
    } else if (classification === "CONFIDENTIAL") {
      factors.push({
        factor: "CONFIDENTIAL_DATA_CLASSIFICATION",
        points: WORKFLOW_RISK_MODEL_V1.weights.CONFIDENTIAL_DATA_CLASSIFICATION,
        description: "Workflow processes CONFIDENTIAL data classification.",
        evidence: `classification:${classification}`,
      });
    }

    if ((params.environmentType || "").toUpperCase() === "PRODUCTION") {
      factors.push({
        factor: "PRODUCTION_ENVIRONMENT",
        points: WORKFLOW_RISK_MODEL_V1.weights.PRODUCTION_ENVIRONMENT,
        description: "Target deployment or execution scope is PRODUCTION.",
        evidence: "environment:PRODUCTION",
      });
    }

    if (residencyPolicy && !residencyPolicy.crossRegionReplicationAllowed && (params.nodes || []).some((n) => n?.data?.config?.region && n.data.config.region !== residencyPolicy.homeRegion)) {
      factors.push({
        factor: "CROSS_REGION_TRANSFER",
        points: WORKFLOW_RISK_MODEL_V1.weights.CROSS_REGION_TRANSFER,
        description: "Node region configuration differs from workspace home residency region.",
        evidence: `homeRegion:${residencyPolicy.homeRegion}`,
      });
    }

    if (params.aiGenerated) {
      factors.push({
        factor: "AI_GENERATED_UNREVIEWED",
        points: WORKFLOW_RISK_MODEL_V1.weights.AI_GENERATED_UNREVIEWED,
        description: "Workflow graph includes AI-generated or AI-assisted modifications.",
        evidence: "provenance:aiGenerated",
      });
    }

    if ((params.executionFrequencyPerDay || 0) >= 500) {
      factors.push({
        factor: "HIGH_FREQUENCY_EXECUTION",
        points: WORKFLOW_RISK_MODEL_V1.weights.HIGH_FREQUENCY_EXECUTION,
        description: "High execution volume detected (>= 500 runs/day).",
        evidence: `freq:${params.executionFrequencyPerDay}`,
      });
    }

    const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
    const riskScore = Math.min(100, rawScore);

    let riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" = "LOW";
    if (riskScore >= WORKFLOW_RISK_MODEL_V1.thresholds.CRITICAL_MIN) riskLevel = "CRITICAL";
    else if (riskScore >= WORKFLOW_RISK_MODEL_V1.thresholds.HIGH_MIN) riskLevel = "HIGH";
    else if (riskScore >= WORKFLOW_RISK_MODEL_V1.thresholds.MEDIUM_MIN) riskLevel = "MEDIUM";

    const requiredActions: string[] = [];
    if (riskLevel === "CRITICAL" || riskLevel === "HIGH") {
      requiredActions.push("SECURITY_REVIEW", "APPROVAL_REQUIRED");
      if (hasUncertifiedConnector) requiredActions.push("CONNECTOR_CERTIFICATION");
      if (classification === "RESTRICTED") requiredActions.push("DATA_PROTECTION_REVIEW");
    }

    return {
      workflowId: params.workflowId,
      workflowVersionId: params.workflowVersionId,
      riskScore,
      riskLevel,
      classificationVersion: WORKFLOW_RISK_MODEL_V1.version,
      riskFactors: factors,
      evidenceReferences: evidenceRefs,
      connectorExposure: keysList,
      dataClassification: classification,
      requiredActions,
    };
  },

  async evaluateAndPersistForWorkflow(
    workspaceId: string,
    workflowId: string,
    environmentType?: string
  ) {
    const workflow = await prisma.workflow.findFirst({
      where: { id: workflowId, workspaceId },
      include: {
        versions: { orderBy: { version: "desc" }, take: 1 },
      },
    });
    if (!workflow) {
      throw Object.assign(new Error("Workflow not found in workspace"), { statusCode: 404 });
    }

    const latestVersion = workflow.versions[0];
    const nodes = Array.isArray(latestVersion?.nodes) ? (latestVersion.nodes as any[]) : [];

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentRuns = await prisma.workflowExecution.count({
      where: { workflowId, startedAt: { gte: since24h } },
    });

    const summary = await this.computeDeterministicRisk({
      workspaceId,
      workflowId,
      workflowVersionId: latestVersion?.id || null,
      nodes,
      dataClassification: workflow.dataClassification,
      environmentType,
      aiGenerated: workflow.aiGenerated,
      executionFrequencyPerDay: recentRuns,
    });

    const record = await prisma.$transaction(async (tx) => {
      await tx.workflowRiskEvaluation.updateMany({
        where: { workspaceId, workflowId, isLatest: true },
        data: { isLatest: false },
      });
      return tx.workflowRiskEvaluation.create({
        data: {
          workspaceId,
          workflowId,
          workflowVersionId: latestVersion?.id || null,
          riskScore: summary.riskScore,
          riskLevel: summary.riskLevel,
          classificationVersion: summary.classificationVersion,
          riskFactors: summary.riskFactors as any,
          evidenceReferences: summary.evidenceReferences as any,
          connectorExposure: summary.connectorExposure as any,
          dataClassification: summary.dataClassification,
          requiredActions: summary.requiredActions,
          isLatest: true,
        },
      });
    });

    return record;
  },

  async listLatestRisks(workspaceId: string, riskLevel?: string) {
    return prisma.workflowRiskEvaluation.findMany({
      where: {
        workspaceId,
        isLatest: true,
        ...(riskLevel && riskLevel !== "ALL" ? { riskLevel } : {}),
      },
      include: {
        workflow: {
          select: {
            id: true,
            name: true,
            status: true,
            ownerUserId: true,
            owningTeamId: true,
            criticality: true,
            dataClassification: true,
          },
        },
      },
      orderBy: [{ riskScore: "desc" }, { evaluatedAt: "desc" }],
    });
  },
};
