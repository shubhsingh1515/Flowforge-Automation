import crypto from "crypto";
import { prisma } from "@flowforge/database";
import { customerPortalPermissionService } from "./customerPortalPermissionService.js";
import { customerRequestService } from "./customerRequestService.js";
import { customerPortalAnalyticsService } from "./customerPortalAnalyticsService.js";
import { auditLogService } from "./auditLog.js";
import { notificationService } from "./notifications.js";

export const customerPortalCollaborationService = {
  async getDashboardOverview(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    identityId: string
  ) {
    const portal = await prisma.customerPortal.findFirst({
      where: { id: portalId, workspaceId },
    });
    if (!portal) throw Object.assign(new Error("Portal not found"), { statusCode: 404 });

    const [
      requests,
      tasks,
      issues,
      documentsCount,
      unreadNotifications,
      announcements,
      pendingSurveysCount,
      sharedObjectivesCount,
      recentNotifications,
    ] = await Promise.all([
      customerRequestService.listCustomerRequests(workspaceId, portalId, customerAccountId),
      prisma.customerSuccessTask.findMany({
        where: { workspaceId, customerAccountId },
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        take: 10,
      }),
      prisma.customerExperienceIssue.findMany({
        where: { workspaceId, customerAccountId },
        select: {
          id: true,
          issueNumber: true,
          title: true,
          category: true,
          severity: true,
          priority: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 10,
      }),
      prisma.customerPortalDocument.count({
        where: {
          workspaceId,
          customerAccountId,
          revokedAt: null,
          OR: [{ portalId }, { portalId: null }],
        },
      }),
      prisma.customerPortalNotification.count({
        where: { workspaceId, portalId, customerAccountId, read: false },
      }),
      prisma.customerPortalAnnouncement.findMany({
        where: {
          workspaceId,
          portalId,
          isPublished: true,
          OR: [{ customerAccountId: null }, { customerAccountId }],
        },
        orderBy: { publishedAt: "desc" },
        take: 5,
      }),
      prisma.customerSurveyDelivery.count({
        where: {
          workspaceId,
          customerAccountId,
          status: { in: ["SENT", "DELIVERED", "OPENED"] },
          expiresAt: { gt: new Date() },
          revokedAt: null,
        },
      }),
      prisma.customerPortalResourceShare.count({
        where: {
          workspaceId,
          portalId,
          customerAccountId,
          resourceType: { in: ["OBJECTIVE", "INITIATIVE"] },
          isActive: true,
          revokedAt: null,
        },
      }),
      prisma.customerPortalNotification.findMany({
        where: { workspaceId, portalId, customerAccountId },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const r of requests) {
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    }

    const openRequests = requests.filter((r) => !["SUCCEEDED", "FAILED", "CANCELLED"].includes(r.status)).length;
    const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;

    await customerPortalAnalyticsService.recordEvent({
      workspaceId,
      portalId,
      customerAccountId,
      identityId,
      eventType: "PORTAL_VIEW",
      resourceType: "DASHBOARD",
    });

    return {
      portal: {
        id: portal.id,
        slug: portal.slug,
        name: portal.name,
        brandingConfig: portal.brandingConfig,
        navigationConfig: portal.navigationConfig,
        visibilityConfig: portal.visibilityConfig,
        defaultLocale: portal.defaultLocale,
        defaultTimezone: portal.defaultTimezone,
      },
      kpis: {
        totalRequests: requests.length,
        openRequests,
        openIssues: issues.filter((i) => !["RESOLVED", "VERIFIED", "CLOSED", "WONT_FIX"].includes(i.status)).length,
        pendingTasks: tasks.filter((t) => t.status !== "COMPLETED").length,
        completedTasks,
        totalTasks: tasks.length,
        documentsCount,
        pendingSurveysCount,
        sharedObjectivesCount,
        unreadNotifications,
      },
      requestStatusDistribution: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      recentRequests: requests.slice(0, 6),
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        taskType: t.taskType,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueAt,
        completedAt: t.resolvedAt,
      })),
      recentIssues: issues.slice(0, 6),
      announcements,
      recentActivity: recentNotifications,
    };
  },

  async listTasks(workspaceId: string, customerAccountId: string) {
    const rows = await prisma.customerSuccessTask.findMany({
      where: { workspaceId, customerAccountId },
      orderBy: [{ status: "asc" }, { dueAt: "asc" }],
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      taskType: t.taskType,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueAt,
      completedAt: t.resolvedAt,
      resolutionNotes: t.resolutionNotes,
    }));
  },

  async completeTask(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    taskId: string,
    identityName: string,
    resolutionNotes?: string
  ) {
    const task = await prisma.customerSuccessTask.findFirst({
      where: { id: taskId, workspaceId, customerAccountId },
    });
    if (!task) {
      throw Object.assign(new Error("Customer task not found"), { statusCode: 404 });
    }

    const updated = await prisma.customerSuccessTask.update({
      where: { id: task.id },
      data: {
        status: "COMPLETED",
        resolvedAt: new Date(),
        resolutionNotes: resolutionNotes || `Completed via Customer Portal by ${identityName}`,
      },
    });

    await notificationService.createNotification({
      workspaceId,
      type: "CUSTOMER_PORTAL",
      category: "success",
      title: `Customer completed task: ${task.title}`,
      message: `${identityName} marked task "${task.title}" completed from the Customer Portal.`,
      link: `/customers`,
    });

    return {
      id: updated.id,
      title: updated.title,
      status: updated.status,
      completedAt: updated.resolvedAt,
      resolutionNotes: updated.resolutionNotes,
    };
  },

  // ==========================================
  // ISSUES & EXTERNAL COMMENT SEPARATION
  // ==========================================

  async listIssues(
    workspaceId: string,
    customerAccountId: string,
    filters?: { status?: string; category?: string; priority?: string; search?: string }
  ) {
    const where: any = {
      workspaceId,
      customerAccountId,
      ...(filters?.status && filters.status !== "ALL" ? { status: filters.status } : {}),
      ...(filters?.category && filters.category !== "ALL" ? { category: filters.category } : {}),
      ...(filters?.priority && filters.priority !== "ALL" ? { priority: filters.priority } : {}),
    };
    if (filters?.search) {
      where.OR = [
        { title: { contains: filters.search, mode: "insensitive" } },
        { issueNumber: { contains: filters.search, mode: "insensitive" } },
      ];
    }

    const issues = await prisma.customerExperienceIssue.findMany({
      where,
      select: {
        id: true,
        issueNumber: true,
        title: true,
        description: true,
        category: true,
        severity: true,
        priority: true,
        status: true,
        resolutionSummary: true,
        targetDate: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            portalComments: { where: { visibility: "EXTERNAL" } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    return issues;
  },

  async getIssueDetail(workspaceId: string, customerAccountId: string, issueId: string) {
    const issue = await prisma.customerExperienceIssue.findFirst({
      where: { id: issueId, workspaceId, customerAccountId },
      select: {
        id: true,
        issueNumber: true,
        title: true,
        description: true,
        category: true,
        severity: true,
        priority: true,
        status: true,
        resolutionSummary: true,
        targetDate: true,
        createdAt: true,
        updatedAt: true,
        // STRICT BOUNDARY: Only include EXTERNAL comments! Internal notes & action plans excluded.
        portalComments: {
          where: { visibility: "EXTERNAL" },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!issue) {
      throw Object.assign(new Error("Customer issue not found"), { statusCode: 404 });
    }
    return issue;
  },

  async createPortalIssue(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      identityId: string;
      name: string;
    },
    input: { title: string; description: string; category?: string; priority?: string; severity?: string }
  ) {
    const issueNumber = `CX-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const issue = await prisma.customerExperienceIssue.create({
      data: {
        workspaceId: context.workspaceId,
        customerAccountId: context.customerAccountId,
        issueNumber,
        title: input.title,
        description: input.description,
        category: input.category || "PRODUCT_USABILITY",
        priority: input.priority || "MEDIUM",
        severity: input.severity || "MEDIUM",
        status: "OPEN",
      },
      select: {
        id: true,
        issueNumber: true,
        title: true,
        description: true,
        category: true,
        severity: true,
        priority: true,
        status: true,
        createdAt: true,
      },
    });

    await prisma.customerPortalIssueComment.create({
      data: {
        workspaceId: context.workspaceId,
        issueId: issue.id,
        portalId: context.portalId,
        visibility: "EXTERNAL",
        authorType: "EXTERNAL_CUSTOMER",
        authorId: context.identityId,
        authorName: context.name,
        body: input.description,
      },
    });

    await notificationService.createNotification({
      workspaceId: context.workspaceId,
      type: "CUSTOMER_PORTAL",
      category: "warning",
      title: `New Customer Portal Issue ${issueNumber}`,
      message: `${context.name} reported "${input.title}"`,
      link: `/customer-experience`,
    });

    return issue;
  },

  async addExternalIssueComment(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      identityId: string;
      name: string;
    },
    issueId: string,
    input: { body: string; reopen?: boolean }
  ) {
    const issue = await prisma.customerExperienceIssue.findFirst({
      where: { id: issueId, workspaceId: context.workspaceId, customerAccountId: context.customerAccountId },
    });
    if (!issue) {
      throw Object.assign(new Error("Customer issue not found"), { statusCode: 404 });
    }

    const comment = await prisma.customerPortalIssueComment.create({
      data: {
        workspaceId: context.workspaceId,
        issueId: issue.id,
        portalId: context.portalId,
        visibility: "EXTERNAL",
        authorType: "EXTERNAL_CUSTOMER",
        authorId: context.identityId,
        authorName: context.name,
        body: input.body,
        isReopenNote: Boolean(input.reopen),
      },
    });

    if (input.reopen && ["RESOLVED", "VERIFIED", "CLOSED"].includes(issue.status)) {
      await prisma.customerExperienceIssue.update({
        where: { id: issue.id },
        data: { status: "OPEN" },
      });
    }

    await customerPortalAnalyticsService.recordEvent({
      workspaceId: context.workspaceId,
      portalId: context.portalId,
      customerAccountId: context.customerAccountId,
      identityId: context.identityId,
      eventType: "ISSUE_COMMENTED",
      resourceType: "CustomerExperienceIssue",
      resourceId: issue.id,
    });

    return comment;
  },

  async addInternalIssueComment(
    workspaceId: string,
    issueId: string,
    actorUserId: string,
    actorName: string,
    input: { body: string; visibility: "EXTERNAL" | "INTERNAL"; portalId?: string }
  ) {
    const issue = await prisma.customerExperienceIssue.findFirst({
      where: { id: issueId, workspaceId },
    });
    if (!issue) throw Object.assign(new Error("Issue not found"), { statusCode: 404 });

    return prisma.customerPortalIssueComment.create({
      data: {
        workspaceId,
        issueId: issue.id,
        portalId: input.portalId || null,
        visibility: input.visibility,
        authorType: "INTERNAL_USER",
        authorId: actorUserId,
        authorName: actorName,
        body: input.body,
      },
    });
  },

  async listAllIssueCommentsAdmin(workspaceId: string, issueId: string) {
    return prisma.customerPortalIssueComment.findMany({
      where: { workspaceId, issueId },
      orderBy: { createdAt: "asc" },
    });
  },

  // ==========================================
  // FEEDBACK & SURVEYS (PORTAL SCOPED)
  // ==========================================

  async getFeedbackAndSurveys(workspaceId: string, portalId: string, customerAccountId: string) {
    const portal = await prisma.customerPortal.findFirst({ where: { id: portalId, workspaceId } });
    const vis = (portal?.visibilityConfig as Record<string, any>) || {};
    const minSample = Number(vis.minFeedbackAggregateSample || 3);

    const [myFeedback, deliveries, workspaceNpsCount, workspaceNpsRows] = await Promise.all([
      prisma.customerFeedbackRecord.findMany({
        where: { workspaceId, customerAccountId },
        select: {
          id: true,
          feedbackNumber: true,
          source: true,
          category: true,
          feedbackType: true,
          rating: true,
          rawText: true,
          sentiment: true,
          status: true,
          submissionTimestamp: true,
        },
        orderBy: { submissionTimestamp: "desc" },
        take: 25,
      }),
      prisma.customerSurveyDelivery.findMany({
        where: {
          workspaceId,
          customerAccountId,
          revokedAt: null,
          status: { notIn: ["REVOKED", "EXPIRED"] },
        },
        include: {
          surveyDefinition: { select: { id: true, name: true, surveyType: true, description: true } },
          surveyVersion: { select: { id: true, title: true, introText: true, thankYouText: true, questionsJson: true } },
        },
        orderBy: { sentAt: "desc" },
      }),
      prisma.customerFeedbackRecord.count({
        where: { workspaceId, feedbackType: "NPS_COMMENT", rating: { not: null } },
      }),
      prisma.customerFeedbackRecord.findMany({
        where: { workspaceId, feedbackType: "NPS_COMMENT", rating: { not: null } },
        select: { rating: true },
        take: 200,
      }),
    ]);

    let aggregateBenchmark: { available: boolean; sampleSize: number; npsScore?: number; message?: string } = {
      available: false,
      sampleSize: workspaceNpsCount,
      message: `Aggregate benchmarks unlock when at least ${minSample} verified responses are collected.`,
    };

    if (workspaceNpsCount >= minSample && workspaceNpsRows.length > 0) {
      let promoters = 0;
      let detractors = 0;
      for (const r of workspaceNpsRows) {
        const s = Number(r.rating);
        if (s >= 9) promoters += 1;
        else if (s <= 6) detractors += 1;
      }
      const nps = Math.round(((promoters - detractors) / workspaceNpsRows.length) * 100);
      aggregateBenchmark = {
        available: true,
        sampleSize: workspaceNpsRows.length,
        npsScore: nps,
      };
    }

    return {
      feedbackRecords: myFeedback.map((f) => ({
        id: f.id,
        feedbackNumber: f.feedbackNumber,
        source: f.source,
        category: f.category,
        feedbackType: f.feedbackType,
        scoreValue: f.rating,
        comment: f.rawText,
        sentiment: f.sentiment,
        status: f.status,
        submittedAt: f.submissionTimestamp,
      })),
      surveyDeliveries: deliveries.map((d) => ({
        id: d.id,
        status: d.status,
        sentAt: d.sentAt,
        expiresAt: d.expiresAt,
        respondedAt: d.respondedAt,
        surveyName: d.surveyDefinition.name,
        surveyType: d.surveyDefinition.surveyType,
        version: d.surveyVersion,
      })),
      aggregateBenchmark,
    };
  },

  async submitPortalFeedback(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      identityId: string;
      email: string;
      name: string;
    },
    input: {
      scoreType?: "NPS" | "CSAT" | "CES" | "NONE";
      scoreValue?: number;
      title?: string;
      comment: string;
      feedbackType?: string;
      workflowRequestId?: string;
    }
  ) {
    const scoreType = input.scoreType || "CSAT";
    const scaleMax = scoreType === "NPS" ? 10 : scoreType === "CES" ? 7 : 5;
    let sentiment = "NEUTRAL";
    if (typeof input.scoreValue === "number") {
      const ratio = input.scoreValue / scaleMax;
      sentiment = ratio >= 0.75 ? "POSITIVE" : ratio <= 0.4 ? "NEGATIVE" : "NEUTRAL";
    }

    const mappedFeedbackType =
      input.feedbackType ||
      (scoreType === "NPS"
        ? "NPS_COMMENT"
        : scoreType === "CES"
        ? "CES_COMMENT"
        : scoreType === "CSAT"
        ? "CSAT_COMMENT"
        : "UNSOLICITED_FEEDBACK");

    const feedbackNumber = `FB-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const record = await prisma.customerFeedbackRecord.create({
      data: {
        workspaceId: context.workspaceId,
        customerAccountId: context.customerAccountId,
        feedbackNumber,
        source: "CUSTOMER_PORTAL",
        sourceSystem: "customer_portal",
        category: "PRODUCT_USABILITY",
        feedbackType: mappedFeedbackType,
        rawText: input.title ? `${input.title}: ${input.comment}` : input.comment,
        sentiment,
        rating: input.scoreValue ?? null,
        status: "RECEIVED",
        consentContext: {
          submittedVia: "CUSTOMER_PORTAL",
          portalId: context.portalId,
          submittedByExternalIdentityId: context.identityId,
          submittedByEmail: context.email,
        },
      },
      select: {
        id: true,
        feedbackNumber: true,
        source: true,
        feedbackType: true,
        rating: true,
        rawText: true,
        sentiment: true,
        submissionTimestamp: true,
      },
    });

    await customerPortalAnalyticsService.recordEvent({
      workspaceId: context.workspaceId,
      portalId: context.portalId,
      customerAccountId: context.customerAccountId,
      identityId: context.identityId,
      eventType: "FEEDBACK_SUBMITTED",
      resourceType: "CustomerFeedbackRecord",
      resourceId: record.id,
    });

    return {
      id: record.id,
      feedbackNumber: record.feedbackNumber,
      source: record.source,
      feedbackType: record.feedbackType,
      scoreValue: record.rating,
      comment: record.rawText,
      sentiment: record.sentiment,
      submittedAt: record.submissionTimestamp,
    };
  },

  async submitSurveyResponse(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      identityId: string;
      email: string;
    },
    deliveryId: string,
    input: {
      answers: Record<string, any>;
      primaryScore?: number;
      comment?: string;
    }
  ) {
    const delivery = await prisma.customerSurveyDelivery.findFirst({
      where: {
        id: deliveryId,
        workspaceId: context.workspaceId,
        customerAccountId: context.customerAccountId,
      },
      include: { surveyDefinition: true, surveyVersion: true },
    });

    if (!delivery || delivery.revokedAt) {
      throw Object.assign(new Error("Survey delivery not found or revoked"), { statusCode: 404 });
    }
    if (delivery.expiresAt < new Date()) {
      throw Object.assign(new Error("Survey invitation has expired"), { statusCode: 410 });
    }
    if (!delivery.allowMultipleResponses && delivery.responseCount > 0) {
      throw Object.assign(new Error("Survey response has already been submitted"), { statusCode: 409 });
    }

    const scoreType =
      delivery.surveyDefinition.surveyType === "NPS"
        ? "NPS"
        : delivery.surveyDefinition.surveyType === "CES"
        ? "CES"
        : "CSAT";

    const scoreClass =
      typeof input.primaryScore === "number"
        ? scoreType === "NPS"
          ? input.primaryScore >= 9
            ? "PROMOTER"
            : input.primaryScore <= 6
            ? "DETRACTOR"
            : "PASSIVE"
          : input.primaryScore >= 4
          ? "SATISFIED"
          : "DISSATISFIED"
        : null;

    const feedbackNumber = `FB-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const result = await prisma.$transaction(async (tx) => {
      const resp = await tx.customerSurveyResponse.create({
        data: {
          workspaceId: context.workspaceId,
          surveyDefinitionId: delivery.surveyDefinitionId,
          surveyVersionId: delivery.surveyVersionId,
          surveyDeliveryId: delivery.id,
          customerAccountId: context.customerAccountId,
          contactId: delivery.contactId,
          answersJson: input.answers,
          primaryScore: input.primaryScore ?? null,
          scoreClassification: scoreClass,
          freeTextFeedback: input.comment || null,
          isVerified: true,
        },
      });

      await tx.customerSurveyDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "RESPONDED",
          respondedAt: new Date(),
          responseCount: { increment: 1 },
        },
      });

      await tx.customerFeedbackRecord.create({
        data: {
          workspaceId: context.workspaceId,
          customerAccountId: context.customerAccountId,
          feedbackNumber,
          source: "SURVEY",
          sourceSystem: "customer_portal",
          category: "SUPPORT_EXPERIENCE",
          feedbackType: scoreType === "NPS" ? "NPS_COMMENT" : scoreType === "CES" ? "CES_COMMENT" : "CSAT_COMMENT",
          rawText: input.comment || JSON.stringify(input.answers),
          rating: input.primaryScore ?? null,
          sentiment:
            typeof input.primaryScore === "number"
              ? input.primaryScore >= (scoreType === "NPS" ? 9 : 4)
                ? "POSITIVE"
                : input.primaryScore <= (scoreType === "NPS" ? 6 : 2)
                ? "NEGATIVE"
                : "NEUTRAL"
              : "NEUTRAL",
          status: "RECEIVED",
          surveyResponseId: resp.id,
          consentContext: { surveyResponseId: resp.id, portalId: context.portalId, identityId: context.identityId },
        },
      });

      return resp;
    });

    await customerPortalAnalyticsService.recordEvent({
      workspaceId: context.workspaceId,
      portalId: context.portalId,
      customerAccountId: context.customerAccountId,
      identityId: context.identityId,
      eventType: "SURVEY_SUBMITTED",
      resourceType: "CustomerSurveyResponse",
      resourceId: result.id,
    });

    return result;
  },

  // ==========================================
  // STRATEGIC & COMMERCIAL SHARING (STRICT PROJECTIONS)
  // ==========================================

  async listSharedCommercialAndStrategic(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    permissions: string[]
  ) {
    const now = new Date();
    const shares = await prisma.customerPortalResourceShare.findMany({
      where: {
        workspaceId,
        portalId,
        customerAccountId,
        isActive: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });

    const contractIds = shares.filter((s) => s.resourceType === "CONTRACT").map((s) => s.resourceId);
    const objectiveIds = shares.filter((s) => s.resourceType === "OBJECTIVE").map((s) => s.resourceId);
    const initiativeIds = shares.filter((s) => s.resourceType === "INITIATIVE").map((s) => s.resourceId);
    const reviewIds = shares.filter((s) => s.resourceType === "EXECUTIVE_REVIEW").map((s) => s.resourceId);

    const [contracts, objectives, initiatives, reviews, comments] = await Promise.all([
      permissions.includes("portal.contracts.view") && contractIds.length > 0
        ? prisma.customerContract.findMany({
            where: {
              id: { in: contractIds },
              workspaceId,
              customerAccountId,
              dataClassification: { not: "RESTRICTED" },
            },
            // STRICT PROJECTION: No internal riskEvaluations, margins, or expansion probabilities
            select: {
              id: true,
              contractNumber: true,
              name: true,
              status: true,
              startDate: true,
              termEndDate: true,
              renewalDate: true,
              contractValue: true,
              currency: true,
              contractType: true,
              renewalType: true,
              autoRenew: true,
              noticePeriodDays: true,
            },
          })
        : [],
      permissions.includes("portal.objectives.view") && objectiveIds.length > 0
        ? prisma.customerSuccessObjective.findMany({
            where: { id: { in: objectiveIds }, workspaceId, customerAccountId },
            select: {
              id: true,
              objectiveNumber: true,
              title: true,
              description: true,
              status: true,
              category: true,
              targetDate: true,
              achievedAt: true,
              successCriteria: true,
              targetValue: true,
              currentValue: true,
              unit: true,
              progressPercent: true,
            },
          })
        : [],
      permissions.includes("portal.objectives.view") && initiativeIds.length > 0
        ? prisma.customerStrategicInitiative.findMany({
            where: { id: { in: initiativeIds }, workspaceId, customerAccountId },
            select: {
              id: true,
              initiativeNumber: true,
              title: true,
              description: true,
              status: true,
              targetCompletionDate: true,
              completedAt: true,
              milestones: {
                select: { id: true, title: true, targetDate: true, completedAt: true, status: true },
              },
            },
          })
        : [],
      permissions.includes("portal.reviews.view") && reviewIds.length > 0
        ? prisma.customerExecutiveReview.findMany({
            where: { id: { in: reviewIds }, workspaceId, customerAccountId },
            // STRICT PROJECTION: Exclude internal prepDataSnapshot & internal meetingNotes
            select: {
              id: true,
              reviewNumber: true,
              reviewPeriod: true,
              plannedDate: true,
              conductedDate: true,
              status: true,
              agreedSummary: true,
              nextReviewDate: true,
              commitments: {
                select: { id: true, title: true, description: true, dueDate: true, status: true },
              },
            },
          })
        : [],
      prisma.customerStrategicCollaborationComment.findMany({
        where: {
          workspaceId,
          portalId,
          customerAccountId,
          visibility: "EXTERNAL",
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    return {
      contracts,
      objectives: objectives.map((o) => ({
        ...o,
        comments: comments.filter((c) => c.resourceType === "OBJECTIVE" && c.resourceId === o.id),
      })),
      initiatives: initiatives.map((i) => ({
        ...i,
        comments: comments.filter((c) => c.resourceType === "INITIATIVE" && c.resourceId === i.id),
      })),
      executiveReviews: reviews.map((r) => ({
        ...r,
        comments: comments.filter((c) => c.resourceType === "EXECUTIVE_REVIEW" && c.resourceId === r.id),
      })),
    };
  },

  async addCollaborationComment(
    context: {
      workspaceId: string;
      portalId: string;
      customerAccountId: string;
      identityId: string;
      name: string;
    },
    input: {
      resourceType: "OBJECTIVE" | "INITIATIVE" | "EXECUTIVE_REVIEW";
      resourceId: string;
      body: string;
      evidenceUrl?: string;
    }
  ) {
    const share = await customerPortalPermissionService.getActiveShare(
      context.workspaceId,
      context.portalId,
      context.customerAccountId,
      input.resourceType,
      input.resourceId
    );
    if (!share || !share.externalNotesAllowed) {
      throw Object.assign(
        new Error("Resource is not shared with this account or external collaboration comments are disabled."),
        { statusCode: 403 }
      );
    }

    const comment = await prisma.customerStrategicCollaborationComment.create({
      data: {
        workspaceId: context.workspaceId,
        portalId: context.portalId,
        customerAccountId: context.customerAccountId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        visibility: "EXTERNAL",
        authorType: "EXTERNAL_CUSTOMER",
        authorId: context.identityId,
        authorName: context.name,
        body: input.body,
        evidenceUrl: input.evidenceUrl || null,
      },
    });

    await auditLogService.recordEvent({
      workspaceId: context.workspaceId,
      action: "PORTAL_STRATEGIC_COMMENT_ADDED",
      entityType: "CustomerStrategicCollaborationComment",
      entityId: comment.id,
      metadata: {
        portalId: context.portalId,
        customerAccountId: context.customerAccountId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
      },
    });

    return comment;
  },

  async listNotifications(workspaceId: string, portalId: string, customerAccountId: string) {
    const [items, unreadCount] = await Promise.all([
      prisma.customerPortalNotification.findMany({
        where: { workspaceId, portalId, customerAccountId },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.customerPortalNotification.count({
        where: { workspaceId, portalId, customerAccountId, read: false },
      }),
    ]);
    return { notifications: items, unreadCount };
  },

  async markNotificationRead(
    workspaceId: string,
    portalId: string,
    customerAccountId: string,
    notificationId: string
  ) {
    return prisma.customerPortalNotification.updateMany({
      where: { id: notificationId, workspaceId, portalId, customerAccountId },
      data: { read: true, readAt: new Date() },
    });
  },
};
