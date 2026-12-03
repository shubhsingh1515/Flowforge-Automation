# Phase 28: Enterprise Customer Experience Intelligence & Voice of Customer Architecture

## 1. Overview & Core Mission

Phase 28 establishes an enterprise-grade customer experience and voice-of-customer (VoC) subsystem for the FlowForge Automation platform. It connects raw customer feedback (surveys, tickets, conversations, reviews) to deterministic experience metrics (NPS, CSAT, CES), automated VoC theme extraction, systemic issue detection, and closed-loop corrective action plans.

### Core Architectural Principle
> **Customer feedback is evidence, not ground truth about root causes.**  
> Deterministic services synthesize sentiment, calculate scores under strict sample thresholds, detect recurring issues, and trigger auditable human reviews before consequential commercial or operational actions are committed.

---

## 2. System Architecture & Components

```
+----------------------------------------------------------------------------------------------------+
|                                    FLOWFORGE CLIENT / WEB APP                                      |
|  - Customer Experience Console (/customer-experience)                                              |
|  - Overview & Analytics | Feedback Inbox | Surveys & Responses | VoC Themes | Issues | Actions     |
|  - Account Experience 360 & Customer Operations Integration                                       |
+-------------------------------------------------+--------------------------------------------------+
                                                  |
                                            HTTPS / REST
                                                  |
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                      API LAYER (Fastify v5)                                        |
|  - /api/v1/customer-feedback/*                                                                     |
|  - /api/v1/customer-surveys/*                                                                      |
|  - /api/v1/customer-experience/* (overview, metrics, themes, classifications, issues, actions)    |
+-------------------------------------------------+--------------------------------------------------+
                                                  |
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                  DETERMINISTIC DOMAIN SERVICES                                     |
|  +------------------------------+  +--------------------------------+  +------------------------+  |
|  | CustomerFeedbackService      |  | CustomerSurveyService          |  | CustomerExperience     |  |
|  | - PII Redaction Regex Engine |  | - Immutable Survey Versions    |  |   MetricsService       |  |
|  | - Dedup & Correlation Logic  |  | - Cooldown & Consent Checks    |  | - NPS, CSAT, CES Math  |  |
|  | - Resolution with Evidence   |  | - Public Response Token Flow   |  | - Sample Threshold Gate|  |
|  +------------------------------+  +--------------------------------+  +------------------------+  |
|  +------------------------------+  +--------------------------------+  +------------------------+  |
|  | VoiceOfCustomerService       |  | CustomerExperienceIssueService |  | CustomerExperience     |  |
|  | - Taxonomy Keyword Matcher   |  | - EXP-XXXX Numbering Engine    |  |   OverviewService      |  |
|  | - Human Review Queue Flow    |  | - Systemic Root Cause Analysis |  | - Portfolio & Account  |  |
|  | - Theme Sentiment Aggregation|  | - Phase 25 Action Plan Sync    |  |   KPI Aggregation      |  |
|  +------------------------------+  +--------------------------------+  +------------------------+  |
+-------------------------------------------------+--------------------------------------------------+
                                                  |
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                  DATA PERSISTENCE & PRISMA ORM                                     |
|  - CustomerFeedbackRecord          - CustomerSurveyDefinition       - CustomerSurveyVersion        |
|  - CustomerSurveyDelivery          - CustomerSurveyResponse         - CustomerFeedbackTheme        |
|  - CustomerFeedbackClassification  - CustomerExperienceIssue        - CustomerExperienceIssueFeedback
|  - CustomerExperienceActionPlan    - CustomerExperienceMetricEvaluation                            |
+----------------------------------------------------------------------------------------------------+
```

---

## 3. Key Subsystems

### 3.1 Feedback Ingestion & Privacy Gateway
- **Channels**: `IN_APP_SURVEY`, `EMAIL_SURVEY`, `SUPPORT_TICKET`, `CSM_CONVERSATION`, `EXECUTIVE_REVIEW`, `COMMUNITY`, `DIRECT_OUTREACH`.
- **Privacy Gateway**: Automatic PII pattern detection (Email addresses, Phone numbers, Credit cards, SSNs) and redaction before persistence.
- **Deduplication**: Hash-based correlation prevents spamming the feedback database.

### 3.2 Survey Definition & Delivery Engine
- **Immutable Survey Versions**: Survey definitions cannot mutate published deliveries; creating changes stamps an immutable new version (`CustomerSurveyVersion`). Re-publishing a published version returns `409 Conflict`.
- **Anti-Spam Cooldown & Opt-In Consent**: Contacts cannot be delivered another survey within their configured cooldown (`cooldownDays`, default 30) unless an `ADMIN` / `OWNER` sets `overrideCooldown: true`. Contacts with `consentStatus: "OPTED_OUT"` or accounts opted out via `consentMetadata` are blocked (`403`).
- **Unguessable Single-Use / Revocable Access Tokens**: Delivery generates a 64-char opaque token stored as SHA-256 (`secureTokenHash`). Supports single-use vs multi-response configuration (`allowMultipleResponses`), expiration, revocation (`POST /customer-surveys/deliveries/:id/revoke`), and rate-limited unauthenticated public routes (`/customer-surveys/public/:token`, `/surveys/respond/:token`) that expose zero internal IDs or customer PII.

### 3.3 Deterministic Experience Metrics
- **Net Promoter Score (NPS)**:
  $$\text{NPS} = \text{Promoters } (\%) - \text{Detractors } (\%)$$
  - Promoters: Rating 9 or 10.
  - Passives: Rating 7 or 8.
  - Detractors: Rating 0 through 6.
- **Customer Satisfaction (CSAT)**:
  $$\text{CSAT} = \frac{\text{Count of 4 or 5 ratings}}{\text{Total eligible ratings}} \times 100$$
- **Customer Effort Score (CES)**:
  $$\text{CES} = \frac{\sum \text{Effort ratings}}{\text{Total eligible ratings}}$$
- **Sample Threshold Gate**: Evaluations with fewer than 5 qualified responses deterministically return `status: "INSUFFICIENT_DATA"`.

### 3.4 Voice of Customer (VoC) & Classification Review Queue
- **Taxonomy Keywords**: Configurable keyword patterns match customer feedback against operational themes.
- **Human Verification Queue**: Machine-proposed classifications are staged in `PROPOSED` state and require authorized human review (`CONFIRMED`, `CORRECTED`, `REJECTED`) prior to impacting executive scoring.

### 3.5 Systemic Issue Tracking & Closed-Loop Corrective Actions
- **Issue Registry (`EXP-XXXX`)**: Identifies systemic failure patterns and groups related feedback.
- **Root Cause Tracking**: Tracks engineering, product, or integration hypotheses.
- **Action Plans**: Assigns owners, commitments, and target resolution dates, synchronized into Phase 25 `CustomerSuccessTask`.

---

## 4. Multi-Tenant Security & Auditability

1. **Workspace Tenant Isolation**: Every model includes `workspaceId` indexed with foreign keys.
2. **Immutable Audit Trail**: All feedback state changes, survey publishes, deliveries, issue status updates, and action plan completions generate audit events in `AuditLog`.
3. **Role-Based Access Control**:
   - `ADMIN` / `OPERATOR`: Full creation, delivery, resolution, and action plan management.
   - `MEMBER` / `VIEWER`: Read-only access to feedback, surveys, themes, and metrics.
