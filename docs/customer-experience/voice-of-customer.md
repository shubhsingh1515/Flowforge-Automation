# Phase 28: Voice of Customer (VoC) & Human Classification Review Queue

## 1. Overview

The Voice of Customer (VoC) subsystem organizes unstructured text feedback into actionable taxonomical themes. It pairs deterministic keyword categorization with an authorized human review queue to eliminate artificial hallucinations while enabling rapid classification at enterprise scale.

---

## 2. VoC Taxonomy & Keyword Matching

Themes represent functional and operational areas within FlowForge:
- **Product Usability**: Workflow canvas UX, node configuration clarity, expression builder.
- **Platform Reliability**: Execution latency, worker uptime, incident recovery.
- **Integrations & Connectors**: OAuth token refresh, connector rate limits, webhook delivery.
- **Enterprise Governance**: RBAC permissions, audit trail exports, SSO provisioning.
- **Support & Services**: Response times, technical troubleshooting depth, SLA compliance.
- **Commercial & Pricing**: Contract renewals, expansion terms, tier quota flexibility.

### Deterministic Keyword Association:
Each theme maintains a list of associated keywords (`keywords: string[]`). Incoming feedback text is normalized and scanned for exact substring or token matches.

---

## 3. Classification Lifecycle & Human Review Queue

To maintain data integrity for executive analytics, automated classifications do not immediately become permanent ground truth:

```mermaid
stateDiagram-v2
    [*] --> PROPOSED: Keyword Match / NLP
    PROPOSED --> CONFIRMED: Authorized Human Review
    PROPOSED --> CORRECTED: Human Overrides Theme
    PROPOSED --> REJECTED: False Positive Discarded
    CONFIRMED --> [*]
    CORRECTED --> [*]
    REJECTED --> [*]
```

### Review States:
1. `PROPOSED`: Automatically assigned by keyword classification service with a confidence score.
2. `CONFIRMED`: Verified by an authorized customer success manager or product manager.
3. `CORRECTED`: Overridden by a human with an alternative theme or sentiment.
4. `REJECTED`: Dismissed as a false positive or irrelevant match.

---

## 4. Theme Analytics & Portfolio Trends

The `VoiceOfCustomerService.getThemeAnalytics(windowDays)` computes aggregate metrics across accounts:
- **Mentions Count**: Total verified mentions within the rolling time window.
- **Sentiment Breakdown**: Proportions of Positive, Neutral, Negative, and Mixed feedback for each theme.
- **Impacted Accounts**: Number of distinct customer accounts experiencing each theme.
- **Critical Issues Correlation**: Number of active high-severity experience issues associated with the theme.
