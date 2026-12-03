# Phase 28: Operational Runbook & Administrator Guide

## 1. Routine Operator Workflows

### 1.1 Daily Feedback Triage
1. Navigate to `/customer-experience` &rarr; **Feedback Inbox**.
2. Filter by status: `RECEIVED`.
3. Review incoming customer submissions:
   - Verify auto-redacted PII tags.
   - If feedback highlights an active defect, select **Inspect** &rarr; **In Review** or create an Experience Issue.
   - If feedback contains actionable operational confirmation, select **Resolve** and document the customer notification evidence.

### 1.2 Weekly VoC Theme Review
1. Navigate to `/customer-experience` &rarr; **VoC Themes**.
2. Inspect the **Human Classification Review Queue**.
3. For proposed classifications:
   - Click **Confirm** if keyword categorization matches user intent.
   - Click **Reject** or reassign if classification is an irrelevant match.
4. Review theme volume trends to identify emerging product bottlenecks.

### 1.3 Quarterly Survey Campaigns (NPS / CSAT)
1. Verify survey blueprint under **Surveys & Responses**.
2. Click **Deliver Survey**:
   - Select target customer account and authorized contact.
   - System checks 14-day anti-spam cooldown and opt-in consent automatically.
3. Track survey response collection. Once $\ge 5$ responses are received, authoritative NPS and CSAT scores activate automatically on the Overview dashboard.

---

## 2. Managing Systemic Incidents & Experience Issues

When an incident causes widespread friction:
1. Navigate to `/customer-experience` &rarr; **Experience Issues**.
2. Click **Report Issue**:
   - Provide clear title and assign `CRITICAL` or `HIGH` severity.
   - Document technical hypothesis and impacted accounts.
3. Link incoming customer feedback records to this issue.
4. Commit a **Closed-Loop Action Plan**:
   - Defines owner, target completion date, and resolution criteria.
   - Automatically provisions a high-priority Phase 25 `CustomerSuccessTask`.
5. Upon incident remediation:
   - Complete the action plan with verified test results.
   - Update issue status to `VERIFIED_RESOLVED`.

---

## 3. Troubleshooting & Diagnostics

### Symptom: Metric displays "Insufficient Data (< 5)"
- **Root Cause**: The sample threshold gate requires at least 5 qualified responses in the evaluation window.
- **Remediation**: Deliver survey invitations to additional contacts to collect valid samples. Do not fabricate mock responses.

### Symptom: Survey delivery fails with "Contact in cooldown period"
- **Root Cause**: The contact was delivered another survey within the last 14 days.
- **Remediation**: Wait for cooldown window to expire, or specify `overrideCooldown: true` if an administrative exception applies.
