import { describe, it, expect } from "vitest";
import { CustomerExperienceMetricsService, MINIMUM_EXPERIENCE_SAMPLE_SIZE } from "../src/services/customerExperienceMetricsService.js";
import { VoiceOfCustomerService } from "../src/services/voiceOfCustomerService.js";
import { CustomerFeedbackService } from "../src/services/customerFeedbackService.js";
import { computeIssueTitleSimilarity } from "../src/services/customerExperienceIssueService.js";
import { ALLOWED_FEEDBACK_TRANSITIONS, ALLOWED_ISSUE_TRANSITIONS } from "@flowforge/shared";

describe("Phase 28 Unit Tests: Deterministic Metrics, VoC Classification, Issue Matching & Lifecycles", () => {
  const metricsService = new CustomerExperienceMetricsService();
  const vocService = new VoiceOfCustomerService();
  const feedbackService = new CustomerFeedbackService();

  it("handles NO_DATA and INSUFFICIENT_DATA thresholds (< 5 samples) deterministically", () => {
    const noData = metricsService.computeMetricFromResponses("NPS", []);
    expect(noData.status).toBe("NO_DATA");
    expect(noData.score).toBeNull();
    expect(noData.sampleCount).toBe(0);

    const few = metricsService.computeMetricFromResponses("NPS", [
      { primaryScore: 10 },
      { primaryScore: 9 },
      { primaryScore: 8 },
      { primaryScore: 2 },
    ]);
    expect(few.status).toBe("INSUFFICIENT_DATA");
    expect(few.score).toBeNull();
    expect(few.sampleCount).toBe(4);
    expect(few.breakdown.minRequired).toBe(MINIMUM_EXPERIENCE_SAMPLE_SIZE);
  });

  it("calculates NPS deterministically (Promoters% - Detractors%)", () => {
    // 3 Promoters (10, 9, 9) = 60%, 1 Passive (7) = 20%, 1 Detractor (4) = 20% => NPS = +40
    const res = metricsService.computeMetricFromResponses("NPS", [
      { primaryScore: 10 },
      { primaryScore: 9 },
      { primaryScore: 9 },
      { primaryScore: 7 },
      { primaryScore: 4 },
    ]);
    expect(res.status).toBe("VALID");
    expect(res.sampleCount).toBe(5);
    expect(res.score).toBe(40);
    expect(res.breakdown.promoters).toBe(3);
    expect(res.breakdown.passives).toBe(1);
    expect(res.breakdown.detractors).toBe(1);
    expect(res.breakdown.promoterPct).toBe(60);
    expect(res.breakdown.detractorPct).toBe(20);
  });

  it("calculates CSAT satisfaction percentage and average score deterministically", () => {
    // 4 positive (4, 5, 5, 4), 1 neutral (3), 1 dissatisfied (1) => 4/6 = 67%
    const res = metricsService.computeMetricFromResponses("CSAT", [
      { primaryScore: 4 },
      { primaryScore: 5 },
      { primaryScore: 5 },
      { primaryScore: 4 },
      { primaryScore: 3 },
      { primaryScore: 1 },
    ]);
    expect(res.status).toBe("VALID");
    expect(res.sampleCount).toBe(6);
    expect(res.score).toBe(67);
    expect(res.breakdown.satisfied).toBe(4);
    expect(res.breakdown.neutral).toBe(1);
    expect(res.breakdown.dissatisfied).toBe(1);
    expect(res.breakdown.averageScore).toBeCloseTo(3.67, 2);
  });

  it("calculates CES average and 1..7 distribution deterministically", () => {
    const res = metricsService.computeMetricFromResponses("CES", [
      { primaryScore: 6 },
      { primaryScore: 7 },
      { primaryScore: 5 },
      { primaryScore: 2 },
      { primaryScore: 5 },
    ]);
    expect(res.status).toBe("VALID");
    expect(res.score).toBe(5);
    expect(res.breakdown.lowEffortCount).toBe(4);
    expect(res.breakdown.distribution["7"]).toBe(1);
    expect(res.breakdown.distribution["6"]).toBe(1);
    expect(res.breakdown.distribution["5"]).toBe(2);
    expect(res.breakdown.distribution["2"]).toBe(1);
  });

  it("resolves metric window date bounds accurately", () => {
    const custom = metricsService.getWindowDates({
      evaluationWindow: "CUSTOM",
      startDate: "2026-01-01T00:00:00.000Z",
      endDate: "2026-02-01T00:00:00.000Z",
    });
    expect(custom.startDate.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(custom.endDate.toISOString()).toBe("2026-02-01T00:00:00.000Z");

    const w30 = metricsService.getWindowDates({ evaluationWindow: "LAST_30_DAYS" });
    const diffDays = Math.round((w30.endDate.getTime() - w30.startDate.getTime()) / (1000 * 60 * 60 * 24));
    expect(diffDays).toBeGreaterThanOrEqual(29);
    expect(diffDays).toBeLessThanOrEqual(31);
  });

  it("classifies feedback text deterministically across themes and falls back cleanly", () => {
    const rel = vocService.classifyTextDeterministically("Workflow execution crashed with a timeout error.");
    expect(rel.themeName).toBe("Workflow Reliability");
    expect(rel.sentiment).toBe("NEGATIVE");

    const intg = vocService.classifyTextDeterministically("Salesforce connector webhook sync failed repeatedly.");
    expect(intg.themeName).toBe("Integration Problems");
    expect(intg.sentiment).toBe("NEGATIVE");

    const sec = vocService.classifyTextDeterministically("Missing SSO SCIM permission configuration for team.");
    expect(sec.themeName).toBe("Security Concerns");

    const fallback = vocService.classifyTextDeterministically("Completely neutral general note.");
    expect(fallback.themeName).toBe("Other");
    expect(fallback.sentiment).toBe("NEUTRAL");
  });

  it("redacts PII and secret tokens from feedback text", () => {
    const res = feedbackService.redactFeedback(
      "Contact john.doe@acme.com or 555-123-4567 using sk_live_abc123456 or Bearer secretTok123."
    );
    expect(res.hasPii).toBe(true);
    expect(res.redactedText).not.toContain("john.doe@acme.com");
    expect(res.redactedText).not.toContain("555-123-4567");
    expect(res.redactedText).not.toContain("sk_live_abc123456");
    expect(res.redactedText).toContain("[REDACTED_EMAIL]");
    expect(res.redactedText).toContain("[REDACTED_PHONE]");
    expect(res.redactedText).toContain("[REDACTED_API_KEY]");
    expect(res.redactedText).toContain("[REDACTED_SECRET]");
  });

  it("detects duplicate issue titles deterministically with Jaccard similarity", () => {
    const high = computeIssueTitleSimilarity(
      "Salesforce OAuth token refresh intermittent failures",
      "Intermittent Salesforce OAuth token refresh failure"
    );
    const low = computeIssueTitleSimilarity(
      "Salesforce OAuth token refresh failures",
      "Dashboard font alignment on billing invoice page"
    );
    expect(high).toBeGreaterThanOrEqual(0.6);
    expect(low).toBeLessThan(0.2);
  });

  it("enforces valid feedback and issue lifecycle transitions including verification and reopening", () => {
    expect(ALLOWED_FEEDBACK_TRANSITIONS.RECEIVED).toContain("REVIEW_REQUIRED");
    expect(ALLOWED_ISSUE_TRANSITIONS.RESOLVED).toContain("VERIFIED");
    expect(ALLOWED_ISSUE_TRANSITIONS.VERIFIED).toContain("CLOSED");
    expect(ALLOWED_ISSUE_TRANSITIONS.CLOSED).toContain("OPEN");
  });
});
