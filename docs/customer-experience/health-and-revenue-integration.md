# Phase 28: Integration with Customer Health, Revenue Intelligence & Account Planning

## 1. Cross-Phase Unification

Phase 28 connects directly with FlowForge's preceding customer operations phases:
- **Phase 25 (Customer 360 & Operations)**: Customer accounts, authorized contacts, customer journeys, adoption metrics, health evaluations, risks, tasks, and governed playbooks.
- **Phase 26 (Revenue Intelligence & Renewals)**: Customer contracts, renewal pipelines, renewal risk assessments, and ARR expansion opportunities.
- **Phase 27 (Strategic Account Planning)**: Account plans, business objectives, stakeholder mapping, and executive business reviews (EBR).

```
   Phase 25: Customer 360 & Operations <---+
                  |                         |
                  v                         |
   Phase 26: Revenue Intelligence           | Closed-Loop
                  |                         | Task & Metric Sync
                  v                         |
   Phase 27: Strategic Account Planning     |
                  |                         |
                  v                         |
   Phase 28: VoC & Experience Intelligence -+
```

---

## 2. Health Scoring Inputs (`customerHealthService.ts`)

Customer satisfaction metrics directly inform deterministic customer health evaluations when validated:
- **Sample Threshold Guard**: Only `VALID` NPS or CSAT metrics ($N \ge 5$) contribute to health scoring (`dimensionScores["Customer Experience"]` with transparent weight blending). Accounts with `INSUFFICIENT_DATA` or `NO_DATA` are **never penalized**.
- **Anti-Double Counting**: Evaluates satisfaction scores independently rather than re-counting open support tasks already scored under Support Burden.

---

## 3. Renewal Risk & Expansion Governance (`renewalRiskService.ts`)

Customer sentiment provides verified evidence for commercial renewal forecasting without modifying contract statuses automatically:
- **`UNRESOLVED_EXPERIENCE_ISSUES`**: Active `HIGH` / `CRITICAL` `CustomerExperienceIssue` records add risk impact with exact `CustomerExperienceIssue:<id>` citations.
- **`NEGATIVE_VALIDATED_NPS`**: Validated detractor NPS ($< 0$, $N \ge 5$) adds explainable evidence citing `CustomerExperienceMetricEvaluation:<id>`.

---

## 4. Strategic Objectives & EBR Snapshots (`executiveReviewService.ts`)

During Executive Business Review preparation (`generatePrepSnapshot`), FlowForge freezes an immutable snapshot containing `customerExperience`: active experience issues, top VoC themes, and recent validated metrics.

---

## 5. Event Outbox, Data Products & AI Intelligence
- **Transactional Outbox & Event Fabric**: All 10 domain events (`experience.feedback_received`, `experience.survey_published`, `experience.survey_response_received`, `experience.metric_evaluated`, `experience.feedback_theme_classified`, `experience.issue_created`, `experience.issue_updated`, `experience.action_plan_created`, `experience.action_completed`, `experience.outcome_verified`) emit PII-minimized payloads.
- **Data Products & Lineage**: `customer-experience-intelligence` product and `PRODUCES`/`MATERIALIZES` lineage edges sync cleanly into Data Intelligence (Phase 23).
- **AI Experience Synthesis (`customerExperienceAiService.ts`)**: Generates cited, reviewable proposals (`isProposal: true`) backed by Phase 24 AI provider and quota governance without mutating records or contacting customers autonomously.
