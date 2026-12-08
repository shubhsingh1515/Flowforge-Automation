import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import { prisma } from "@flowforge/database";
import { policyCacheService } from "../src/services/policyCacheService.js";
import { policyEngineService } from "../src/services/policyEngineService.js";
import { aiService } from "../src/services/ai/aiService.js";

describe("Phase 30 Advanced Workflow Governance, Policy Enforcement, Approvals, Exceptions & Compliance Suite", () => {
  let app: FastifyInstance;
  let ownerToken: string;
  let admin2Token: string;
  let memberToken: string;
  let tenantBToken: string;
  let workspaceId: string;
  let workspaceBId: string;
  let ownerUserId: string;
  let admin2UserId: string;
  let memberUserId: string;

  let blockUncertifiedPolicyId: string;
  let requireApprovalProdPolicyId: string;
  let nonWaivablePolicyId: string;
  let workflowId: string;
  let webhookSlug: string;
  let prodEnvId: string;
  let releaseArtifactId: string;
  let approvalReqId: string;
  let exceptionId: string;

  const unique = Date.now();

  beforeAll(async () => {
    policyCacheService.clearAll();
    app = await buildServer({ enableWorker: false });
    await app.ready();

    const owner = await prisma.user.create({
      data: { email: `p30_owner_${unique}@flowforge.dev`, name: "Gov Owner", passwordHash: "hash123" },
    });
    ownerUserId = owner.id;

    const admin2 = await prisma.user.create({
      data: { email: `p30_admin2_${unique}@flowforge.dev`, name: "Security Approver", passwordHash: "hash123" },
    });
    admin2UserId = admin2.id;

    const member = await prisma.user.create({
      data: { email: `p30_member_${unique}@flowforge.dev`, name: "Workflow Author", passwordHash: "hash123" },
    });
    memberUserId = member.id;

    const ws = await prisma.workspace.create({
      data: { name: "Enterprise Gov WS A", slug: `gov-ws-a-${unique}`, ownerId: owner.id },
    });
    workspaceId = ws.id;

    await prisma.workspaceSubscription.create({
      data: {
        workspaceId,
        planTier: "BUSINESS",
        status: "ACTIVE",
        currentPeriodStart: new Date(Date.now() - 86400000),
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    });

    await prisma.workspaceMembership.createMany({
      data: [
        { workspaceId, userId: owner.id, role: "OWNER" },
        { workspaceId, userId: admin2.id, role: "ADMIN" },
        { workspaceId, userId: member.id, role: "MEMBER" },
      ],
    });

    ownerToken = app.jwt.sign({ userId: owner.id, email: owner.email, workspaceId, workspaceRole: "OWNER" }, { expiresIn: "2h" });
    admin2Token = app.jwt.sign({ userId: admin2.id, email: admin2.email, workspaceId, workspaceRole: "ADMIN" }, { expiresIn: "2h" });
    memberToken = app.jwt.sign({ userId: member.id, email: member.email, workspaceId, workspaceRole: "MEMBER" }, { expiresIn: "2h" });

    // Workspace B (Tenant Isolation)
    const userB = await prisma.user.create({
      data: { email: `p30_tenant_b_${unique}@flowforge.dev`, name: "Tenant B Owner", passwordHash: "hash123" },
    });
    const wsB = await prisma.workspace.create({
      data: { name: "Tenant B WS", slug: `gov-ws-b-${unique}`, ownerId: userB.id },
    });
    workspaceBId = wsB.id;
    await prisma.workspaceMembership.create({ data: { workspaceId: workspaceBId, userId: userB.id, role: "OWNER" } });
    tenantBToken = app.jwt.sign({ userId: userB.id, email: userB.email, workspaceId: workspaceBId, workspaceRole: "OWNER" }, { expiresIn: "2h" });

    // Production Environment in Workspace A + Credential Bindings for pre-flight validation
    const prodEnv = await prisma.workflowEnvironment.create({
      data: {
        workspaceId,
        name: "Production",
        slug: `prod-${unique}`,
        type: "PRODUCTION",
      },
    });
    prodEnvId = prodEnv.id;

    const connHttp = await prisma.connectedAccount.create({
      data: { workspaceId, integrationKey: "http", name: "Prod HTTP Client", status: "ACTIVE" },
    });
    const connWh = await prisma.connectedAccount.create({
      data: { workspaceId, integrationKey: "webhook", name: "Prod Webhook Trigger", status: "ACTIVE" },
    });
    await prisma.environmentCredentialBinding.createMany({
      data: [
        { workspaceId, environmentId: prodEnvId, integrationKey: "http", connectedAccountId: connHttp.id },
        { workspaceId, environmentId: prodEnvId, integrationKey: "webhook", connectedAccountId: connWh.id },
      ],
    });

    // Clean workflow in Workspace A (starts with safe manual/http nodes)
    const wfRes = await app.inject({
      method: "POST",
      url: "/api/v1/workflows",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        name: `Governed Order Pipeline ${unique}`,
        nodes: [
          { id: "n1", type: "custom", position: { x: 0, y: 0 }, data: { label: "Webhook Trigger", nodeType: "TRIGGER", integrationKey: "webhook" } },
          { id: "n2", type: "custom", position: { x: 200, y: 0 }, data: { label: "HTTP Request", nodeType: "ACTION", integrationKey: "http" } },
        ],
        edges: [{ id: "e1", source: "n1", target: "n2" }],
      },
    });
    expect(wfRes.statusCode).toBe(201);
    workflowId = wfRes.json().workflow.id;
    webhookSlug = wfRes.json().workflow.webhookSlug;
  });

  afterAll(async () => {
    policyCacheService.clearAll();
    await prisma.workspace.deleteMany({ where: { id: { in: [workspaceId, workspaceBId] } } }).catch(() => {});
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            `p30_owner_${unique}@flowforge.dev`,
            `p30_admin2_${unique}@flowforge.dev`,
            `p30_member_${unique}@flowforge.dev`,
            `p30_tenant_b_${unique}@flowforge.dev`,
          ],
        },
      },
    }).catch(() => {});
    await app.close();
  });

  it("1. Policy Authoring, Safe Testing, Cloning, Publishing, Retiring & Non-Admin RBAC", async () => {
    // Non-admin cannot create policies -> 403
    const forbidCreate = await app.inject({
      method: "POST",
      url: "/api/v1/governance/policies",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        name: "Unauthorized Policy",
        slug: `unauth-${unique}`,
        targetActions: ["WORKFLOW_ACTIVATE"],
        ruleAst: { type: "CONDITION", field: "aiGenerated", operator: "EQUALS", value: true },
      },
    });
    expect(forbidCreate.statusCode).toBe(403);

    // Owner creates draft mandatory policy blocking uncertified connectors across save, activate, publish & execution
    const p1Res = await app.inject({
      method: "POST",
      url: "/api/v1/governance/policies",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "Block Uncertified Connectors",
        slug: `block-uncertified-${unique}`,
        category: "CONNECTOR_RESTRICTIONS",
        enforcementMode: "MANDATORY",
        defaultDecision: "DENY",
        isWaivable: true,
        targetActions: [
          "WORKFLOW_CREATE",
          "WORKFLOW_UPDATE",
          "WORKFLOW_ACTIVATE",
          "WORKFLOW_PUBLISH",
          "MANUAL_EXECUTE",
          "WEBHOOK_EXECUTE",
          "WORKER_EXECUTE",
          "SCHEDULED_EXECUTE",
        ],
        explanation: "Workflow uses an uncertified connector without an approved time-bound exception.",
        ruleAst: {
          type: "AND",
          children: [{ type: "CONDITION", field: "hasUncertifiedConnector", operator: "EQUALS", value: true }],
        },
        publishImmediately: false,
      },
    });
    expect(p1Res.statusCode).toBe(201);
    blockUncertifiedPolicyId = p1Res.json().data.id;

    // Dry-run test policy BEFORE publishing
    const testRes = await app.inject({
      method: "POST",
      url: `/api/v1/governance/policies/${blockUncertifiedPolicyId}/test`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        sampleContext: { hasUncertifiedConnector: true, environmentType: "PRODUCTION" },
        saveAsTestCaseName: "Uncertified connector triggers DENY",
        expectedDecision: "DENY",
      },
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json().data.decision).toBe("DENY");
    expect(testRes.json().data.passedExpected).toBe(true);

    // Publish Version 1 (immutable)
    const pubRes = await app.inject({
      method: "POST",
      url: `/api/v1/governance/policies/${blockUncertifiedPolicyId}/publish`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().data.status).toBe("ACTIVE");
    expect(pubRes.json().data.versions[0].isPublished).toBe(true);

    // Clone & Retire cloned policy cleanly
    const cloneRes = await app.inject({
      method: "POST",
      url: `/api/v1/governance/policies/${blockUncertifiedPolicyId}/clone`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { slug: `clone-pol-${unique}`, name: "Cloned Policy" },
    });
    expect(cloneRes.statusCode).toBe(201);
    const cloneId = cloneRes.json().data.id;
    const retireRes = await app.inject({
      method: "POST",
      url: `/api/v1/governance/policies/${cloneId}/retire`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(retireRes.json().data.status).toBe("RETIRED");

    // Create NON-WAIVABLE critical policy for RESTRICTED classification without approval on PRODUCTION_PROMOTE / WORKFLOW_PUBLISH
    const nonWaivRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/policies",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "Block RESTRICTED Archival or Unapproved Prod",
        slug: `non-waiv-restricted-${unique}`,
        category: "DATA_GOVERNANCE",
        enforcementMode: "MANDATORY",
        defaultDecision: "DENY",
        isWaivable: false,
        targetActions: ["WORKFLOW_ARCHIVE"],
        ruleAst: {
          type: "CONDITION",
          field: "dataClassification",
          operator: "EQUALS",
          value: "RESTRICTED",
        },
        publishImmediately: true,
      },
    });
    expect(nonWaivRes.statusCode).toBe(201);
    nonWaivablePolicyId = nonWaivRes.json().data.id;

    // Create REQUIRE_APPROVAL policy for Production Promotion & Workflow Publication
    const appPolRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/policies",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "Require Governance Approval for Publication & Production Promotion",
        slug: `require-prod-approval-${unique}`,
        category: "DEPLOYMENT_GOVERNANCE",
        enforcementMode: "MANDATORY",
        defaultDecision: "REQUIRE_APPROVAL",
        isWaivable: false,
        targetActions: ["WORKFLOW_PUBLISH", "PRODUCTION_PROMOTE"],
        ruleAst: {
          type: "CONDITION",
          field: "workflowCriticality",
          operator: "IN",
          value: ["TIER_1_CRITICAL", "TIER_2_IMPORTANT", "TIER_3_STANDARD"],
        },
        publishImmediately: true,
      },
    });
    expect(appPolRes.statusCode).toBe(201);
    requireApprovalProdPolicyId = appPolRes.json().data.id;
  });

  it("2. Enforces Mandatory Policies Across Save, Activation, Webhook, Scheduler & Worker Execution Paths", async () => {
    // Attempt to save workflow containing an uncertified connector -> BLOCKED (403)
    const badSave = await app.inject({
      method: "PUT",
      url: `/api/v1/workflows/${workflowId}`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        nodes: [
          { id: "n1", type: "custom", position: { x: 0, y: 0 }, data: { label: "Webhook", nodeType: "TRIGGER", integrationKey: "webhook" } },
          { id: "n2", type: "custom", position: { x: 200, y: 0 }, data: { label: "Custom Uncertified", nodeType: "ACTION", integrationKey: "shadow_erp_connector" } },
        ],
      },
    });
    expect(badSave.statusCode).toBe(403);
    expect(badSave.json().message).toContain("uncertified connector");

    // Certify custom connector? Instead test direct policy enforcement for webhook, scheduler & worker bypass protection:
    // First activate the valid workflow (has http + webhook, so certified!)
    const actRes = await app.inject({
      method: "POST",
      url: `/api/v1/workflows/${workflowId}/activate`,
      headers: { authorization: `Bearer ${memberToken}` },
    });
    expect(actRes.statusCode).toBe(200);

    // Webhook execution succeeds when compliant
    const whOk = await app.inject({
      method: "POST",
      url: `/api/v1/webhooks/${webhookSlug}`,
      payload: { event_id: `ev_ok_${unique}`, orderId: 100 },
    });
    expect(whOk.statusCode).toBe(202);

    // Inject uncertified node into DB directly to simulate stale/crafted state & verify Webhook, Worker, Manual Execute ALL block it!
    const latestVer = await prisma.workflowVersion.findFirst({ where: { workflowId }, orderBy: { version: "desc" } });
    await prisma.workflowVersion.update({
      where: { id: latestVer!.id },
      data: {
        nodes: [
          { id: "n1", type: "custom", position: { x: 0, y: 0 }, data: { label: "Webhook", nodeType: "TRIGGER", integrationKey: "webhook" } },
          { id: "n2", type: "custom", position: { x: 200, y: 0 }, data: { label: "Blocked", nodeType: "ACTION", integrationKey: "rogue_unverified_sync" } },
        ],
      },
    });

    const whBlocked = await app.inject({
      method: "POST",
      url: `/api/v1/webhooks/${webhookSlug}`,
      payload: { event_id: `ev_blocked_${unique}` },
    });
    expect(whBlocked.statusCode).toBe(403);

    const manualBlocked = await app.inject({
      method: "POST",
      url: `/api/v1/workflows/${workflowId}/test`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {},
    });
    expect(manualBlocked.statusCode).toBe(403);

    const schedCheck = await policyEngineService.evaluatePolicy({
      workspaceId,
      actorType: "SCHEDULER",
      action: "SCHEDULED_EXECUTE",
      workflowId,
    });
    expect(schedCheck.allowed).toBe(false);
    expect(schedCheck.decision).toBe("DENY");

    const workerCheck = await policyEngineService.evaluatePolicy({
      workspaceId,
      actorType: "WORKER",
      action: "WORKER_EXECUTE",
      workflowId,
    });
    expect(workerCheck.allowed).toBe(false);

    // Restore clean http node so remaining release/deploy tests evaluate cleanly
    await prisma.workflowVersion.update({
      where: { id: latestVer!.id },
      data: {
        nodes: [
          { id: "n1", type: "custom", position: { x: 0, y: 0 }, data: { label: "Webhook", nodeType: "TRIGGER", integrationKey: "webhook" } },
          { id: "n2", type: "custom", position: { x: 200, y: 0 }, data: { label: "HTTP", nodeType: "ACTION", integrationKey: "http" } },
        ],
      },
    });
  });

  it("3. Enforces Approval Binding, Separation of Duties & Invalidation on Workflow Modification", async () => {
    // Member tries to publish release BEFORE approval -> blocked (409 REQUIRE_APPROVAL)
    const blockedPub = await app.inject({
      method: "POST",
      url: `/api/v1/workflows/${workflowId}/releases`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { summary: "Unapproved release attempt" },
    });
    expect(blockedPub.statusCode).toBe(409);

    // Member submits Governance Approval Request for WORKFLOW_PUBLISH
    const appReqRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/approvals",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        workflowId,
        actionType: "WORKFLOW_PUBLISH",
        title: "Approve Release Publication v1",
        justification: "Verified in dev environment",
        requireSeparationOfDuties: true,
      },
    });
    expect(appReqRes.statusCode).toBe(201);
    approvalReqId = appReqRes.json().data.id;

    // Separation of Duties: Requester (memberToken) OR even OWNER if requester cannot self-approve
    const selfApprove = await app.inject({
      method: "POST",
      url: `/api/v1/governance/approvals/${approvalReqId}/decide`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { decision: "APPROVED" },
    });
    expect(selfApprove.statusCode).toBe(403);

    // Different authorized approver (admin2Token) approves exact version
    const approveOk = await app.inject({
      method: "POST",
      url: `/api/v1/governance/approvals/${approvalReqId}/decide`,
      headers: { authorization: `Bearer ${admin2Token}` },
      payload: { decision: "APPROVED", comment: "LGTM - separation of duties verified" },
    });
    expect(approveOk.statusCode).toBe(200);
    expect(approveOk.json().data.status).toBe("APPROVED");

    // Re-deciding immutable approval is rejected (409)
    const redecide = await app.inject({
      method: "POST",
      url: `/api/v1/governance/approvals/${approvalReqId}/decide`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { decision: "REJECTED" },
    });
    expect(redecide.statusCode).toBe(409);

    // Now publishing exact approved version SUCCEEDS!
    const okPub = await app.inject({
      method: "POST",
      url: `/api/v1/workflows/${workflowId}/releases`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { summary: "Approved release v1" },
    });
    expect(okPub.statusCode).toBe(201);
    releaseArtifactId = okPub.json().data.id;

    // Modifying the workflow graph INVALIDATES prior approval!
    await app.inject({
      method: "PUT",
      url: `/api/v1/workflows/${workflowId}`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        createVersion: true,
        changeSummary: "Post-approval change",
        nodes: [
          { id: "n1", type: "custom", position: { x: 0, y: 0 }, data: { label: "Webhook", nodeType: "TRIGGER", integrationKey: "webhook" } },
          { id: "n2", type: "custom", position: { x: 250, y: 0 }, data: { label: "Updated HTTP", nodeType: "ACTION", integrationKey: "http" } },
        ],
      },
    });
    const staleApp = await prisma.governanceApprovalRequest.findUnique({ where: { id: approvalReqId } });
    expect(staleApp?.status).toBe("INVALIDATED");

    // Subsequent publish requires fresh approval again -> 409
    const blockedAfterEdit = await app.inject({
      method: "POST",
      url: `/api/v1/workflows/${workflowId}/releases`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { summary: "Post-edit unapproved release" },
    });
    expect(blockedAfterEdit.statusCode).toBe(409);
  });

  it("4. Production Deployment Readiness & Promotion Enforcement + Artifact Binding", async () => {
    // Check readiness BEFORE PRODUCTION_PROMOTE approval
    const readyBefore = await app.inject({
      method: "GET",
      url: `/api/v1/governance/deployment-readiness?releaseArtifactId=${releaseArtifactId}&environmentId=${prodEnvId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(readyBefore.statusCode).toBe(200);
    expect(readyBefore.json().data.singleValidation.valid).toBe(false);

    // Promotion without approval fails
    const blockedPromote = await app.inject({
      method: "POST",
      url: "/api/v1/deployments/promote",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { workflowId, releaseArtifactId, environmentId: prodEnvId },
    });
    expect([400, 403, 409, 500]).toContain(blockedPromote.statusCode);

    // Approve PRODUCTION_PROMOTE bound to releaseArtifactId
    const promReq = await app.inject({
      method: "POST",
      url: "/api/v1/governance/approvals",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        workflowId,
        releaseArtifactId,
        environmentId: prodEnvId,
        actionType: "PRODUCTION_PROMOTE",
        title: "Promote Release 1 to Prod",
      },
    });
    await app.inject({
      method: "POST",
      url: `/api/v1/governance/approvals/${promReq.json().data.id}/decide`,
      headers: { authorization: `Bearer ${admin2Token}` },
      payload: { decision: "APPROVED" },
    });

    const promOk = await app.inject({
      method: "POST",
      url: "/api/v1/deployments/promote",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { workflowId, releaseArtifactId, environmentId: prodEnvId },
    });
    expect([200, 201]).toContain(promOk.statusCode);
  });

  it("5. Time-Bound Policy Exceptions, Non-Waivable Policies, Expiration Enforcement & Fail-Closed Guarantee", async () => {
    // Attempting exception on NON-WAIVABLE policy -> 403
    const nonWaivAttempt = await app.inject({
      method: "POST",
      url: "/api/v1/governance/exceptions",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        policyId: nonWaivablePolicyId,
        workflowId,
        justification: "Try bypassing critical non-waivable data rule",
        riskAcknowledgement: "Acknowledged",
        compensatingControls: "None implemented",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    expect(nonWaivAttempt.statusCode).toBe(403);

    // Past expiration rejected -> 400
    const pastExc = await app.inject({
      method: "POST",
      url: "/api/v1/governance/exceptions",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        policyId: blockUncertifiedPolicyId,
        workflowId,
        justification: "Need temporary waiver",
        riskAcknowledgement: "Monitoring enabled",
        compensatingControls: "Manual review nightly",
        expiresAt: new Date(Date.now() - 3600000).toISOString(),
      },
    });
    expect(pastExc.statusCode).toBe(400);

    // Valid future waiver requested by member & approved by owner
    const excRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/exceptions",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: {
        policyId: blockUncertifiedPolicyId,
        workflowId,
        justification: "Vendor certification completes Friday",
        riskAcknowledgement: "Read-only sandbox endpoint",
        compensatingControls: "Rate limit 10 req/min + payload audit",
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
    });
    expect(excRes.statusCode).toBe(201);
    exceptionId = excRes.json().data.id;

    // Separation of Duties: member cannot approve own exception -> 403
    const selfExc = await app.inject({
      method: "POST",
      url: `/api/v1/governance/exceptions/${exceptionId}/decide`,
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { decision: "APPROVED" },
    });
    expect(selfExc.statusCode).toBe(403);

    const appExc = await app.inject({
      method: "POST",
      url: `/api/v1/governance/exceptions/${exceptionId}/decide`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { decision: "APPROVED" },
    });
    expect(appExc.statusCode).toBe(200);

    // Verify waiver allows evaluation with uncertified connector while active
    const waivedEval = await policyEngineService.evaluatePolicy({
      workspaceId,
      action: "MANUAL_EXECUTE",
      workflowId,
      candidateNodes: [{ id: "u1", type: "custom", data: { nodeType: "ACTION", integrationKey: "unverified_erp" } }],
    });
    expect(waivedEval.allowed).toBe(true);
    expect(waivedEval.warnings.some((w) => w.includes(exceptionId))).toBe(true);

    // Simulate expiration in DB -> expired exception IMMEDIATELY stops authorizing operation!
    await prisma.governancePolicyException.update({
      where: { id: exceptionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredEval = await policyEngineService.evaluatePolicy({
      workspaceId,
      action: "MANUAL_EXECUTE",
      workflowId,
      candidateNodes: [{ id: "u1", type: "custom", data: { nodeType: "ACTION", integrationKey: "unverified_erp" } }],
    });
    expect(expiredEval.allowed).toBe(false);
    expect(expiredEval.decision).toBe("DENY");

    // Fail-closed test: inject corrupted AST directly in DB on a mandatory policy -> evaluation blocks cleanly (DENY)
    const corVer = await prisma.governancePolicyVersion.findFirst({ where: { policyId: blockUncertifiedPolicyId, isPublished: true } });
    const origAst = corVer!.ruleAst;
    await prisma.governancePolicyVersion.update({
      where: { id: corVer!.id },
      data: { ruleAst: { type: "CONDITION", field: "MALICIOUS_CODE", operator: "EQUALS", value: "1" } as any },
    });
    policyCacheService.invalidateWorkspace(workspaceId);

    const failClosedRes = await policyEngineService.evaluatePolicy({
      workspaceId,
      action: "MANUAL_EXECUTE",
      workflowId,
    });
    expect(failClosedRes.allowed).toBe(false);
    expect(failClosedRes.mandatoryBlocked).toBe(true);
    expect(failClosedRes.decision).toBe("DENY");

    // Restore valid AST
    await prisma.governancePolicyVersion.update({ where: { id: corVer!.id }, data: { ruleAst: origAst as any } });
    policyCacheService.invalidateWorkspace(workspaceId);
  });

  it("6. AI Workflow Governance, Cross-Tenant Isolation, Risk Inventory & Compliance Report Export", async () => {
    // Verify AI workflow proposal attaches governanceEvaluation & riskAssessment (works cleanly in simulated mode too)
    const aiProp = await aiService.generateWorkflowProposal(workspaceId, ownerUserId, {
      prompt: "Create an uncertified connector workflow pushing restricted data",
      workflowName: "AI Proposal Test",
    } as any);
    expect((aiProp as any).aiGenerated).toBe(true);
    expect((aiProp as any).governanceEvaluation).toBeDefined();
    expect((aiProp as any).riskAssessment).toBeDefined();

    // Cross-tenant isolation: Tenant B cannot read Workspace A policy, approval, or reports -> 404
    const crossPol = await app.inject({
      method: "GET",
      url: `/api/v1/governance/policies/${blockUncertifiedPolicyId}`,
      headers: { authorization: `Bearer ${tenantBToken}` },
    });
    expect(crossPol.statusCode).toBe(404);

    // Risk evaluation persistence
    const riskRes = await app.inject({
      method: "POST",
      url: `/api/v1/governance/risks/evaluate/${workflowId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { environmentType: "PRODUCTION" },
    });
    expect(riskRes.statusCode).toBe(200);
    expect(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).toContain(riskRes.json().data.riskLevel);

    // Generate integrity-hashed JSON & CSV governance reports
    const repRes = await app.inject({
      method: "POST",
      url: "/api/v1/governance/reports",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { reportType: "POLICY_EVALUATIONS", format: "CSV" },
    });
    expect(repRes.statusCode).toBe(201);
    expect(repRes.json().data.integritySha256).toHaveLength(64);
    expect(repRes.json().data.disclaimer).toContain("does not constitute formal");

    // Cross-tenant report access rejected -> 404
    const crossRep = await app.inject({
      method: "GET",
      url: `/api/v1/governance/reports/${repRes.json().data.id}`,
      headers: { authorization: `Bearer ${tenantBToken}` },
    });
    expect(crossRep.statusCode).toBe(404);

    // Overview KPIs
    const ovRes = await app.inject({
      method: "GET",
      url: "/api/v1/governance/overview",
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(ovRes.statusCode).toBe(200);
    expect(ovRes.json().data.activeMandatoryPolicies).toBeGreaterThanOrEqual(3);
  });
});
