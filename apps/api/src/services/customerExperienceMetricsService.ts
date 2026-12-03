import { prisma } from "@flowforge/database";
import { ExperienceMetricQuery } from "@flowforge/shared";
import { customerExperienceEventService } from "./customerExperienceEventService.js";

export const MINIMUM_EXPERIENCE_SAMPLE_SIZE = 5;

export class CustomerExperienceMetricsService {
  /**
   * Resolves date bounds for the requested evaluation window or custom range.
   */
  public getWindowDates(query: Partial<ExperienceMetricQuery>): { startDate: Date; endDate: Date } {
    if (query.evaluationWindow === "CUSTOM" && query.startDate && query.endDate) {
      return {
        startDate: new Date(query.startDate),
        endDate: new Date(query.endDate),
      };
    }

    const endDate = query.endDate ? new Date(query.endDate) : new Date();
    const startDate = new Date(endDate.getTime());

    if (query.evaluationWindow === "LAST_30_DAYS") {
      startDate.setDate(endDate.getDate() - 30);
    } else if (query.evaluationWindow === "LAST_90_DAYS") {
      startDate.setDate(endDate.getDate() - 90);
    } else {
      startDate.setFullYear(endDate.getFullYear() - 5);
    }

    return { startDate, endDate };
  }

  /**
   * Pure deterministic calculation function — exported for clean unit testing without DB dependencies.
   */
  public computeMetricFromResponses(
    metricType: string,
    responses: Array<{ primaryScore: number | null }>
  ): {
    status: "NO_DATA" | "INSUFFICIENT_DATA" | "VALID";
    sampleCount: number;
    score: number | null;
    breakdown: Record<string, any>;
  } {
    const validScores = responses
      .map((r) => r.primaryScore)
      .filter((s): s is number => s !== null && s !== undefined && Number.isFinite(s));

    const sampleCount = validScores.length;

    if (sampleCount === 0) {
      return {
        status: "NO_DATA",
        sampleCount: 0,
        score: null,
        breakdown: {
          reason: "No eligible scored responses recorded in evaluation window.",
          sampleCount: 0,
          minRequired: MINIMUM_EXPERIENCE_SAMPLE_SIZE,
        },
      };
    }

    if (sampleCount < MINIMUM_EXPERIENCE_SAMPLE_SIZE) {
      return {
        status: "INSUFFICIENT_DATA",
        sampleCount,
        score: null,
        breakdown: {
          reason: `Sample size (${sampleCount}) is below minimum statistical threshold (${MINIMUM_EXPERIENCE_SAMPLE_SIZE}).`,
          sampleCount,
          minRequired: MINIMUM_EXPERIENCE_SAMPLE_SIZE,
        },
      };
    }

    if (metricType === "NPS") {
      let promoters = 0;
      let passives = 0;
      let detractors = 0;

      for (const score of validScores) {
        if (score >= 9) promoters++;
        else if (score >= 7) passives++;
        else detractors++;
      }

      const promoterPct = (promoters / sampleCount) * 100;
      const detractorPct = (detractors / sampleCount) * 100;
      const nps = Math.round(promoterPct - detractorPct);

      return {
        status: "VALID",
        sampleCount,
        score: nps,
        breakdown: {
          promoters,
          passives,
          detractors,
          promoterPct: Math.round(promoterPct * 10) / 10,
          detractorPct: Math.round(detractorPct * 10) / 10,
          passivePct: Math.round(((passives / sampleCount) * 100) * 10) / 10,
          totalResponses: sampleCount,
        },
      };
    }

    if (metricType === "CSAT") {
      let satisfied = 0;
      let neutral = 0;
      let dissatisfied = 0;
      let sum = 0;

      for (const score of validScores) {
        sum += score;
        if (score >= 4) satisfied++;
        else if (score === 3) neutral++;
        else dissatisfied++;
      }

      const satisfactionRate = Math.round((satisfied / sampleCount) * 100);
      return {
        status: "VALID",
        sampleCount,
        score: satisfactionRate,
        breakdown: {
          satisfied,
          neutral,
          dissatisfied,
          satisfactionRate,
          averageScore: Math.round((sum / sampleCount) * 100) / 100,
          totalResponses: sampleCount,
        },
      };
    }

    if (metricType === "CES") {
      let lowEffortCount = 0;
      let sum = 0;
      const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0 };

      for (const score of validScores) {
        sum += score;
        if (score >= 5) lowEffortCount++;
        const bucket = String(Math.min(7, Math.max(1, Math.round(score))));
        distribution[bucket] = (distribution[bucket] || 0) + 1;
      }

      const avg = Math.round((sum / sampleCount) * 10) / 10;
      return {
        status: "VALID",
        sampleCount,
        score: avg,
        breakdown: {
          averageRating: avg,
          lowEffortCount,
          lowEffortPct: Math.round((lowEffortCount / sampleCount) * 100),
          distribution,
          totalResponses: sampleCount,
        },
      };
    }

    return {
      status: "VALID",
      sampleCount,
      score: sampleCount,
      breakdown: { totalResponses: sampleCount },
    };
  }

  private async fetchResponsesInWindow(
    workspaceId: string,
    metricType: string,
    startDate: Date,
    endDate: Date,
    customerAccountId?: string
  ) {
    const where: any = {
      workspaceId,
      submittedAt: { gte: startDate, lte: endDate },
    };

    if (customerAccountId) where.customerAccountId = customerAccountId;
    if (metricType === "NPS") where.surveyDefinition = { surveyType: "NPS" };
    else if (metricType === "CSAT") where.surveyDefinition = { surveyType: "CSAT" };
    else if (metricType === "CES") where.surveyDefinition = { surveyType: "CES" };

    return prisma.customerSurveyResponse.findMany({
      where,
      select: {
        id: true,
        primaryScore: true,
        scoreClassification: true,
        customerAccountId: true,
        surveyDefinitionId: true,
        submittedAt: true,
      },
    });
  }

  /**
   * Deterministically calculates customer experience metrics, persists an audit snapshot,
   * records data lineage, and optionally computes delta vs. prior equivalent period.
   */
  public async evaluateMetrics(
    workspaceId: string,
    query: ExperienceMetricQuery,
    options?: { skipAuditPersist?: boolean }
  ) {
    const { startDate, endDate } = this.getWindowDates(query);
    const responses = await this.fetchResponsesInWindow(
      workspaceId,
      query.metricType,
      startDate,
      endDate,
      query.customerAccountId
    );

    const computed = this.computeMetricFromResponses(query.metricType, responses);

    const distinctAccountsCount = new Set(responses.map((r) => r.customerAccountId)).size;
    const distinctSurveysCount = new Set(responses.map((r) => r.surveyDefinitionId)).size;
    const totalWorkspaceAccounts = await prisma.customerAccount.count({ where: { workspaceId } });

    const sourceCoverage = {
      distinctAccountsCount,
      totalWorkspaceAccounts,
      accountCoveragePct:
        totalWorkspaceAccounts > 0 ? Math.round((distinctAccountsCount / totalWorkspaceAccounts) * 100) : 0,
      distinctSurveysCount,
    };

    let comparison: Record<string, any> | undefined;
    if (query.comparePrevious) {
      const spanMs = Math.max(24 * 60 * 60 * 1000, endDate.getTime() - startDate.getTime());
      const prevEndDate = new Date(startDate.getTime());
      const prevStartDate = new Date(startDate.getTime() - spanMs);
      const prevResponses = await this.fetchResponsesInWindow(
        workspaceId,
        query.metricType,
        prevStartDate,
        prevEndDate,
        query.customerAccountId
      );
      const prevComputed = this.computeMetricFromResponses(query.metricType, prevResponses);

      comparison = {
        previousStartDate: prevStartDate,
        previousEndDate: prevEndDate,
        previousStatus: prevComputed.status,
        previousScore: prevComputed.score,
        previousSampleCount: prevComputed.sampleCount,
        delta:
          computed.score !== null && prevComputed.score !== null
            ? Math.round((computed.score - prevComputed.score) * 10) / 10
            : null,
      };
    }

    if (!options?.skipAuditPersist) {
      await prisma.customerExperienceMetricEvaluation.create({
        data: {
          workspaceId,
          metricType: query.metricType,
          evaluationWindow: query.evaluationWindow,
          startDate,
          endDate,
          sampleCount: computed.sampleCount,
          score: computed.score,
          status: computed.status,
          breakdownJson: computed.breakdown,
          sourceCoverage,
          customerAccountId: query.customerAccountId,
        },
      });

      await customerExperienceEventService.recordMetricLineage(
        workspaceId,
        query.metricType,
        query.customerAccountId
      );

      await customerExperienceEventService.publishEvent(workspaceId, "ExperienceMetricEvaluated", {
        metricType: query.metricType,
        evaluationWindow: query.evaluationWindow,
        status: computed.status,
        sampleCount: computed.sampleCount,
        score: computed.score,
        customerAccountId: query.customerAccountId || null,
      });
    }

    return {
      metricType: query.metricType,
      evaluationWindow: query.evaluationWindow,
      status: computed.status,
      sampleCount: computed.sampleCount,
      score: computed.score,
      breakdown: computed.breakdown,
      sourceCoverage,
      comparison,
      startDate,
      endDate,
    };
  }

  public async getHistory(workspaceId: string, metricType?: string, customerAccountId?: string) {
    const where: any = { workspaceId };
    if (metricType) where.metricType = metricType;
    if (customerAccountId) where.customerAccountId = customerAccountId;

    return prisma.customerExperienceMetricEvaluation.findMany({
      where,
      orderBy: { evaluatedAt: "desc" },
      take: 30,
    });
  }
}

export const customerExperienceMetricsService = new CustomerExperienceMetricsService();
