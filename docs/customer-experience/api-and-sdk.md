# Phase 28: API Reference & Client SDK Integration

## 1. Fastify REST Endpoints

All customer experience endpoints are registered under `/api/v1` with Fastify v5 and Zod schema validation:

### 1.1 Overview & Metrics
- `GET /api/v1/customer-experience/overview`: Aggregate VoC metrics and recent activity (supports optional `?customerAccountId=`).
- `GET /api/v1/customer-experience/metrics/evaluate`: Deterministic NPS, CSAT, or CES computation.
- `GET /api/v1/customer-experience/metrics/history`: Historical metric trends and evaluation records.

### 1.2 Feedback Ingestion & Management
- `GET /api/v1/customer-feedback`: Paginated feedback listing with channel, sentiment, status, and category filters.
- `POST /api/v1/customer-feedback`: Ingests new customer feedback, applies PII redaction, and checks deduplication.
- `GET /api/v1/customer-feedback/:id`: Inspects feedback details, redacted content, and classifications.
- `PATCH /api/v1/customer-feedback/:id/status`: Transitions feedback state (`ACKNOWLEDGED`, `IN_REVIEW`, `ACTIONED`, `DISMISSED`).
- `POST /api/v1/customer-feedback/:id/resolve`: Resolves feedback with mandatory action taken and customer confirmation notes.
- `POST /api/v1/customer-feedback/:id/duplicate`: Links duplicate feedback record to an existing parent.
- `POST /api/v1/customer-feedback/:id/classify`: Triggers keyword classification on feedback text.

### 1.3 Surveys & Responses
- `GET /api/v1/customer-surveys`: Lists configured survey blueprints.
- `POST /api/v1/customer-surveys`: Creates a survey definition and publishes Version 1.
- `GET /api/v1/customer-surveys/:id`: Inspects survey blueprint, version history, and question schema.
- `PATCH /api/v1/customer-surveys/:id`: Updates top-level survey properties.
- `POST /api/v1/customer-surveys/:id/versions`: Drafts a new immutable survey version.
- `POST /api/v1/customer-surveys/:id/versions/:versionNumber/publish`: Publishes a drafted survey version (ADMIN/OWNER governance; rejects mutating published versions).
- `POST /api/v1/customer-surveys/deliver`: Dispatches survey invitation with cooldown and consent checks.
- `GET /api/v1/customer-surveys/deliveries`: Lists delivery tracking records without token secrets.
- `POST /api/v1/customer-surveys/deliveries/:id/revoke`: Revokes an issued delivery token (ADMIN/OWNER).
- `GET /api/v1/customer-surveys/public/:token`: Rate-limited unauthenticated endpoint returning only safe public survey questions (zero internal IDs).
- `POST /api/v1/customer-surveys/public/respond`: Rate-limited unauthenticated response endpoint enforcing expiry, revocation, and reuse rules.
- `POST /api/v1/customer-surveys/:id/responses`: Records authenticated survey response and auto-materializes feedback record.
- `GET /api/v1/customer-surveys/responses`: Lists and filters recorded survey responses.

### 1.4 Voice of Customer Themes & Human Classification Queue
- `GET /api/v1/customer-experience/themes`: Lists taxonomy themes with keyword filters.
- `POST /api/v1/customer-experience/themes`: Creates an operational feedback theme.
- `GET /api/v1/customer-experience/themes/analytics`: Rolling time-window theme analytics and sentiment distribution.
- `POST /api/v1/customer-experience/classifications/:id/review`: Human classification review queue endpoint (`CONFIRMED`, `CORRECTED`, `REJECTED`).

### 1.5 Systemic Issues, AI Proposals & Action Plans
- `POST /api/v1/customer-experience/issues/check-duplicates`: Deterministic Jaccard similarity check for existing similar issues.
- `GET /api/v1/customer-experience/issues`: Lists experience issues with severity and status filters.
- `POST /api/v1/customer-experience/issues`: Creates a systemic experience issue (`EXP-XXXX`) with duplicate prevention.
- `GET /api/v1/customer-experience/issues/:id`: Deep dive into issue root causes, linked feedback, and action plans.
- `PATCH /api/v1/customer-experience/issues/:id`: Updates issue lifecycle status (`OPEN -> TRIAGED -> INVESTIGATING -> ACTION_PLANNED -> IN_PROGRESS -> RESOLVED -> VERIFIED -> CLOSED`, plus reopening) and root cause notes.
- `POST /api/v1/customer-experience/issues/:id/feedback`: Links customer feedback records to the issue.
- `POST /api/v1/customer-experience/issues/:id/actions`: Creates idempotent closed-loop action plan and materializes Phase 25 `CustomerSuccessTask`.
- `PATCH /api/v1/customer-experience/actions/:id`: Updates action plan milestones, progress, and completion evidence.
- `POST /api/v1/customer-experience/actions/:id/approve`: Governance approval/rejection gate (`OWNER` / `ADMIN`).
- `POST /api/v1/customer-experience/actions/:id/verify-outcome`: Pre-action vs post-action window metric comparison with explicit sample-size limitations.
- `POST /api/v1/customer-experience/ai/analyze`: Generates cited, reviewable AI proposals (`isProposal: true`).
- `POST /api/v1/customer-experience/data-products/sync`: Synchronizes governed `customer-experience-intelligence` data product and lineage edges.

---

## 2. Client SDK (`@flowforge/sdk`)

The client SDK exposes high-level, fully-typed methods on `client.customerExperience`:

```typescript
import { FlowForgeClient } from "@flowforge/sdk";

const client = new FlowForgeClient({ apiKey: "ff_live_..." });

// 1. Get VoC Overview
const overview = await client.customerExperience.getOverview();
console.log(`NPS Score: ${overview.data.npsMetric.score}`);

// 2. Ingest Customer Feedback
const feedback = await client.customerExperience.createFeedback({
  customerAccountId: "acc-123",
  channel: "CSM_CONVERSATION",
  category: "PRODUCT",
  sentiment: "POSITIVE",
  rating: 9,
  rawText: "The new React Flow canvas made building our Salesforce pipeline seamless!",
});

// 3. Deliver Survey
const delivery = await client.customerExperience.deliverSurvey({
  surveyId: "srv-quarterly-nps",
  customerAccountId: "acc-123",
  recipientEmail: "lead@enterprise.com",
});

// 4. Create Closed-Loop Issue
const issue = await client.customerExperience.createIssue({
  customerAccountId: "acc-123",
  title: "Slow webhook ingestion during peak morning runs",
  severity: "HIGH",
  category: "PLATFORM_RELIABILITY",
  description: "Customer reports 2-minute delays during batch processing window.",
});
```
