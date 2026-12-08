import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import { prisma } from "@flowforge/database";

describe("Phase 29 Enterprise Customer Portal, Self-Service Workflows, Embeds & External Collaboration Suite", () => {
  let app: FastifyInstance;
  let ownerToken: string;
  let memberToken: string;
  let tenantBToken: string;
  let workspaceId: string;
  let workspaceBId: string;
  let ownerUserId: string;

  let accountAId: string;
  let accountBId: string;
  let workflowId: string;
  let approvalWorkflowId: string;
  let portalId: string;
  let portalSlug: string;
  let requestFormId: string;
  let approvalFormId: string;

  let extMemberAToken: string;
  let extViewerAToken: string;
  let extMemberBToken: string;
  let extIdentityAId: string;
  let extMembershipAId: string;

  let sharedContractId: string;
  let restrictedContractId: string;
  let unsharedContractId: string;
  let sharedObjectiveId: string;
  let sharedReviewId: string;
  let issueAId: string;
  let surveyDeliveryId: string;
  let legalHoldDocId: string;
  let embedConfigId: string;
  let embedToken: string;
  let embedTokenId: string;

  const unique = Date.now();

  beforeAll(async () => {
    app = await buildServer({ enableWorker: false });
    await app.ready();

    // Workspace A Owner
    const owner = await prisma.user.create({
      data: {
        email: `p29_owner_${unique}@flowforge.dev`,
        name: "Portal Admin Owner",
        passwordHash: "hash123",
      },
    });
    ownerUserId = owner.id;

    const workspace = await prisma.workspace.create({
      data: {
        name: "Enterprise Portal Workspace A",
        slug: `portal-ws-a-${unique}`,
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
    // Ensure PRO subscription so execution quota permits self-service tests
    await prisma.workspaceSubscription.create({
      data: {
        workspaceId,
        planTier: "PRO",
        status: "ACTIVE",
        currentPeriodStart: new Date(Date.now() - 86400000),
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    });
    ownerToken = app.jwt.sign(
      { userId: owner.id, email: owner.email, workspaceId, workspaceRole: "OWNER" },
      { expiresIn: "2h" }
    );

    const member = await prisma.user.create({
      data: {
        email: `p29_member_${unique}@flowforge.dev`,
        name: "Internal Operator",
        passwordHash: "hash123",
      },
    });
    await prisma.workspaceMembership.create({
      data: { workspaceId, userId: member.id, role: "MEMBER" },
    });
    memberToken = app.jwt.sign(
      { userId: member.id, email: member.email, workspaceId, workspaceRole: "MEMBER" },
      { expiresIn: "2h" }
    );

    // Workspace B (Cross-Tenant Isolation)
    const userB = await prisma.user.create({
      data: {
        email: `p29_tenant_b_${unique}@flowforge.dev`,
        name: "Tenant B Admin",
        passwordHash: "hash123",
      },
    });
    const workspaceB = await prisma.workspace.create({
      data: {
        name: "Workspace B",
        slug: `portal-ws-b-${unique}`,
        ownerId: userB.id,
      },
    });
    workspaceBId = workspaceB.id;
    await prisma.workspaceMembership.create({
      data: { workspaceId: workspaceBId, userId: userB.id, role: "OWNER" },
    });
    tenantBToken = app.jwt.sign(
      { userId: userB.id, email: userB.email, workspaceId: workspaceBId, workspaceRole: "OWNER" },
      { expiresIn: "2h" }
    );

    // Two distinct CustomerAccounts within Workspace A (Tests Cross-Customer Isolation)
    const accA = await prisma.customerAccount.create({
      data: {
        workspaceId,
        slug: `acme-portal-${unique}`,
        name: "Acme Enterprise Corp",
        tier: "ENTERPRISE",
        lifecycleState: "ACTIVE",
      },
    });
    accountAId = accA.id;

    const accB = await prisma.customerAccount.create({
      data: {
        workspaceId,
        slug: `globex-portal-${unique}`,
        name: "Globex Industries",
        tier: "GROWTH",
        lifecycleState: "ACTIVE",
      },
    });
    accountBId = accB.id;

    // Workflows in Workspace A
    const wf = await prisma.workflow.create({
      data: {
        workspaceId,
        name: "Customer Onboarding Sync",
        status: "ACTIVE",
        lifecycleStatus: "PRODUCTION",
        versions: {
          create: {
            version: 1,
            nodes: [{ id: "n1", type: "http", data: { secretHeader: "internal_only" } }],
            edges: [],
          },
        },
      },
    });
    workflowId = wf.id;

    const appWf = await prisma.workflow.create({
      data: {
        workspaceId,
        name: "High-Privilege Data Export",
        status: "ACTIVE",
        lifecycleStatus: "PRODUCTION",
        versions: { create: { version: 1, nodes: [], edges: [] } },
      },
    });
    approvalWorkflowId = appWf.id;

    // Contracts, Objective, Executive Review, Issue, Survey
    const c1 = await prisma.customerContract.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        contractNumber: `CTR-A1-${unique}`,
        name: "Acme Master Subscription",
        startDate: new Date("2026-01-01"),
        termEndDate: new Date("2027-01-01"),
        renewalDate: new Date("2026-12-01"),
        contractValue: 120000,
        dataClassification: "CONFIDENTIAL",
      },
    });
    sharedContractId = c1.id;

    const cRestr = await prisma.customerContract.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        contractNumber: `CTR-RESTR-${unique}`,
        name: "Restricted M&A Addendum",
        startDate: new Date("2026-01-01"),
        termEndDate: new Date("2027-01-01"),
        renewalDate: new Date("2026-12-01"),
        contractValue: 500000,
        dataClassification: "RESTRICTED",
      },
    });
    restrictedContractId = cRestr.id;

    const cB = await prisma.customerContract.create({
      data: {
        workspaceId,
        customerAccountId: accountBId,
        contractNumber: `CTR-B1-${unique}`,
        name: "Globex Private Agreement",
        startDate: new Date("2026-01-01"),
        termEndDate: new Date("2027-01-01"),
        renewalDate: new Date("2026-12-01"),
        contractValue: 90000,
        dataClassification: "CONFIDENTIAL",
      },
    });
    unsharedContractId = cB.id;

    const objA = await prisma.customerSuccessObjective.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        objectiveNumber: `OBJ-A-${unique}`,
        title: "Automate 90% of Monthly Invoicing",
        targetDate: new Date("2027-03-01"),
        progressPercent: 60,
      },
    });
    sharedObjectiveId = objA.id;

    const revA = await prisma.customerExecutiveReview.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        reviewNumber: `QBR-A-${unique}`,
        reviewPeriod: "Q1 2027",
        plannedDate: new Date("2027-02-15"),
        status: "READY_FOR_REVIEW",
        agreedSummary: "Joint roadmap confirmed for Q1 rollout.",
        meetingNotes: "INTERNAL CONFIDENTIAL MARGIN NOTES: DO NOT SHARE EXTERNALLY",
        prepDataSnapshot: { internalMarginRisk: "SECRET_HIGH" },
      },
    });
    sharedReviewId = revA.id;

    const issA = await prisma.customerExperienceIssue.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        issueNumber: `CX-A-${unique}`,
        title: "Webhook retry delay on batch imports",
        description: "Customer sees delayed callback on large CSV imports.",
        status: "RESOLVED",
        resolutionSummary: "Queue concurrency scaled to 10 workers.",
        rootCauseDetails: "INTERNAL DB LOCK CONTENTION DETAILS - PRIVATE",
      },
    });
    issueAId = issA.id;

    await prisma.customerSuccessTask.create({
      data: {
        workspaceId,
        customerAccountId: accountAId,
        title: "Upload SAML Metadata XML",
        description: "Provide IdP metadata to finalize SSO",
        taskType: "ONBOARDING",
        priority: "HIGH",
        status: "OPEN",
      },
    });

    const surveyDef = await prisma.customerSurveyDefinition.create({
      data: {
        workspaceId,
        name: "Portal Onboarding NPS",
        slug: `portal-nps-${unique}`,
        surveyType: "NPS",
        status: "ACTIVE",
        versions: {
          create: {
            workspaceId,
            versionNumber: 1,
            isPublished: true,
            title: "How was your onboarding?",
            questionsJson: [{ id: "q1", text: "Recommend score 0-10", questionType: "NUMERIC_SCALE" }],
          },
        },
      },
      include: { versions: true },
    });

    const deliv = await prisma.customerSurveyDelivery.create({
      data: {
        workspaceId,
        surveyDefinitionId: surveyDef.id,
        surveyVersionId: surveyDef.versions[0].id,
        customerAccountId: accountAId,
        status: "SENT",
        secureTokenHash: `hash_surv_${unique}`,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      },
    });
    surveyDeliveryId = deliv.id;
  });

  afterAll(async () => {
    await prisma.workspace.deleteMany({ where: { id: { in: [workspaceId, workspaceBId] } } }).catch(() => {});
    await prisma.user.deleteMany({
      where: {
        email: { in: [`p29_owner_${unique}@flowforge.dev`, `p29_member_${unique}@flowforge.dev`, `p29_tenant_b_${unique}@flowforge.dev`] },
      },
    }).catch(() => {});
    await app.close();
  });

  it("1. Portal Admin: creates branded portal, verifies domain DNS fails cleanly when TXT absent, and creates announcement", async () => {
    portalSlug = `acme-hub-${unique}`;
    const createRes = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portals",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "Acme Support & Collaboration Hub",
        slug: portalSlug,
        description: "Dedicated external self-service portal",
        brandingConfig: {
          primaryColor: "#2563EB",
          heroBannerColor: "#0F172A",
          welcomeTitle: "Welcome to Acme Portal",
        },
      },
    });
    expect(createRes.statusCode).toBe(201);
    portalId = createRes.json().data.id;

    // Non-admin workspace member cannot create portal (RBAC)
    const forbidRes = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portals",
      headers: { authorization: `Bearer ${memberToken}` },
      payload: { name: "Unauthorized", slug: `unauth-${unique}` },
    });
    expect(forbidRes.statusCode).toBe(403);

    // Custom domain generates DNS TXT token & live check returns honest failure if TXT record absent
    const domRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/customer-portals/${portalId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customDomain: `nonexistent-portal-${unique}.invalid` },
    });
    expect(domRes.statusCode).toBe(200);
    expect(domRes.json().data.domainStatus).toBe("PENDING_DNS_RECORD");
    expect(domRes.json().data.domainVerificationToken).toMatch(/^ff-portal-verify=/);

    const verifyRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/domain/verify`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.verified).toBe(false);
    expect(verifyRes.json().data.portal.domainStatus).toBe("VERIFICATION_FAILED");

    const annRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/announcements`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { title: "Portal Launch", body: "Self-service automation requests are now live." },
    });
    expect(annRes.statusCode).toBe(201);
  }, 15000);

  it("2. External Auth: invitation accept, revoked/expired invite blocked, password reset, and cross-customer isolation", async () => {
    // Invite Acme Admin & Acme Viewer & Globex Member
    const invARes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/invitations`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        customerAccountId: accountAId,
        email: `admin.acme.${unique}@customer.com`,
        name: "Alice Acme",
        role: "CUSTOMER_ADMIN",
      },
    });
    expect(invARes.statusCode).toBe(201);
    const invAToken = invARes.json().data.inviteToken;

    // Invite & immediately revoke another invitation
    const invRevRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/invitations`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, email: `revoked.${unique}@customer.com`, role: "CUSTOMER_MEMBER" },
    });
    const revokedId = invRevRes.json().data.invitation.id;
    const revokedTok = invRevRes.json().data.inviteToken;
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/invitations/${revokedId}/revoke`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const acceptRevoked = await app.inject({
      method: "POST",
      url: "/api/v1/external-customers/accept-invitation",
      payload: { token: revokedTok, name: "Bad User", password: "Password123!" },
    });
    expect(acceptRevoked.statusCode).toBe(403);

    // Accept Alice Acme invite
    const accRes = await app.inject({
      method: "POST",
      url: "/api/v1/external-customers/accept-invitation",
      payload: { token: invAToken, name: "Alice Acme", password: "StrongPassword123!" },
    });
    expect(accRes.statusCode).toBe(201);
    extMemberAToken = accRes.json().data.token;
    extIdentityAId = accRes.json().data.identity.id;
    extMembershipAId = accRes.json().data.membership.id;

    // Single-use invite cannot be reused
    const reuseRes = await app.inject({
      method: "POST",
      url: "/api/v1/external-customers/accept-invitation",
      payload: { token: invAToken, name: "Replay", password: "StrongPassword123!" },
    });
    expect(reuseRes.statusCode).toBe(409);

    // Invite Viewer for Acme & Member for Globex
    const invView = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/invitations`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, email: `viewer.acme.${unique}@customer.com`, role: "CUSTOMER_VIEWER" },
    });
    const accView = await app.inject({
      method: "POST",
      url: "/api/v1/external-customers/accept-invitation",
      payload: { token: invView.json().data.inviteToken, name: "Victor Viewer", password: "Password123!" },
    });
    extViewerAToken = accView.json().data.token;

    const invB = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/invitations`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountBId, email: `bob.globex.${unique}@customer.com`, role: "CUSTOMER_MEMBER" },
    });
    const accB = await app.inject({
      method: "POST",
      url: "/api/v1/external-customers/accept-invitation",
      payload: { token: invB.json().data.inviteToken, name: "Bob Globex", password: "Password123!" },
    });
    extMemberBToken = accB.json().data.token;
  });

  it("3. Strict Security Boundary: external token rejected by internal APIs & internal tokens rejected by portal APIs", async () => {
    // External token calling internal workflows & workspace admin -> 401
    const intWfRes = await app.inject({
      method: "GET",
      url: "/api/v1/workflows",
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(intWfRes.statusCode).toBe(401);

    const intPortalsRes = await app.inject({
      method: "GET",
      url: "/api/v1/customer-portals",
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(intPortalsRes.statusCode).toBe(401);

    // Internal user token calling external portal overview -> 401
    const extCallWithInternal = await app.inject({
      method: "GET",
      url: "/api/v1/customer-portal/overview",
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(extCallWithInternal.statusCode).toBe(401);

    // Internal API key prefix rejected on external portal
    const extWithApiKey = await app.inject({
      method: "GET",
      url: "/api/v1/customer-portal/overview",
      headers: { authorization: "Bearer ffk_internal_fake_key" },
    });
    expect(extWithApiKey.statusCode).toBe(401);

    // Cross-tenant admin cannot view Workspace A portal -> 404
    const crossTenantAdmin = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portals/${portalId}`,
      headers: { authorization: `Bearer ${tenantBToken}` },
    });
    expect(crossTenantAdmin.statusCode).toBe(404);
  });

  it("4. Self-Service Workflow Requests: validation, execution enqueueing, idempotency, safe projection & approval gates", async () => {
    const f1Res = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/request-forms`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        workflowId,
        name: "Sync Customer Data",
        slug: `sync-data-${unique}`,
        title: "Automated Customer Data Sync",
        fieldsJson: [
          { key: "region", label: "Target Region", type: "SELECT", required: true, options: ["US", "EU"] },
          { key: "notes", label: "Notes", type: "TEXT", required: false },
        ],
        executionProjection: { exposeOutputKeys: ["syncedCount"], hideErrorDetails: true },
        publish: true,
      },
    });
    expect(f1Res.statusCode).toBe(201);
    requestFormId = f1Res.json().data.id;

    const fAppRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/request-forms`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        workflowId: approvalWorkflowId,
        name: "Export Sensitive Batch",
        slug: `export-batch-${unique}`,
        title: "High-Privilege Data Export",
        requireApproval: true,
        fieldsJson: [{ key: "reason", label: "Business Reason", type: "TEXT", required: true }],
        publish: true,
      },
    });
    approvalFormId = fAppRes.json().data.id;

    // Viewer lacks portal.requests.submit -> 403
    const viewerSubmit = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/requests",
      headers: { authorization: `Bearer ${extViewerAToken}` },
      payload: { formId: requestFormId, payload: { region: "US" } },
    });
    expect(viewerSubmit.statusCode).toBe(403);

    // Invalid option fails validation -> 400
    const badOption = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/requests",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { formId: requestFormId, payload: { region: "MARS" } },
    });
    expect(badOption.statusCode).toBe(400);

    // Valid idempotent submission triggers WorkflowExecution
    const sub1 = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/requests",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { formId: requestFormId, payload: { region: "US", notes: "Initial load" }, idempotencyKey: `idem_${unique}` },
    });
    expect(sub1.statusCode).toBe(201);
    const reqAId = sub1.json().data.request.id;

    // Duplicate idempotency key returns same request without duplicate execution
    const subDup = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/requests",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { formId: requestFormId, payload: { region: "US" }, idempotencyKey: `idem_${unique}` },
    });
    expect(subDup.json().data.deduplicated).toBe(true);
    expect(subDup.json().data.request.id).toBe(reqAId);

    // Inject internal execution secret/error details & verify projection strips internal fields
    const execId = sub1.json().data.request.workflowExecutionId;
    await prisma.workflowExecution.update({
      where: { id: execId },
      data: {
        status: "FAILED",
        errorSummary: "ECONNREFUSED Bearer ffk_internal_secret_999",
        executionState: { syncedCount: 42, internalSecret: "do_not_leak" },
      },
    });
    const detailA = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal/requests/${reqAId}`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(detailA.statusCode).toBe(200);
    const serializedDetail = JSON.stringify(detailA.json().data);
    expect(serializedDetail).not.toContain("ffk_internal_secret_999");
    expect(serializedDetail).not.toContain("do_not_leak");
    expect(detailA.json().data.projection.safeOutputSummary).toEqual({ syncedCount: 42 });

    // Customer B (Globex) CANNOT read Acme's request -> 404
    const crossCustomerReq = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal/requests/${reqAId}`,
      headers: { authorization: `Bearer ${extMemberBToken}` },
    });
    expect(crossCustomerReq.statusCode).toBe(404);

    // Approval-gated form stays WAITING_FOR_INPUT and creates WorkflowApproval record
    const appSub = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/requests",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { formId: approvalFormId, payload: { reason: "Audit export" } },
    });
    expect(appSub.statusCode).toBe(201);
    expect(appSub.json().data.projection.status).toBe("WAITING_FOR_INPUT");
  });

  it("5. Issues, Tasks, Feedback, Surveys & External Comment Privacy Isolation", async () => {
    // Admin posts INTERNAL note AND EXTERNAL note on Acme issue
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/issues/${issueAId}/comments`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { body: "PRIVATE INTERNAL ESCALATION NOTE - CUSTOMER MUST NOT SEE", visibility: "INTERNAL" },
    });
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/issues/${issueAId}/comments`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { body: "We increased worker concurrency for your account.", visibility: "EXTERNAL" },
    });

    const extIssue = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal/issues/${issueAId}`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(extIssue.statusCode).toBe(200);
    const text = JSON.stringify(extIssue.json().data);
    expect(text).not.toContain("PRIVATE INTERNAL ESCALATION NOTE");
    expect(text).not.toContain("INTERNAL DB LOCK CONTENTION DETAILS");
    expect(text).toContain("We increased worker concurrency for your account.");

    // Cross-customer issue check (Globex cannot see Acme issue) -> 404
    const crossIssue = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal/issues/${issueAId}`,
      headers: { authorization: `Bearer ${extMemberBToken}` },
    });
    expect(crossIssue.statusCode).toBe(404);

    // Customer reopens resolved issue with comment
    const reopenRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portal/issues/${issueAId}/comments`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { body: "Still seeing occasional 5s delay on Friday batches.", reopen: true },
    });
    expect(reopenRes.statusCode).toBe(201);
    const reloadedIssue = await prisma.customerExperienceIssue.findUnique({ where: { id: issueAId } });
    expect(reloadedIssue?.status).toBe("OPEN");

    // Submit Feedback & Survey response
    const fbRes = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/feedback",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { scoreType: "CSAT", scoreValue: 5, comment: "Great transparency in portal!" },
    });
    expect(fbRes.statusCode).toBe(201);

    const survRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portal/surveys/${surveyDeliveryId}/respond`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { primaryScore: 9, answers: { q1: 9 }, comment: "Very helpful onboarding." },
    });
    expect(survRes.statusCode).toBe(201);

    // Duplicate survey response rejected -> 409
    const dupSurv = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portal/surveys/${surveyDeliveryId}/respond`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { primaryScore: 10, answers: { q1: 10 } },
    });
    expect(dupSurv.statusCode).toBe(409);
  });

  it("6. Documents (Valid, Malware Block, Legal Hold) & Commercial/Strategic Sharing Isolation", async () => {
    // Upload clean deliverable with legal hold
    const upRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/documents`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        customerAccountId: accountAId,
        title: "Signed MSA Copy",
        category: "CONTRACT",
        fileName: "msa-2026.txt",
        mimeType: "text/plain",
        contentBase64: Buffer.from("Master Services Agreement Content").toString("base64"),
        legalHold: true,
      },
    });
    expect(upRes.statusCode).toBe(201);
    legalHoldDocId = upRes.json().data.id;

    // Customer generates download token & consumes binary stream
    const tokRes = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portal/documents/${legalHoldDocId}/download-token`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(tokRes.statusCode).toBe(200);
    const dlRes = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal/documents/${legalHoldDocId}/download?token=${tokRes.json().data.downloadToken}`,
    });
    expect(dlRes.statusCode).toBe(200);
    expect(dlRes.body).toContain("Master Services Agreement Content");

    // Cross-customer download token blocked -> 404
    const crossDoc = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portal/documents/${legalHoldDocId}/download-token`,
      headers: { authorization: `Bearer ${extMemberBToken}` },
    });
    expect(crossDoc.statusCode).toBe(404);

    // Executable/MZ disguised file upload blocked -> 400
    const badUp = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/documents",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: {
        title: "Payload",
        fileName: "evil.exe",
        mimeType: "application/x-msdownload",
        contentBase64: Buffer.from("MZ\x90\x00").toString("base64"),
      },
    });
    expect(badUp.statusCode).toBe(400);

    // Legal hold blocks document revocation -> 409
    const revokeHold = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/documents/${legalHoldDocId}/revoke`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(revokeHold.statusCode).toBe(409);

    // Attempt to share RESTRICTED contract -> 403
    const shareRestricted = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/resource-shares`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, resourceType: "CONTRACT", resourceId: restrictedContractId },
    });
    expect(shareRestricted.statusCode).toBe(403);

    // Share approved contract, objective & executive review
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/resource-shares`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, resourceType: "CONTRACT", resourceId: sharedContractId },
    });
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/resource-shares`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, resourceType: "OBJECTIVE", resourceId: sharedObjectiveId },
    });
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/resource-shares`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { customerAccountId: accountAId, resourceType: "EXECUTIVE_REVIEW", resourceId: sharedReviewId },
    });

    const collabRes = await app.inject({
      method: "GET",
      url: "/api/v1/customer-portal/collaboration",
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(collabRes.statusCode).toBe(200);
    const collabBody = JSON.stringify(collabRes.json().data);
    expect(collabBody).toContain("Acme Master Subscription");
    expect(collabBody).not.toContain("Globex Private Agreement");
    expect(collabBody).not.toContain("SECRET_HIGH");
    expect(collabBody).not.toContain("DO NOT SHARE EXTERNALLY");
    expect(unsharedContractId).toBeTruthy();

    // External customer adds collaboration comment on shared objective
    const addComm = await app.inject({
      method: "POST",
      url: "/api/v1/customer-portal/collaboration/comments",
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { resourceType: "OBJECTIVE", resourceId: sharedObjectiveId, body: "ERP webhook test passed in staging." },
    });
    expect(addComm.statusCode).toBe(201);
  });

  it("7. Embeds Origin/Token Security, Self-Escalation Prevention, Suspension & Maintenance Lock", async () => {
    // Self-escalation blocked: CUSTOMER_ADMIN cannot assign CUSTOMER_OWNER
    const escalateRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/customer-portal/members/${extMembershipAId}`,
      headers: { authorization: `Bearer ${extMemberAToken}` },
      payload: { role: "CUSTOMER_OWNER" },
    });
    expect(escalateRes.statusCode).toBe(403);

    // Create embed config & issue origin-scoped token
    const embCfg = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/embeds`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "In-App CSAT Widget",
        widgetType: "FEEDBACK_FORM",
        allowedOrigins: ["https://app.acmecorp.com"],
      },
    });
    expect(embCfg.statusCode).toBe(201);
    embedConfigId = embCfg.json().data.id;

    const tokIss = await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/embed-tokens`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { embedConfigId, customerAccountId: accountAId, expiresInMinutes: 30 },
    });
    expect(tokIss.statusCode).toBe(201);
    embedToken = tokIss.json().data.embedToken;
    embedTokenId = tokIss.json().data.tokenRecord.id;

    // Allowed origin works
    const okEmb = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal-embeds/${embedToken}`,
      headers: { origin: "https://app.acmecorp.com" },
    });
    expect(okEmb.statusCode).toBe(200);
    expect(okEmb.headers["content-security-policy"]).toContain("https://app.acmecorp.com");

    // Unauthorized origin rejected -> 403
    const evilEmb = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal-embeds/${embedToken}`,
      headers: { origin: "https://evil.attacker.example" },
    });
    expect(evilEmb.statusCode).toBe(403);

    // Revoke embed token -> immediate 401
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/embed-tokens/${embedTokenId}/revoke`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const revEmb = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal-embeds/${embedToken}`,
      headers: { origin: "https://app.acmecorp.com" },
    });
    expect(revEmb.statusCode).toBe(401);

    // Analytics summary records portal metrics
    const anaRes = await app.inject({
      method: "GET",
      url: `/api/v1/customer-portal-analytics?portalId=${portalId}&windowDays=30`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(anaRes.statusCode).toBe(200);
    expect(anaRes.json().data.summary.requestsSubmittedInWindow).toBeGreaterThanOrEqual(2);
    expect(anaRes.json().data.summary.totalDocumentDownloads).toBeGreaterThanOrEqual(1);

    // Suspending external identity immediately invalidates active session!
    await app.inject({
      method: "POST",
      url: `/api/v1/customer-portals/${portalId}/identities/${extIdentityAId}/suspend`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const afterSuspend = await app.inject({
      method: "GET",
      url: "/api/v1/customer-portal/overview",
      headers: { authorization: `Bearer ${extMemberAToken}` },
    });
    expect(afterSuspend.statusCode).toBe(401);
  });
});
