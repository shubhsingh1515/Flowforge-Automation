import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import { prisma } from "@flowforge/database";
import { customerExperienceIssueService } from "../src/services/customerExperienceIssueService.js";

describe("Phase 28 Enterprise Customer Experience Intelligence, VoC, Surveys & Closed-Loop Suite", () => {
  let app: FastifyInstance;
  let ownerToken: string;
  let memberToken: string;
  let viewerToken: string;
  let tenantBToken: string;
  let workspaceId: string;
  let workspaceBId: string;
  let ownerUserId: string;

  let testAccountId: string;
  let optedInContactId: string;
  let optedOutContactId: string;
  let feedbackId1: string;
  let feedbackId2: string;
  let surveyDefId: string;
  let classificationId: string;
  let issueId: string;
  let actionPlanId: string;
  let renewalOppId: string;

  const unique = Date.now();

  beforeAll(async () => {
    app = await buildServer({ enableWorker: false });
    await app.ready();

    // Workspace A Owner
    const owner = await prisma.user.create({
      data: {
        email: `p28_owner_${unique}@flowforge.dev`,
        name: "VP Customer Experience",
        passwordHash: "hash123",
      },
    });
    ownerUserId = owner.id;

    const workspace = await prisma.workspace.create({
      data: {
        name: "Enterprise CX & VoC Hub",
        slug: `cx-hub-${unique}`,
        ownerId: owner.id,
        homeRegion: "us-east-1",
        dataResidency: "GLOBAL",
        failoverEpoch: 1,
      },
    });
    workspaceId = workspace.id;

    await prisma.workspaceMembership.create({
      data: { workspaceId, userId: owner.id, role: "OWNER" },
    });

    ownerToken = app.jwt.sign(
      { userId: owner.id, email: owner.email, workspaceId, workspaceRole: "OWNER" },
      { expiresIn: "1h" }
    );

    // Workspace A Member
    const member = await prisma.user.create({
      data: {
        email: `p28_member_${unique}@flowforge.dev`,
        name: "CX Specialist",
        passwordHash: "hash123",
      },
    });
    await prisma.workspaceMembership.create({
      data: { workspaceId, userId: member.id, role: "MEMBER" },
    });
    memberToken = app.jwt.sign(
      { userId: member.id, email: member.email, workspaceId, workspaceRole: "MEMBER" },
      { expiresIn: "1h" }
    );

    // Outsider user with no workspace membership (tests 403 RBAC guard)
    const outsider = await prisma.user.create({
      data: {
        email: `p28_outsider_${unique}@flowforge.dev`,
        name: "CX Outsider",
        passwordHash: "hash123",
      },
    });
    viewerToken = app.jwt.sign(
      { userId: outsider.id, email: outsider.email, workspaceId, workspaceRole: "MEMBER" },
      { expiresIn: "1h" }
    );

    // Workspace B (Cross-Tenant Isolation Verification)
    const userB = await prisma.user.create({
      data: {
        email: `p28_tenant_b_${unique}@flowforge.dev`,
        name: "Tenant B Admin",
        passwordHash: "hash123",
      },
    });
    const workspaceB = await prisma.workspace.create({
      data: {
        name: "Tenant B CX Workspace",
        slug: `cx-tenant-b-${unique}`,
        ownerId: userB.id,
        homeRegion: "eu-west-1",
        dataResidency: "EU_ONLY",
        failoverEpoch: 1,
      },
    });
    workspaceBId = workspaceB.id;
    await prisma.workspaceMembership.create({
      data: { workspaceId: workspaceBId, userId: userB.id, role: "OWNER" },
    });
    tenantBToken = app.jwt.sign(
      { userId: userB.id, email: userB.email, workspaceId: workspaceBId, workspaceRole: "OWNER" },
      { expiresIn: "1h" }
    );

    // Seed Customer Account & Contacts in Workspace A
    const acc = await prisma.customerAccount.create({
      data: {
        workspaceId,
        name: "Acme Robotics Inc",
        slug: `acme-robotics-${unique}`,
        tier: "ENTERPRISE",
        lifecycleState: "ACTIVE",
        annualContractValue: 150000,
      },
    });
    testAccountId = acc.id;

    const c1 = await prisma.customerContact.create({
      data: {
        workspaceId,
        customerAccountId: testAccountId,
        name: "Alice OptedIn",
        email: `alice_${unique}@acmerobotics.io`,
        consentStatus: "OPTED_IN",
        isPrimary: true,
      },
    });
    optedInContactId = c1.id;

    const c2 = await prisma.customerContact.create({
      data: {
        workspaceId,
        customerAccountId: testAccountId,
        name: "Bob OptedOut",
        email: `bob_${unique}@acmerobotics.io`,
        consentStatus: "OPTED_OUT",
      },
    });
    optedOutContactId = c2.id;

    // Seed Contract + Renewal Opportunity for Phase 26 Integration check
    const contract = await prisma.customerContract.create({
      data: {
        workspaceId,
        customerAccountId: testAccountId,
        contractNumber: `CTR-${unique}`,
        name: "Acme Enterprise Annual Agreement",
        contractValue: 150000,
        annualRecurringValue: 150000,
        startDate: new Date(Date.now() - 300 * 24 * 60 * 60 * 1000),
        termEndDate: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
        renewalDate: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
        status: "ACTIVE",
      },
    });

    const opp = await prisma.customerRenewalOpportunity.create({
      data: {
        workspaceId,
        customerAccountId: testAccountId,
        contractId: contract.id,
        opportunityNumber: `REN-${unique}`,
        targetDate: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
        renewalAmount: 150000,
        stage: "PREPARATION",
      },
    });
    renewalOppId = opp.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe("1. Authentication, RBAC & Feedback Ingestion Security", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await app.inject({ method: "GET", url: "/api/v1/customer-feedback" });
      expect(res.statusCode).toBe(401);
    });

    it("blocks non-member user from accessing workspace feedback (403)", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/customer-feedback",
        headers: { authorization: `Bearer ${viewerToken}` },
        payload: {
          customerAccountId: testAccountId,
          source: "USER_MANUAL",
          rawText: "Should be forbidden for viewer.",
        },
      });
      expect(res.statusCode).toBe(403);
    });

    it("ingests customer feedback with automatic PII redaction and idempotency", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/customer-feedback",
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          customerAccountId: testAccountId,
          contactId: optedInContactId,
          source: "SUPPORT_CASE",
          category: "WORKFLOW_RELIABILITY",
          feedbackType: "SUPPORT_FEEDBACK",
          sentiment: "NEGATIVE",
          rating: 3,
          rawText: "Salesforce webhook broken for alice@acme.com; call 555-867-5309 using sk_live_secret99.",
          idempotencyKey: `fb-idem-${unique}`,
        },
      });
      expect(res.statusCode).toBe(201);
      const fb = res.json().data;
      feedbackId1 = fb.id;
      expect(fb.redactedText).toContain("[REDACTED_EMAIL]");
      expect(fb.redactedText).toContain("[REDACTED_PHONE]");
      expect(fb.redactedText).toContain("[REDACTED_API_KEY]");
      expect(fb.redactedText).not.toContain("alice@acme.com");

      // Idempotent duplicate returns same record
      const dupRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-feedback",
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          customerAccountId: testAccountId,
          source: "SUPPORT_CASE",
          rawText: "Duplicate payload.",
          idempotencyKey: `fb-idem-${unique}`,
        },
      });
      expect(dupRes.statusCode).toBe(201);
      expect(dupRes.json().data.id).toBe(feedbackId1);
    });

    it("blocks cross-tenant access to feedback records (404)", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/customer-feedback/${feedbackId1}`,
        headers: { authorization: `Bearer ${tenantBToken}` },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe("2. Survey Immutable Versioning, Consent, Cooldown & Public Token Security", () => {
    let validToken: string;
    let deliveryToRevokeId: string;
    let tokenToRevoke: string;

    it("creates a survey definition with immutable Version 1 and allows drafting Version 2", async () => {
      const createRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          name: "Quarterly Enterprise NPS",
          slug: `q-nps-${unique}`,
          title: "FlowForge Q4 NPS",
          surveyType: "NPS",
          cooldownDays: 30,
          initialQuestions: [
            {
              id: "q1",
              text: "How likely are you to recommend FlowForge?",
              questionType: "NPS_SCALE",
              scaleMin: 0,
              scaleMax: 10,
              isRequired: true,
            },
          ],
        },
      });
      expect(createRes.statusCode).toBe(201);
      surveyDefId = createRes.json().data.id;

      // Attempting to re-publish already published v1 fails with 409 immutability conflict
      const republish = await app.inject({
        method: "POST",
        url: `/api/v1/customer-surveys/${surveyDefId}/versions/1/publish`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(republish.statusCode).toBe(409);

      // Creating a new version 2 preserves v1 immutability
      const v2Res = await app.inject({
        method: "POST",
        url: `/api/v1/customer-surveys/${surveyDefId}/versions`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          title: "FlowForge Q4 NPS v2",
          questionsJson: [
            {
              id: "q1",
              text: "Updated NPS question?",
              questionType: "NPS_SCALE",
              scaleMin: 0,
              scaleMax: 10,
              isRequired: true,
            },
          ],
          publishImmediately: false,
        },
      });
      expect(v2Res.statusCode).toBe(201);
      expect(v2Res.json().data.versionNumber).toBe(2);

      // MEMBER cannot publish a version; OWNER can
      const memberPub = await app.inject({
        method: "POST",
        url: `/api/v1/customer-surveys/${surveyDefId}/versions/2/publish`,
        headers: { authorization: `Bearer ${memberToken}` },
      });
      expect(memberPub.statusCode).toBe(403);

      const ownerPub = await app.inject({
        method: "POST",
        url: `/api/v1/customer-surveys/${surveyDefId}/versions/2/publish`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(ownerPub.statusCode).toBe(200);
    });

    it("enforces OPTED_OUT consent safeguard and 30-day contact cooldown", async () => {
      const optedOutRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/deliver",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          surveyDefinitionId: surveyDefId,
          customerAccountId: testAccountId,
          contactId: optedOutContactId,
          channel: "EMAIL",
        },
      });
      expect(optedOutRes.statusCode).toBe(403);

      const optedInRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/deliver",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          surveyDefinitionId: surveyDefId,
          customerAccountId: testAccountId,
          contactId: optedInContactId,
          channel: "EMAIL",
        },
      });
      expect(optedInRes.statusCode).toBe(201);
      validToken = optedInRes.json().data.token;

      // Second immediate delivery to same contact blocked by 30-day cooldown (429)
      const cooldownRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/deliver",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          surveyDefinitionId: surveyDefId,
          customerAccountId: testAccountId,
          contactId: optedInContactId,
          channel: "EMAIL",
        },
      });
      expect(cooldownRes.statusCode).toBe(429);
    });

    it("renders safe public survey schema, submits once, and blocks reused/revoked/expired tokens", async () => {
      // 1. Safe public GET exposes NO workspaceId, customerAccountId, or emails
      const pubGet = await app.inject({
        method: "GET",
        url: `/api/v1/customer-surveys/public/${validToken}`,
      });
      expect(pubGet.statusCode).toBe(200);
      const bodyStr = pubGet.body;
      expect(bodyStr).not.toContain(workspaceId);
      expect(bodyStr).not.toContain(testAccountId);
      expect(bodyStr).not.toContain("@acmerobotics.io");

      // 2. Public response submission succeeds once
      const resp1 = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/public/respond",
        payload: {
          token: validToken,
          primaryScore: 10,
          freeTextFeedback: "Great workflow builder speed and stability!",
        },
      });
      expect(resp1.statusCode).toBe(201);

      // 3. Reusing single-use token returns 409 Conflict
      const respReuse = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/public/respond",
        payload: {
          token: validToken,
          primaryScore: 10,
        },
      });
      expect(respReuse.statusCode).toBe(409);

      // 4. Token revocation returns 410 Gone
      const del2 = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/deliver",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          surveyDefinitionId: surveyDefId,
          customerAccountId: testAccountId,
          channel: "MANUAL_LINK",
        },
      });
      deliveryToRevokeId = del2.json().data.delivery.id;
      tokenToRevoke = del2.json().data.token;

      const revRes = await app.inject({
        method: "POST",
        url: `/api/v1/customer-surveys/deliveries/${deliveryToRevokeId}/revoke`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { reason: "Sent to wrong recipient" },
      });
      expect(revRes.statusCode).toBe(200);

      const useRevoked = await app.inject({
        method: "POST",
        url: "/api/v1/customer-surveys/public/respond",
        payload: { token: tokenToRevoke, primaryScore: 9 },
      });
      expect(useRevoked.statusCode).toBe(410);
    });
  });

  describe("3. Deterministic Metrics, Insufficient Data Gate & Customer Health Integration", () => {
    it("returns INSUFFICIENT_DATA when < 5 samples exist and does not degrade health score", async () => {
      // Currently 1 response exists (< 5)
      const evalFew = await app.inject({
        method: "GET",
        url: `/api/v1/customer-experience/metrics/evaluate?metricType=NPS&customerAccountId=${testAccountId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(evalFew.statusCode).toBe(200);
      expect(evalFew.json().data.status).toBe("INSUFFICIENT_DATA");
      expect(evalFew.json().data.score).toBeNull();

      // Health evaluation should NOT include Customer Experience penalty
      const healthBefore = await app.inject({
        method: "POST",
        url: `/api/v1/customer-health/evaluate/${testAccountId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(healthBefore.statusCode).toBe(200);
      expect(healthBefore.json().data.dimensionScores["Customer Experience"]).toBeUndefined();
    });

    it("computes valid NPS when >= 5 samples exist and factors validated signal into health", async () => {
      // Submit 4 more detractor scores (scores: existing 10 + 0, 2, 3, 4 => 1 promoter (20%) - 4 detractors (80%) = -60 NPS)
      for (const score of [0, 2, 3, 4]) {
        const sRes = await app.inject({
          method: "POST",
          url: `/api/v1/customer-surveys/${surveyDefId}/responses`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: {
            customerAccountId: testAccountId,
            primaryScore: score,
            freeTextFeedback: score <= 4 ? "Execution latency delays in workflows." : undefined,
          },
        });
        expect(sRes.statusCode).toBe(201);
      }

      const evalValid = await app.inject({
        method: "GET",
        url: `/api/v1/customer-experience/metrics/evaluate?metricType=NPS&customerAccountId=${testAccountId}&comparePrevious=true`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(evalValid.statusCode).toBe(200);
      const data = evalValid.json().data;
      expect(data.status).toBe("VALID");
      expect(data.sampleCount).toBe(5);
      expect(data.score).toBe(-60);
      expect(data.sourceCoverage.distinctAccountsCount).toBe(1);

      // Health evaluation now transparently incorporates validated NPS signal
      const healthAfter = await app.inject({
        method: "POST",
        url: `/api/v1/customer-health/evaluate/${testAccountId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(healthAfter.statusCode).toBe(200);
      expect(healthAfter.json().data.dimensionScores["Customer Experience"]).toBeDefined();
    });
  });

  describe("4. VoC Themes, Human Review Queue & Duplicate Issue Matching Lifecycle", () => {
    it("classifies feedback and records human review correction history", async () => {
      const clsRes = await app.inject({
        method: "POST",
        url: `/api/v1/customer-feedback/${feedbackId1}/classify`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { useAi: true },
      });
      expect(clsRes.statusCode).toBe(201);
      classificationId = clsRes.json().data.id;
      expect(clsRes.json().data.reviewStatus).toBe("PROPOSED");

      const revRes = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/classifications/${classificationId}/review`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          reviewStatus: "CORRECTED",
          correctedThemeName: "Integration Problems",
          correctedCategory: "INTEGRATION_QUALITY",
          correctionReason: "Root trigger is Salesforce webhook OAuth.",
        },
      });
      expect(revRes.statusCode).toBe(200);
      expect(revRes.json().data.reviewStatus).toBe("CORRECTED");
      expect(revRes.json().data.correctionHistory.length).toBe(1);
    });

    it("prevents duplicate issue creation and enforces lifecycle + reopening", async () => {
      const issueRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-experience/issues",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          customerAccountId: testAccountId,
          title: "Salesforce OAuth webhook token expiry breaking workflow sync",
          description: "Multiple webhook deliveries failed after token expiry.",
          category: "INTEGRATION_QUALITY",
          severity: "CRITICAL",
          priority: "URGENT",
          feedbackIds: [feedbackId1],
        },
      });
      expect(issueRes.statusCode).toBe(201);
      issueId = issueRes.json().data.id;

      // Creating near-duplicate open issue returns 409 Conflict
      const dupIssueRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-experience/issues",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          customerAccountId: testAccountId,
          title: "Salesforce OAuth webhook token expiry breaking workflow sync",
          description: "Duplicate report",
          category: "INTEGRATION_QUALITY",
          severity: "HIGH",
        },
      });
      expect(dupIssueRes.statusCode).toBe(409);

      // Lifecycle: OPEN -> TRIAGED -> IN_PROGRESS -> RESOLVED -> VERIFIED -> CLOSED -> OPEN (reopened)
      for (const transition of [
        { status: "TRIAGED" },
        { status: "IN_PROGRESS" },
        { status: "RESOLVED", resolutionSummary: "Deployed automatic OAuth token refresh jitter patch." },
        { status: "VERIFIED", resolutionSummary: "Confirmed 0 401 failures over 48h." },
        { status: "CLOSED" },
        { status: "OPEN", reopenReason: "Recurred during regional failover." },
      ]) {
        const up = await app.inject({
          method: "PATCH",
          url: `/api/v1/customer-experience/issues/${issueId}`,
          headers: { authorization: `Bearer ${ownerToken}` },
          payload: transition,
        });
        expect(up.statusCode).toBe(200);
      }
    });
  });

  describe("5. Closed-Loop Action Plans, Outcome Verification & Cross-Module Integration", () => {
    it("creates idempotent action plans with Phase 25 task sync, approval gate, and outcome verification", async () => {
      const idemKey = `ap-idem-${unique}`;
      const apRes1 = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/issues/${issueId}/actions`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          title: "Patch OAuth token refresh & notify Acme CSM",
          description: "Ensure OAuth tokens refresh proactively 5m before expiry.",
          priority: "URGENT",
          expectedOutcome: "Eliminate webhook 401 failures and recover NPS",
          milestones: [{ id: "m1", title: "Release hotfix v2.1", completed: false }],
          materializeTask: true,
          idempotencyKey: idemKey,
        },
      });
      expect(apRes1.statusCode).toBe(201);
      actionPlanId = apRes1.json().data.id;
      const taskId = apRes1.json().data.materializedTaskId;
      expect(taskId).toBeTruthy();

      // Retry with same idempotencyKey returns identical action plan & does NOT duplicate CustomerSuccessTask
      const apRes2 = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/issues/${issueId}/actions`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: {
          title: "Patch OAuth token refresh & notify Acme CSM",
          description: "Duplicate retry",
          idempotencyKey: idemKey,
        },
      });
      expect(apRes2.statusCode).toBe(201);
      expect(apRes2.json().data.id).toBe(actionPlanId);

      // MEMBER cannot approve action plan (403); OWNER can (200)
      const memApprove = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/actions/${actionPlanId}/approve`,
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { approvalStatus: "APPROVED" },
      });
      expect(memApprove.statusCode).toBe(403);

      const ownerApprove = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/actions/${actionPlanId}/approve`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { approvalStatus: "APPROVED" },
      });
      expect(ownerApprove.statusCode).toBe(200);

      // Complete action plan (syncs CustomerSuccessTask to RESOLVED)
      const compRes = await app.inject({
        method: "PATCH",
        url: `/api/v1/customer-experience/actions/${actionPlanId}`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {
          status: "COMPLETED",
          milestones: [{ id: "m1", title: "Release hotfix v2.1", completed: true }],
          completionEvidence: { commitHash: "abc1234" },
        },
      });
      expect(compRes.statusCode).toBe(200);
      const syncedTask = await prisma.customerSuccessTask.findUnique({ where: { id: taskId } });
      expect(syncedTask?.status).toBe("RESOLVED");

      // Verify Outcome compares pre/post windows & documents sample-size limitations honestly
      const verRes = await app.inject({
        method: "POST",
        url: `/api/v1/customer-experience/actions/${actionPlanId}/verify-outcome`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { metricType: "NPS", windowDays: 30, verificationNotes: "Post-fix verification check" },
      });
      expect(verRes.statusCode).toBe(200);
      expect(verRes.json().data.outcomeVerification).toBeDefined();
      expect(verRes.json().data.outcomeVerification.limitations.length).toBeGreaterThan(0);
    });

    it("surfaces experience signals in Customer 360, Renewal Risk, AI Proposals, Data Products, and Outbox Events", async () => {
      // 1. Customer 360 Integration
      const c360Res = await app.inject({
        method: "GET",
        url: `/api/v1/customers/${testAccountId}/360`,
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(c360Res.statusCode).toBe(200);
      const c360 = c360Res.json().data;
      expect(c360.customerExperience).toBeDefined();
      expect(c360.customerExperience.recentFeedback.length).toBeGreaterThan(0);
      expect(c360.customerExperience.openIssues.some((i: any) => i.id === issueId)).toBe(true);

      // Cross-tenant Customer 360 check rejected
      const crossC360 = await app.inject({
        method: "GET",
        url: `/api/v1/customers/${testAccountId}/360`,
        headers: { authorization: `Bearer ${tenantBToken}` },
      });
      expect(crossC360.statusCode).toBe(404);

      // 2. Renewal Risk Integration cites experience issue + negative NPS
      const rrRes = await app.inject({
        method: "POST",
        url: `/api/v1/customer-renewals/${renewalOppId}/evaluate-risk`,
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: {},
      });
      expect(rrRes.statusCode).toBe(200);
      const signals = rrRes.json().data.contributingSignals || [];
      expect(signals.some((s: any) => s.signalName === "UNRESOLVED_EXPERIENCE_ISSUES")).toBe(true);
      expect(signals.some((s: any) => s.signalName === "NEGATIVE_VALIDATED_NPS")).toBe(true);

      // 3. Governed AI Analysis Proposal
      const aiRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-experience/ai/analyze",
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { customerAccountId: testAccountId, analysisType: "THEME_SUMMARY", windowDays: 30 },
      });
      expect(aiRes.statusCode).toBe(200);
      expect(aiRes.json().data.isProposal).toBe(true);
      expect(aiRes.json().data.citations.issueIds).toContain(issueId);

      // 4. Data Product Sync
      const dpRes = await app.inject({
        method: "POST",
        url: "/api/v1/customer-experience/data-products/sync",
        headers: { authorization: `Bearer ${ownerToken}` },
      });
      expect(dpRes.statusCode).toBe(200);
      expect(dpRes.json().data.slug).toBe("customer-experience-intelligence");

      // 5. Outbox Events recorded cleanly without leaking raw PII text
      const outboxEvents = await prisma.transactionalOutboxEvent.findMany({
        where: { workspaceId, eventType: { startsWith: "experience." } },
      });
      expect(outboxEvents.length).toBeGreaterThanOrEqual(4);
      const serialized = JSON.stringify(outboxEvents);
      expect(serialized).not.toContain("sk_live_secret99");
      expect(serialized).not.toContain("555-867-5309");
    });
  });
});
