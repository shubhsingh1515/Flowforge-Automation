import { prisma } from "@flowforge/database";
import { AiExperienceAnalysisInput } from "@flowforge/shared";
import { getAiProvider } from "./ai/provider.js";
import { entitlementService } from "./entitlements.js";
import { auditLogService } from "./auditLog.js";
import { customerExperienceMetricsService } from "./customerExperienceMetricsService.js";
import { HttpError } from "./dataIntelligenceErrors.js";

export class CustomerExperienceAiService {
  /**
   * Generates a cited, reviewable AI proposal summarizing customer feedback, metric shifts,
   * root causes, or suggested corrective actions. Never modifies authoritative records or contacts customers.
   */
  public async generateExperienceAnalysis(
    workspaceId: string,
    input: AiExperienceAnalysisInput,
    actorUserId?: string
  ) {
    const quota = await entitlementService.canExecuteAiRequest(workspaceId);
    if (!quota.allowed) {
      throw new HttpError(429, quota.reason || "Monthly AI automation quota exceeded.");
    }

    const since = new Date();
    since.setDate(since.getDate() - input.windowDays);

    const feedbackWhere: any = {
      workspaceId,
      submissionTimestamp: { gte: since },
      linkedDuplicateOfId: null,
    };
    const issueWhere: any = { workspaceId };
    if (input.customerAccountId) {
      feedbackWhere.customerAccountId = input.customerAccountId;
      issueWhere.customerAccountId = input.customerAccountId;
    }

    const [feedbackRecords, openIssues, npsEval, csatEval, cesEval] = await Promise.all([
      prisma.customerFeedbackRecord.findMany({
        where: feedbackWhere,
        orderBy: { submissionTimestamp: "desc" },
        take: 25,
        select: {
          id: true,
          feedbackNumber: true,
          source: true,
          category: true,
          sentiment: true,
          redactedText: true,
          submissionTimestamp: true,
        },
      }),
      prisma.customerExperienceIssue.findMany({
        where: { ...issueWhere, status: { notIn: ["CLOSED", "WONT_FIX"] } },
        take: 10,
        select: { id: true, issueNumber: true, title: true, severity: true, status: true },
      }),
      customerExperienceMetricsService.evaluateMetrics(workspaceId, {
        metricType: "NPS",
        evaluationWindow: "LAST_30_DAYS",
        customerAccountId: input.customerAccountId,
        comparePrevious: true,
      }),
      customerExperienceMetricsService.evaluateMetrics(workspaceId, {
        metricType: "CSAT",
        evaluationWindow: "LAST_30_DAYS",
        customerAccountId: input.customerAccountId,
        comparePrevious: true,
      }),
      customerExperienceMetricsService.evaluateMetrics(workspaceId, {
        metricType: "CES",
        evaluationWindow: "LAST_30_DAYS",
        customerAccountId: input.customerAccountId,
        comparePrevious: true,
      }),
    ]);

    const citedFeedbackIds = feedbackRecords.map((f) => f.id);
    const citedIssueIds = openIssues.map((i) => i.id);

    // Deterministic grounded synthesis backed by AI provider if configured
    const provider = getAiProvider();
    let providerSummary: any = null;
    try {
      const resp = await provider.generateStructured<any>({
        systemPrompt: "Summarize FlowForge customer experience evidence strictly without fabricating facts.",
        userPrompt: JSON.stringify({
          analysisType: input.analysisType,
          feedbackCount: feedbackRecords.length,
          nps: { score: npsEval.score, status: npsEval.status, sampleCount: npsEval.sampleCount },
          csat: { score: csatEval.score, status: csatEval.status, sampleCount: csatEval.sampleCount },
          openIssuesCount: openIssues.length,
        }),
      });
      providerSummary = resp.data;
    } catch (_err) {
      // Deterministic grounded fallback always available
    }

    await entitlementService.recordAiUsage(workspaceId, `cx_${input.analysisType.toLowerCase()}`);

    const limitations: string[] = [];
    if (feedbackRecords.length === 0) {
      limitations.push("No redacted feedback records available in the selected time window.");
    }
    if (npsEval.status !== "VALID") {
      limitations.push(`NPS status is ${npsEval.status} (${npsEval.sampleCount} samples; minimum 5 required).`);
    }
    if (csatEval.status !== "VALID") {
      limitations.push(`CSAT status is ${csatEval.status} (${csatEval.sampleCount} samples; minimum 5 required).`);
    }

    const negativeCount = feedbackRecords.filter((f) => f.sentiment === "NEGATIVE").length;
    const topCategories = Object.entries(
      feedbackRecords.reduce((acc: Record<string, number>, f) => {
        acc[f.category] = (acc[f.category] || 0) + 1;
        return acc;
      }, {})
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([cat, count]) => `${cat} (${count})`);

    const findings: string[] = [
      `Analyzed ${feedbackRecords.length} redacted feedback item(s) and ${openIssues.length} open experience issue(s) over the past ${input.windowDays} days.`,
    ];
    if (topCategories.length > 0) {
      findings.push(`Most frequent feedback categories: ${topCategories.join(", ")}.`);
    }
    if (negativeCount > 0) {
      findings.push(`${negativeCount} feedback record(s) carry NEGATIVE sentiment evidence requiring triage.`);
    }
    if (openIssues.length > 0) {
      findings.push(
        `Active experience issues cited: ${openIssues.map((i) => `${i.issueNumber} (${i.severity})`).join(", ")}.`
      );
    }

    const proposedActions = openIssues.slice(0, 3).map((issue) => ({
      targetIssueId: issue.id,
      targetIssueNumber: issue.issueNumber,
      suggestedAction: `Review root cause and commit a closed-loop action plan for '${issue.title}'.`,
      requiresHumanApproval: true,
    }));

    if (proposedActions.length === 0 && negativeCount > 0) {
      proposedActions.push({
        targetIssueId: null as any,
        targetIssueNumber: "NEW_ISSUE_CANDIDATE",
        suggestedAction: "Triage negative feedback items and link recurring friction to an experience issue.",
        requiresHumanApproval: true,
      });
    }

    const proposal = {
      isProposal: true,
      reviewStatus: "PENDING_REVIEW",
      analysisType: input.analysisType,
      modelUsed: provider.name,
      generatedAt: new Date().toISOString(),
      disclaimer:
        "AI-generated proposal grounded in cited repository records. Review and approve before taking customer or commercial action.",
      findings,
      metricSummary: {
        nps: { status: npsEval.status, score: npsEval.score, sampleCount: npsEval.sampleCount },
        csat: { status: csatEval.status, score: csatEval.score, sampleCount: csatEval.sampleCount },
        ces: { status: cesEval.status, score: cesEval.score, sampleCount: cesEval.sampleCount },
      },
      proposedActions,
      citations: {
        feedbackIds: citedFeedbackIds,
        feedbackNumbers: feedbackRecords.map((f) => f.feedbackNumber),
        issueIds: citedIssueIds,
        issueNumbers: openIssues.map((i) => i.issueNumber),
      },
      limitations,
      rawProviderHint: typeof providerSummary?.summary === "string" ? providerSummary.summary : undefined,
    };

    await auditLogService.recordEvent({
      workspaceId,
      actorUserId,
      action: "EXPERIENCE_AI_ANALYSIS_GENERATED",
      entityType: "CustomerExperienceAiProposal",
      entityId: input.customerAccountId || workspaceId,
      metadata: {
        analysisType: input.analysisType,
        citedFeedbackCount: citedFeedbackIds.length,
        citedIssuesCount: citedIssueIds.length,
      },
    });

    return proposal;
  }
}

export const customerExperienceAiService = new CustomerExperienceAiService();
