# Phase 28: Customer Surveys & Experience Metrics

## 1. Survey Definition Model

Customer surveys are governed via a two-tier model:
1. `CustomerSurveyDefinition`: Defines the top-level survey identity (`name`, `slug`, `surveyType`, `description`, `isActive`).
2. `CustomerSurveyVersion`: Immutable version record (`versionNumber`, `questions`, `publishedAt`, `changelog`).

### Survey Types:
- `NPS`: Net Promoter Score evaluating recommendation likelihood (0 - 10).
- `CSAT`: Customer Satisfaction evaluating transactional contentment (1 - 5 stars).
- `CES`: Customer Effort Score evaluating ease of resolution (1 - 7 scale).
- `ONBOARDING`: Multi-step onboarding experience milestone feedback.
- `RENEWAL`: Commercial and operational satisfaction preceding contract renewal.
- `PRODUCT_FEEDBACK`: Ad-hoc feature feedback and usability evaluations.

---

## 2. Delivery Governance & Privacy Protections

### 2.1 Anti-Spam Cooldown
FlowForge prevents survey fatigue by tracking delivery timestamps:
- The system checks `CustomerSurveyDelivery` records for the target contact email and account.
- If a survey delivery occurred within the last 14 days (`DEFAULT_COOLDOWN_DAYS = 14`), new deliveries are blocked unless the caller specifies `overrideCooldown: true`.

### 2.2 Opt-In Consent Validation
- Delivery attempts inspect the contact's `consentStatus` in Phase 25 Customer Operations.
- Contacts with `OPTED_OUT` consent cannot receive survey deliveries.

### 2.3 Unguessable Access Tokens & Abuse Protections
- Each delivery generates a cryptographically secure 64-character opaque token (`rawToken`) stored only as a SHA-256 hash (`secureTokenHash`).
- Tokens expire after a configurable duration (`expirationDays`, default 14 days).
- Deliveries support single-use enforcement (`allowMultipleResponses: false`) or explicitly configured reuse limits, plus administrative token revocation (`POST /customer-surveys/deliveries/:id/revoke`).
- Public endpoints (`GET /customer-surveys/public/:token` and `POST /customer-surveys/public/respond`) enforce per-minute rate limiting and expose zero internal database IDs, workspace IDs, or contact emails.

---

## 3. Deterministic Experience Metrics

FlowForge computes all experience scores deterministically in `CustomerExperienceMetricsService`.

### 3.1 Net Promoter Score (NPS)
Evaluates recommendation rating $R \in [0, 10]$:
- **Promoters**: $R \in \{9, 10\}$
- **Passives**: $R \in \{7, 8\}$
- **Detractors**: $R \in [0, 6]$

$$\text{NPS} = \left( \frac{\text{Count}(\text{Promoters})}{\text{Total Responses}} - \frac{\text{Count}(\text{Detractors})}{\text{Total Responses}} \right) \times 100$$

The score ranges from $-100$ to $+100$.

### 3.2 Customer Satisfaction (CSAT)
Evaluates satisfaction rating $R \in [1, 5]$:
- **Satisfied**: $R \in \{4, 5\}$
- **Neutral & Dissatisfied**: $R \in [1, 3]$

$$\text{CSAT} = \left( \frac{\text{Count}(\text{Satisfied})}{\text{Total Eligible Responses}} \right) \times 100$$

The result is expressed as a percentage ($0\%$ to $100\%$).

### 3.3 Customer Effort Score (CES)
Evaluates ease of interaction on a 1–7 scale where 1 is "Very Difficult" and 7 is "Very Easy":

$$\text{CES} = \frac{\sum_{i=1}^N R_i}{N}$$

---

## 4. Sample Size Threshold & Insufficient Data Gate

To prevent misleading metric visualizations from negligible sample sizes, FlowForge enforces a strict threshold:
- If eligible response count $N < 5$:
  - The metric evaluation returns `status: "INSUFFICIENT_DATA"`.
  - The score is omitted or presented with an explicit warning badge.
  - The UI prompts operators to deliver additional survey invitations before relying on the metric.
