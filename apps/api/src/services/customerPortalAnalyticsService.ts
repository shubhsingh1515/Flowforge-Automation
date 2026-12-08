import { prisma } from "@flowforge/database";

export const customerPortalAnalyticsService = {
  async recordEvent(input: {
    workspaceId: string;
    portalId: string;
    customerAccountId?: string | null;
    identityId?: string | null;
    eventType: string;
    resourceType?: string;
    resourceId?: string;
    metadata?: Record<string, any>;
  }) {
    try {
      return await prisma.customerPortalAnalyticsEvent.create({
        data: {
          workspaceId: input.workspaceId,
          portalId: input.portalId,
          customerAccountId: input.customerAccountId || null,
          identityId: input.identityId || null,
          eventType: input.eventType,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          metadata: input.metadata || {},
        },
      });
    } catch {
      return null;
    }
  },

  async getAnalyticsSummary(workspaceId: string, portalId?: string, windowDays = 30) {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const whereBase: any = {
      workspaceId,
      ...(portalId ? { portalId } : {}),
    };

    const [
      events,
      activeMembersCount,
      requestsCount,
      requestsByStatus,
      documentsCount,
      totalDownloadsAgg,
      feedbackCount,
      embedTokensActive,
    ] = await Promise.all([
      prisma.customerPortalAnalyticsEvent.findMany({
        where: { ...whereBase, occurredAt: { gte: since } },
        select: {
          eventType: true,
          customerAccountId: true,
          identityId: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: "asc" },
      }),
      prisma.externalCustomerMembership.count({
        where: { ...whereBase, status: "ACTIVE" },
      }),
      prisma.customerWorkflowRequest.count({
        where: { ...whereBase, submittedAt: { gte: since } },
      }),
      prisma.customerWorkflowRequest.groupBy({
        by: ["status"],
        where: whereBase,
        _count: { _all: true },
      }),
      prisma.customerPortalDocument.count({
        where: { ...whereBase, revokedAt: null },
      }),
      prisma.customerPortalDocument.aggregate({
        where: whereBase,
        _sum: { downloadCount: true },
      }),
      prisma.customerFeedbackRecord.count({
        where: {
          workspaceId,
          source: "CUSTOMER_PORTAL",
          submissionTimestamp: { gte: since },
        },
      }),
      prisma.customerEmbedToken.count({
        where: { ...whereBase, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);

    const eventBreakdown: Record<string, number> = {};
    const activeAccountsSet = new Set<string>();
    const activeIdentitiesSet = new Set<string>();
    const byDay: Record<string, { date: string; logins: number; requests: number; views: number; downloads: number }> = {};

    for (const ev of events) {
      eventBreakdown[ev.eventType] = (eventBreakdown[ev.eventType] || 0) + 1;
      if (ev.customerAccountId) activeAccountsSet.add(ev.customerAccountId);
      if (ev.identityId) activeIdentitiesSet.add(ev.identityId);

      const dayKey = ev.occurredAt.toISOString().slice(0, 10);
      if (!byDay[dayKey]) {
        byDay[dayKey] = { date: dayKey, logins: 0, requests: 0, views: 0, downloads: 0 };
      }
      if (ev.eventType === "LOGIN_SUCCESS") byDay[dayKey].logins += 1;
      if (ev.eventType === "REQUEST_SUBMITTED") byDay[dayKey].requests += 1;
      if (ev.eventType === "PORTAL_VIEW") byDay[dayKey].views += 1;
      if (ev.eventType === "DOCUMENT_DOWNLOADED") byDay[dayKey].downloads += 1;
    }

    return {
      windowDays,
      summary: {
        activeExternalMembers: activeMembersCount,
        activeCustomerAccountsInWindow: activeAccountsSet.size,
        activeExternalUsersInWindow: activeIdentitiesSet.size,
        requestsSubmittedInWindow: requestsCount,
        documentsAvailable: documentsCount,
        totalDocumentDownloads: totalDownloadsAgg._sum.downloadCount || 0,
        portalFeedbackSubmittedInWindow: feedbackCount,
        activeEmbedTokens: embedTokensActive,
      },
      eventBreakdown,
      requestsByStatus: requestsByStatus.map((r) => ({
        status: r.status,
        count: r._count._all,
      })),
      dailyTrend: Object.values(byDay),
    };
  },
};
