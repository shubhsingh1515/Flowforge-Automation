import crypto from "crypto";
import { prisma } from "@flowforge/database";
import {
  PolicyAction,
  PolicyDecision,
  PolicyRuleNode,
  canonicalJson,
  validatePolicyRuleAst,
} from "@flowforge/shared";
import { evaluatePolicyRuleAst } from "./policyRuleEvaluator.js";
import { policyCacheService } from "./policyCacheService.js";
import { workflowRiskService } from "./workflowRiskService.js";
import { redactSensitiveData } from "./tracing.js";
import { auditLogService } from "./auditLog.js";
import { outboxService } from "./outboxService.js";

export interface EvaluateGovernancePolicyParams {
  workspaceId: string;
  actorUserId?: string;
  actorRole?: string;
  actorType?: "USER" | "API_KEY" | "WORKER" | "SCHEDULER" | "WEBHOOK" | "AI";
  action: PolicyAction;
  workflowId?: string;
  workflowVersionId?: string;
  environmentId?: string;
  releaseArtifactId?: string;
  candidateNodes?: any[];
  candidateDataClassification?: string;
  candidateTags?: string[];
  candidateAiGenerated?: boolean;
  contextOverrides?: Record<string, any>;
  persistEvaluation?: boolean;
  correlationId?: string;
}

export interface PolicyEvaluationOutcome {
  allowed: boolean;
  decision: PolicyDecision;
  mandatoryBlocked: boolean;
  applicablePolicyIds: string[];
  policyVersions: Array<{
    policyId: string;
    slug: string;
    name: string;
    versionNumber: number;
    enforcementMode: string;
    decision: PolicyDecision;
    matched: boolean;
    waivedByExceptionId?: string;
    satisfiedByApprovalId?: string;
  }>;
  violations: Array<{
    policyId: string;
    policyName: string;
    enforcementMode: string;
    decision: PolicyDecision;
    message: string;
    remediationHint?: string;
  }>;
  warnings: string[];
  explanation: string;
  requiredNextAction?: string;
  evidenceReferences: string[];
  contextSnapshot: Record<string, any>;
  correlationId: string;
  evaluationId?: string;
  evaluatedAt: string;
  evaluationDurationMs: number;
}

const DECISION_SEVERITY: Record<PolicyDecision, number> = {
  ALLOW: 0,
  WARN: 1,
  REQUIRE_REVIEW: 2,
  REQUIRE_APPROVAL: 3,
  RESTRICTED: 4,
  DENY: 5,
};

export const policyEngineService = {
  async listPolicies(workspaceId: string, filters?: { category?: string; status?: string; search?: string }) {
    return prisma.governancePolicy.findMany({
      where: {
        workspaceId,
        ...(filters?.category && filters.category !== "ALL" ? { category: filters.category } : {}),
        ...(filters?.status && filters.status !== "ALL" ? { status: filters.status } : {}),
        ...(filters?.search
          ? {
              OR: [
                { name: { contains: filters.search, mode: "insensitive" } },
                { slug: { contains: filters.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        versions: { orderBy: { versionNumber: "desc" }, take: 3 },
        assignments: { where: { isActive: true } },
        _count: { select: { violations: true, exceptions: true, versions: true } },
      },
      orderBy: [{ priority: "asc" }, { updatedAt: "desc" }],
    });
  },

  async getPolicy(workspaceId: string, policyId: string) {
    const policy = await prisma.governancePolicy.findFirst({
      where: { id: policyId, workspaceId },
      include: {
        versions: { orderBy: { versionNumber: "desc" } },
        assignments: true,
        testCases: { orderBy: { createdAt: "desc" } },
        exceptions: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });
    if (!policy) {
      throw Object.assign(new Error("Governance policy not found"), { statusCode: 404 });
    }
    return policy;
  },

  async createPolicy(workspaceId: string, actorUserId: string, input: any) {
    const astCheck = validatePolicyRuleAst(input.ruleAst);
    if (!astCheck.valid) {
      throw Object.assign(new Error(`Invalid rule AST: ${astCheck.errors.join("; ")}`), { statusCode: 400 });
    }

    const dup = await prisma.governancePolicy.findUnique({
      where: { workspaceId_slug: { workspaceId, slug: input.slug } },
    });
    if (dup) {
      throw Object.assign(new Error(`Policy slug '${input.slug}' already exists in workspace`), { statusCode: 409 });
    }

    const contentHash = crypto
      .createHash("sha256")
      .update(canonicalJson({ ruleAst: input.ruleAst, targetActions: input.targetActions, defaultDecision: input.defaultDecision }))
      .digest("hex");

    const publishNow = Boolean(input.publishImmediately);

    const policy = await prisma.$transaction(async (tx) => {
      const created = await tx.governancePolicy.create({
        data: {
          workspaceId,
          organizationId: input.organizationId || null,
          slug: input.slug,
          name: input.name,
          description: input.description,
          category: input.category,
          scopeType: input.scopeType || "WORKSPACE",
          enforcementMode: input.enforcementMode || "MANDATORY",
          defaultDecision: input.defaultDecision || "DENY",
          status: publishNow ? "ACTIVE" : "DRAFT",
          isWaivable: input.isWaivable ?? true,
          priority: input.priority ?? 100,
          currentVersionNumber: 1,
          draftRuleAst: input.ruleAst,
          draftTargetActions: input.targetActions,
          draftExplanation: input.explanation || input.description || null,
          ownerUserId: actorUserId,
          createdByUserId: actorUserId,
        },
      });

      const v1 = await tx.governancePolicyVersion.create({
        data: {
          workspaceId,
          policyId: created.id,
          versionNumber: 1,
          isPublished: publishNow,
          ruleAst: input.ruleAst,
          targetActions: input.targetActions,
          enforcementMode: created.enforcementMode,
          decisionOnMatch: created.defaultDecision,
          explanation: input.explanation || input.description,
          requiredNextAction: input.requiredNextAction,
          contentHash,
          publishedAt: publishNow ? new Date() : null,
          publishedByUserId: publishNow ? actorUserId : null,
        },
      });

      await tx.governancePolicyAssignment.create({
        data: {
          workspaceId,
          organizationId: input.organizationId || null,
          policyId: created.id,
          scopeType: created.scopeType,
          scopeTargetId: input.scopeTargetId || null,
          assignedById: actorUserId,
        },
      });

      if (publishNow) {
        return tx.governancePolicy.update({
          where: { id: created.id },
          data: { publishedVersionId: v1.id },
          include: { versions: true, assignments: true },
        });
      }

      return tx.governancePolicy.findUniqueOrThrow({
        where: { id: created.id },
        include: { versions: true, assignments: true },
      });
    });

    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: publishNow ? "GOVERNANCE_POLICY_PUBLISHED" : "GOVERNANCE_POLICY_CREATED",
      entityType: "GovernancePolicy",
      entityId: policy.id,
      metadata: { slug: policy.slug, enforcementMode: policy.enforcementMode, publishNow },
    });

    return policy;
  },

  async updateDraft(workspaceId: string, policyId: string, actorUserId: string, input: any) {
    const policy = await this.getPolicy(workspaceId, policyId);
    if (policy.status === "RETIRED") {
      throw Object.assign(new Error("Retired policies cannot be modified"), { statusCode: 400 });
    }
    if (input.ruleAst) {
      const check = validatePolicyRuleAst(input.ruleAst);
      if (!check.valid) {
        throw Object.assign(new Error(`Invalid rule AST: ${check.errors.join("; ")}`), { statusCode: 400 });
      }
    }

    const updated = await prisma.governancePolicy.update({
      where: { id: policy.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.enforcementMode !== undefined ? { enforcementMode: input.enforcementMode } : {}),
        ...(input.defaultDecision !== undefined ? { defaultDecision: input.defaultDecision } : {}),
        ...(input.isWaivable !== undefined ? { isWaivable: input.isWaivable } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.ruleAst !== undefined ? { draftRuleAst: input.ruleAst } : {}),
        ...(input.targetActions !== undefined ? { draftTargetActions: input.targetActions } : {}),
        ...(input.explanation !== undefined ? { draftExplanation: input.explanation } : {}),
      },
      include: { versions: { orderBy: { versionNumber: "desc" } }, assignments: true },
    });

    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "GOVERNANCE_POLICY_DRAFT_UPDATED",
      entityType: "GovernancePolicy",
      entityId: policy.id,
    });

    return updated;
  },

  async publishPolicyVersion(workspaceId: string, policyId: string, actorUserId: string) {
    const policy = await this.getPolicy(workspaceId, policyId);
    if (policy.status === "RETIRED") {
      throw Object.assign(new Error("Cannot publish a retired policy"), { statusCode: 400 });
    }
    const ruleAst = policy.draftRuleAst as unknown as PolicyRuleNode;
    const astCheck = validatePolicyRuleAst(ruleAst);
    if (!astCheck.valid) {
      throw Object.assign(new Error(`Cannot publish invalid AST: ${astCheck.errors.join("; ")}`), { statusCode: 400 });
    }

    const latestVersion = policy.versions[0];
    const nextVerNum = latestVersion && !latestVersion.isPublished && policy.publishedVersionId === null
      ? latestVersion.versionNumber
      : (policy.currentVersionNumber || 1) + (policy.publishedVersionId ? 1 : 0);

    const contentHash = crypto
      .createHash("sha256")
      .update(canonicalJson({ ruleAst, targetActions: policy.draftTargetActions, defaultDecision: policy.defaultDecision }))
      .digest("hex");

    const updated = await prisma.$transaction(async (tx) => {
      let versionRecord: any;
      if (latestVersion && !latestVersion.isPublished && latestVersion.versionNumber === nextVerNum) {
        versionRecord = await tx.governancePolicyVersion.update({
          where: { id: latestVersion.id },
          data: {
            isPublished: true,
            ruleAst: ruleAst as any,
            targetActions: policy.draftTargetActions,
            enforcementMode: policy.enforcementMode,
            decisionOnMatch: policy.defaultDecision,
            explanation: policy.draftExplanation || policy.description,
            contentHash,
            publishedAt: new Date(),
            publishedByUserId: actorUserId,
          },
        });
      } else {
        versionRecord = await tx.governancePolicyVersion.create({
          data: {
            workspaceId,
            policyId: policy.id,
            versionNumber: nextVerNum,
            isPublished: true,
            ruleAst: ruleAst as any,
            targetActions: policy.draftTargetActions,
            enforcementMode: policy.enforcementMode,
            decisionOnMatch: policy.defaultDecision,
            explanation: policy.draftExplanation || policy.description,
            contentHash,
            publishedAt: new Date(),
            publishedByUserId: actorUserId,
          },
        });
      }

      return tx.governancePolicy.update({
        where: { id: policy.id },
        data: {
          status: "ACTIVE",
          currentVersionNumber: versionRecord.versionNumber,
          publishedVersionId: versionRecord.id,
        },
        include: { versions: { orderBy: { versionNumber: "desc" } }, assignments: true },
      });
    });

    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "GOVERNANCE_POLICY_VERSION_PUBLISHED",
      entityType: "GovernancePolicy",
      entityId: policy.id,
      metadata: { versionNumber: updated.currentVersionNumber, contentHash },
    });

    return updated;
  },

  async clonePolicy(workspaceId: string, policyId: string, actorUserId: string, newSlug: string, newName: string) {
    const src = await this.getPolicy(workspaceId, policyId);
    return this.createPolicy(workspaceId, actorUserId, {
      name: newName,
      slug: newSlug,
      description: src.description,
      category: src.category,
      scopeType: src.scopeType,
      organizationId: src.organizationId,
      enforcementMode: src.enforcementMode,
      defaultDecision: src.defaultDecision,
      isWaivable: src.isWaivable,
      priority: src.priority,
      ruleAst: src.draftRuleAst,
      targetActions: src.draftTargetActions,
      explanation: src.draftExplanation,
      publishImmediately: false,
    });
  },

  async setPolicyStatus(workspaceId: string, policyId: string, actorUserId: string, status: "DISABLED" | "RETIRED" | "ACTIVE") {
    const policy = await this.getPolicy(workspaceId, policyId);
    if (policy.status === "RETIRED" && status !== "RETIRED") {
      throw Object.assign(new Error("Retired policies are permanently retained for auditability and cannot be reactivated"), {
        statusCode: 400,
      });
    }
    const updated = await prisma.governancePolicy.update({
      where: { id: policy.id },
      data: {
        status,
        ...(status === "RETIRED" ? { retiredAt: new Date() } : {}),
      },
    });
    policyCacheService.invalidateWorkspace(workspaceId);
    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: `GOVERNANCE_POLICY_${status}`,
      entityType: "GovernancePolicy",
      entityId: policy.id,
    });
    return updated;
  },

  async assignScope(workspaceId: string, policyId: string, actorUserId: string, input: any) {
    const policy = await this.getPolicy(workspaceId, policyId);
    const scopeTarget = input.scopeTargetId || null;
    const existing = await prisma.governancePolicyAssignment.findFirst({
      where: {
        policyId: policy.id,
        scopeType: input.scopeType,
        scopeTargetId: scopeTarget,
      },
    });

    const assignment = existing
      ? await prisma.governancePolicyAssignment.update({
          where: { id: existing.id },
          data: { isActive: true, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null },
        })
      : await prisma.governancePolicyAssignment.create({
          data: {
            workspaceId,
            policyId: policy.id,
            organizationId: input.organizationId || policy.organizationId || null,
            scopeType: input.scopeType,
            scopeTargetId: scopeTarget,
            assignedById: actorUserId,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          },
        });

    policyCacheService.invalidateWorkspace(workspaceId);
    return assignment;
  },

  async compareVersions(workspaceId: string, policyId: string, fromVersion: number, toVersion: number) {
    const policy = await this.getPolicy(workspaceId, policyId);
    const vA = policy.versions.find((v) => v.versionNumber === fromVersion);
    const vB = policy.versions.find((v) => v.versionNumber === toVersion);
    if (!vA || !vB) {
      throw Object.assign(new Error("Requested policy versions not found"), { statusCode: 404 });
    }
    return {
      policyId: policy.id,
      fromVersion: vA,
      toVersion: vB,
      changedFields: {
        ruleChanged: canonicalJson(vA.ruleAst) !== canonicalJson(vB.ruleAst),
        decisionChanged: vA.decisionOnMatch !== vB.decisionOnMatch,
        enforcementModeChanged: vA.enforcementMode !== vB.enforcementMode,
        actionsChanged: JSON.stringify(vA.targetActions) !== JSON.stringify(vB.targetActions),
      },
    };
  },

  async testPolicy(workspaceId: string, policyId: string, input: any) {
    const policy = await this.getPolicy(workspaceId, policyId);
    const ruleAst = (input.ruleAst || policy.draftRuleAst) as PolicyRuleNode;
    const decisionOnMatch: PolicyDecision = input.decisionOnMatch || (policy.defaultDecision as PolicyDecision);
    const sanitizedContext = redactSensitiveData(input.sampleContext || {}) as Record<string, any>;

    const astRes = evaluatePolicyRuleAst(ruleAst, sanitizedContext);
    const resultingDecision: PolicyDecision = astRes.matched ? decisionOnMatch : "ALLOW";

    if (input.saveAsTestCaseName) {
      await prisma.governancePolicyTestCase.create({
        data: {
          workspaceId,
          policyId: policy.id,
          name: input.saveAsTestCaseName,
          sampleContext: sanitizedContext,
          expectedDecision: input.expectedDecision || resultingDecision,
          lastRunResult: resultingDecision,
          lastRunPassed: input.expectedDecision ? resultingDecision === input.expectedDecision : true,
          lastRunAt: new Date(),
        },
      });
    }

    return {
      policyId: policy.id,
      matched: astRes.matched,
      matchedClauses: astRes.matchedClauses,
      decision: resultingDecision,
      enforcementMode: input.enforcementMode || policy.enforcementMode,
      passedExpected: input.expectedDecision ? resultingDecision === input.expectedDecision : true,
      dryRunOnly: true,
    };
  },

  /**
   * Builds sanitized context snapshot from workflow, connectors, credentials metadata, residency, legal hold & teams.
   * NEVER places secrets, tokens, or API key plaintext into evaluation context!
   */
  async buildSafeEvaluationContext(params: EvaluateGovernancePolicyParams) {
    let workflow: any = null;
    if (params.workflowId) {
      workflow = await prisma.workflow.findFirst({
        where: { id: params.workflowId, workspaceId: params.workspaceId },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
      });
    }

    const targetVersion =
      workflow?.versions?.find((v: any) => !params.workflowVersionId || v.id === params.workflowVersionId) ||
      workflow?.versions?.[0];

    let artifact: any = null;
    if (params.releaseArtifactId) {
      artifact = await prisma.workflowReleaseArtifact.findFirst({
        where: { id: params.releaseArtifactId, workspaceId: params.workspaceId },
      });
    }

    let environment: any = null;
    if (params.environmentId) {
      environment = await prisma.workflowEnvironment.findFirst({
        where: { id: params.environmentId, workspaceId: params.workspaceId },
      });
    }

    const nodes =
      params.candidateNodes ||
      (artifact?.canonicalDefinition as any)?.nodes ||
      (Array.isArray(targetVersion?.nodes) ? targetVersion.nodes : []);

    const dataClassification =
      params.candidateDataClassification || workflow?.dataClassification || "INTERNAL";
    const aiGenerated = Boolean(params.candidateAiGenerated ?? workflow?.aiGenerated);

    const riskSummary = await workflowRiskService.computeDeterministicRisk({
      workspaceId: params.workspaceId,
      workflowId: params.workflowId,
      workflowVersionId: targetVersion?.id || null,
      nodes,
      dataClassification,
      environmentType: environment?.type,
      aiGenerated,
    });

    const connectorTypes = riskSummary.connectorExposure;
    const [residency, retention, teamMemberships, connectedMeta] = await Promise.all([
      prisma.workspaceResidencyPolicy.findUnique({ where: { workspaceId: params.workspaceId } }),
      prisma.workspaceRetentionPolicy.findUnique({ where: { workspaceId: params.workspaceId } }),
      params.actorUserId
        ? prisma.teamMember.findMany({
            where: { userId: params.actorUserId, team: { workspaceId: params.workspaceId } },
            select: { teamId: true },
          })
        : [],
      connectorTypes.length > 0
        ? prisma.connectedAccount.findMany({
            where: { workspaceId: params.workspaceId, integrationKey: { in: connectorTypes } },
            select: { integrationKey: true, scopes: true, status: true },
          })
        : [],
    ]);

    const credentialScopes = connectedMeta.flatMap((c) => c.scopes || []);
    const hasUncertifiedConnector = riskSummary.riskFactors.some((f) => f.factor === "UNCERTIFIED_CONNECTOR");
    const hasDeprecatedConnector =
      (connectorTypes.length > 0 &&
        (await prisma.connectorReleaseArtifact.count({
          where: {
            publisherWorkspaceId: params.workspaceId,
            connectorKey: { in: connectorTypes },
            status: { in: ["SUSPENDED", "REVOKED"] },
          },
        })) > 0);

    const context: Record<string, any> = {
      action: params.action,
      workflowId: params.workflowId || null,
      workflowOwner: workflow?.ownerUserId || null,
      workflowTags: params.candidateTags || workflow?.tags || [],
      workflowCriticality: workflow?.criticality || "TIER_3_STANDARD",
      workflowVersion: targetVersion?.version || 1,
      owningTeamId: workflow?.owningTeamId || null,
      status: workflow?.status || "DRAFT",
      riskLevel: riskSummary.riskLevel,
      riskScore: riskSummary.riskScore,
      environmentId: environment?.id || null,
      environmentType: environment?.type || (params.action === "PRODUCTION_PROMOTE" ? "PRODUCTION" : "DEVELOPMENT"),
      environmentName: environment?.name || "DEFAULT",
      deploymentTarget: environment?.type || "NONE",
      connectorTypes,
      hasUncertifiedConnector,
      hasDeprecatedConnector,
      credentialScopes,
      dataClassification,
      executionFrequencyPerDay: 0,
      estimatedCostUsd: 0,
      actorRole: params.actorRole || "SYSTEM",
      actorType: params.actorType || "USER",
      teamIds: teamMemberships.map((m) => m.teamId),
      region: residency?.homeRegion || "us-east-1",
      crossRegionTransfer: riskSummary.riskFactors.some((f) => f.factor === "CROSS_REGION_TRANSFER"),
      aiGenerated,
      legalHold: Boolean(retention?.legalHold),
      ...(params.contextOverrides ? redactSensitiveData(params.contextOverrides) : {}),
    };

    return { context, riskSummary, workflow, targetVersion };
  },

  /**
   * Centralized Policy Engine Evaluation with Fail-Closed Mandatory Enforcement.
   */
  async evaluatePolicy(params: EvaluateGovernancePolicyParams): Promise<PolicyEvaluationOutcome> {
    const startMs = Date.now();
    const correlationId = params.correlationId || `gov_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    try {
      const [{ context, riskSummary, targetVersion }, policies] = await Promise.all([
        this.buildSafeEvaluationContext(params),
        policyCacheService.getActivePoliciesForWorkspace(params.workspaceId),
      ]);

      const now = new Date();
      let highestDecision: PolicyDecision = "ALLOW";
      let mandatoryBlocked = false;
      const applicablePolicyIds: string[] = [];
      const policyVersions: PolicyEvaluationOutcome["policyVersions"] = [];
      const violations: PolicyEvaluationOutcome["violations"] = [];
      const warnings: string[] = [];
      const evidenceRefs: string[] = [...riskSummary.evidenceReferences];
      let matchedExceptionId: string | undefined;
      let satisfiedApprovalId: string | undefined;

      for (const policy of policies) {
        const activeVer = policy.versions?.[0];
        if (!activeVer) continue;

        // Action filter
        const actions: string[] = activeVer.targetActions || [];
        if (actions.length > 0 && !actions.includes(params.action)) {
          continue;
        }

        // Scope matching across Workspace / Organization / Environment / Team / Workflow / Connector
        const assignments: any[] = policy.assignments || [];
        let scopeMatches = assignments.length === 0 && policy.scopeType === "WORKSPACE";
        for (const a of assignments) {
          if (a.scopeType === "WORKSPACE" || a.scopeType === "ORGANIZATION") scopeMatches = true;
          if (a.scopeType === "WORKFLOW" && a.scopeTargetId === params.workflowId) scopeMatches = true;
          if (a.scopeType === "ENVIRONMENT" && a.scopeTargetId === params.environmentId) scopeMatches = true;
          if (a.scopeType === "TEAM" && (context.owningTeamId === a.scopeTargetId || (context.teamIds || []).includes(a.scopeTargetId))) {
            scopeMatches = true;
          }
          if (a.scopeType === "CONNECTOR" && (context.connectorTypes || []).includes(a.scopeTargetId)) {
            scopeMatches = true;
          }
        }
        if (!scopeMatches) continue;

        applicablePolicyIds.push(policy.id);

        // Evaluate rule AST cleanly; mandatory policies fail closed on AST error!
        let astMatched = false;
        let matchedClauses: string[] = [];
        try {
          const astRes = evaluatePolicyRuleAst(activeVer.ruleAst as PolicyRuleNode, context);
          astMatched = astRes.matched;
          matchedClauses = astRes.matchedClauses;
        } catch (astErr: any) {
          if (activeVer.enforcementMode === "MANDATORY") {
            mandatoryBlocked = true;
            highestDecision = "DENY";
            violations.push({
              policyId: policy.id,
              policyName: policy.name,
              enforcementMode: "MANDATORY",
              decision: "DENY",
              message: `Fail-closed: Mandatory policy '${policy.name}' failed evaluation safely (${astErr?.message || "rule error"}).`,
            });
          } else {
            warnings.push(`Advisory policy '${policy.name}' skipped due to evaluation error.`);
          }
          continue;
        }

        if (!astMatched) {
          policyVersions.push({
            policyId: policy.id,
            slug: policy.slug,
            name: policy.name,
            versionNumber: activeVer.versionNumber,
            enforcementMode: activeVer.enforcementMode,
            decision: "ALLOW",
            matched: false,
          });
          continue;
        }

        const ruleDecision = activeVer.decisionOnMatch as PolicyDecision;
        if (ruleDecision === "ALLOW") {
          policyVersions.push({
            policyId: policy.id,
            slug: policy.slug,
            name: policy.name,
            versionNumber: activeVer.versionNumber,
            enforcementMode: activeVer.enforcementMode,
            decision: "ALLOW",
            matched: true,
          });
          continue;
        }

        // Check active time-bound exception ONLY if policy is waivable!
        let activeWaiver: any = null;
        if (policy.isWaivable) {
          activeWaiver = await prisma.governancePolicyException.findFirst({
            where: {
              workspaceId: params.workspaceId,
              policyId: policy.id,
              status: "APPROVED",
              expiresAt: { gt: now },
              OR: [
                { workflowId: params.workflowId || "__none__" },
                { environmentId: params.environmentId || "__none__" },
                { workflowId: null, environmentId: null },
              ],
            },
            orderBy: { expiresAt: "desc" },
          });
        }

        if (activeWaiver) {
          matchedExceptionId = activeWaiver.id;
          evidenceRefs.push(`exception:${activeWaiver.id}`);
          await prisma.governancePolicyException
            .update({
              where: { id: activeWaiver.id },
              data: { usageCount: { increment: 1 }, lastUsedAt: now },
            })
            .catch(() => {});

          policyVersions.push({
            policyId: policy.id,
            slug: policy.slug,
            name: policy.name,
            versionNumber: activeVer.versionNumber,
            enforcementMode: activeVer.enforcementMode,
            decision: "ALLOW",
            matched: true,
            waivedByExceptionId: activeWaiver.id,
          });
          warnings.push(`Policy '${policy.name}' waived by approved exception (${activeWaiver.id}) until ${activeWaiver.expiresAt.toISOString()}.`);
          continue;
        }

        // If REQUIRE_APPROVAL / REQUIRE_REVIEW, verify exact-version/exact-artifact GovernanceApprovalRequest!
        if ((ruleDecision === "REQUIRE_APPROVAL" || ruleDecision === "REQUIRE_REVIEW") && params.workflowId) {
          const validApproval = await prisma.governanceApprovalRequest.findFirst({
            where: {
              workspaceId: params.workspaceId,
              workflowId: params.workflowId,
              actionType: params.action,
              status: "APPROVED",
              expiresAt: { gt: now },
              ...(targetVersion?.id ? { OR: [{ workflowVersionId: targetVersion.id }, { workflowVersionId: null }] } : {}),
              ...(params.releaseArtifactId ? { releaseArtifactId: params.releaseArtifactId } : {}),
            },
            orderBy: { decidedAt: "desc" },
          });

          if (validApproval) {
            satisfiedApprovalId = validApproval.id;
            evidenceRefs.push(`approval:${validApproval.id}`);
            policyVersions.push({
              policyId: policy.id,
              slug: policy.slug,
              name: policy.name,
              versionNumber: activeVer.versionNumber,
              enforcementMode: activeVer.enforcementMode,
              decision: "ALLOW",
              matched: true,
              satisfiedByApprovalId: validApproval.id,
            });
            continue;
          }
        }

        // Record matched policy outcome
        policyVersions.push({
          policyId: policy.id,
          slug: policy.slug,
          name: policy.name,
          versionNumber: activeVer.versionNumber,
          enforcementMode: activeVer.enforcementMode,
          decision: ruleDecision,
          matched: true,
        });

        const msg =
          activeVer.explanation ||
          `Policy '${policy.name}' triggered ${ruleDecision} (${matchedClauses.join(" AND ")}).`;

        if (activeVer.enforcementMode === "ADVISORY" || ruleDecision === "WARN") {
          warnings.push(msg);
          if (DECISION_SEVERITY.WARN > DECISION_SEVERITY[highestDecision]) {
            highestDecision = "WARN";
          }
        } else {
          mandatoryBlocked = true;
          if (DECISION_SEVERITY[ruleDecision] > DECISION_SEVERITY[highestDecision]) {
            highestDecision = ruleDecision;
          }
          violations.push({
            policyId: policy.id,
            policyName: policy.name,
            enforcementMode: activeVer.enforcementMode,
            decision: ruleDecision,
            message: msg,
            remediationHint:
              activeVer.requiredNextAction ||
              (ruleDecision === "REQUIRE_APPROVAL"
                ? "Submit a Governance Approval Request for this exact workflow version."
                : "Resolve the violating configuration or request a time-bound exception if waivable."),
          });
        }
      }

      const allowed = !mandatoryBlocked;
      const explanation =
        violations.length > 0
          ? violations.map((v) => v.message).join(" | ")
          : warnings.length > 0
          ? `Allowed with ${warnings.length} advisory warning(s): ${warnings.join(" | ")}`
          : `All ${applicablePolicyIds.length} applicable governance policies passed.`;

      const requiredNextAction = violations[0]?.remediationHint || undefined;
      const durationMs = Date.now() - startMs;

      let evaluationId: string | undefined;
      if (params.persistEvaluation !== false) {
        const evalRecord = await prisma.governancePolicyEvaluation.create({
          data: {
            workspaceId: params.workspaceId,
            correlationId,
            action: params.action,
            actorUserId: params.actorUserId || null,
            actorRole: params.actorRole || null,
            actorType: params.actorType || "USER",
            workflowId: params.workflowId || null,
            workflowVersionId: targetVersion?.id || params.workflowVersionId || null,
            environmentId: params.environmentId || null,
            releaseArtifactId: params.releaseArtifactId || null,
            decision: highestDecision,
            allowed,
            mandatoryBlocked,
            applicablePolicyIds,
            policyVersions: policyVersions as any,
            explanation,
            requiredNextAction,
            evidenceReferences: evidenceRefs,
            contextSnapshot: context,
            exceptionId: matchedExceptionId || null,
            approvalRequestId: satisfiedApprovalId || null,
            evaluationDurationMs: durationMs,
          },
        });
        evaluationId = evalRecord.id;

        if (violations.length > 0) {
          await prisma.governancePolicyViolation.createMany({
            data: violations.map((v) => ({
              workspaceId: params.workspaceId,
              evaluationId: evalRecord.id,
              policyId: v.policyId,
              workflowId: params.workflowId || null,
              action: params.action,
              severity: v.decision === "DENY" ? "CRITICAL" : "HIGH",
              enforcementMode: v.enforcementMode,
              message: v.message,
              remediationHint: v.remediationHint || null,
            })),
          });
        }

        if (!allowed) {
          await outboxService.enqueueEvent({
            workspaceId: params.workspaceId,
            eventType: "governance.policy_blocked",
            payload: {
              evaluationId: evalRecord.id,
              action: params.action,
              workflowId: params.workflowId,
              decision: highestDecision,
              correlationId,
            },
          });
        }
      }

      return {
        allowed,
        decision: highestDecision,
        mandatoryBlocked,
        applicablePolicyIds,
        policyVersions,
        violations,
        warnings,
        explanation,
        requiredNextAction,
        evidenceReferences: evidenceRefs,
        contextSnapshot: context,
        correlationId,
        evaluationId,
        evaluatedAt: now.toISOString(),
        evaluationDurationMs: durationMs,
      };
    } catch (err: any) {
      // STRICT FAIL-CLOSED SAFETY GUARANTEE
      return {
        allowed: false,
        decision: "DENY",
        mandatoryBlocked: true,
        applicablePolicyIds: [],
        policyVersions: [],
        violations: [
          {
            policyId: "FAIL_CLOSED_SYSTEM",
            policyName: "Fail-Closed Policy Guard",
            enforcementMode: "MANDATORY",
            decision: "DENY",
            message: `Mandatory fail-closed block: policy engine encountered an error (${err?.message || "unknown error"}).`,
            remediationHint: "Contact workspace governance administrator.",
          },
        ],
        warnings: [],
        explanation: `Mandatory fail-closed block: ${err?.message || "policy evaluation failed"}`,
        requiredNextAction: "Resolve policy evaluation subsystem issue before retrying.",
        evidenceReferences: [],
        contextSnapshot: {},
        correlationId,
        evaluatedAt: new Date().toISOString(),
        evaluationDurationMs: Date.now() - startMs,
      };
    }
  },

  async enforcePolicy(params: EvaluateGovernancePolicyParams): Promise<PolicyEvaluationOutcome> {
    const outcome = await this.evaluatePolicy({ ...params, persistEvaluation: true });
    if (!outcome.allowed) {
      const err: any = new Error(outcome.explanation);
      err.statusCode = outcome.decision === "REQUIRE_APPROVAL" || outcome.decision === "REQUIRE_REVIEW" ? 409 : 403;
      err.code = "GOVERNANCE_POLICY_BLOCKED";
      err.governanceEvaluation = outcome;
      throw err;
    }
    return outcome;
  },

  async listEvaluations(workspaceId: string, filters?: { decision?: string; workflowId?: string; action?: string; limit?: number }) {
    return prisma.governancePolicyEvaluation.findMany({
      where: {
        workspaceId,
        ...(filters?.decision && filters.decision !== "ALL" ? { decision: filters.decision } : {}),
        ...(filters?.workflowId ? { workflowId: filters.workflowId } : {}),
        ...(filters?.action && filters.action !== "ALL" ? { action: filters.action } : {}),
      },
      include: {
        workflow: { select: { id: true, name: true } },
      },
      orderBy: { evaluatedAt: "desc" },
      take: filters?.limit || 50,
    });
  },
};
