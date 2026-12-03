# Phase 28: Experience Issues & Closed-Loop Action Plans

## 1. Systemic Experience Issues (`EXP-XXXX`)

Isolated feedback items often indicate broader, systemic product or infrastructure friction. When multiple customers report related issues, operators create a `CustomerExperienceIssue` record:
- **Issue Number**: Autoincremented deterministic identifier (`EXP-0001`, `EXP-0002`).
- **Severity Levels**:
  - `CRITICAL`: Blocker causing workflow outages or commercial dispute.
  - `HIGH`: Degraded performance, SLA breaches, or broken connectors.
  - `MEDIUM`: Usability defects or documentation ambiguities.
  - `LOW`: Minor cosmetics or feature enhancements.
- **Root Cause Analysis**: Captures the technical or operational hypothesis under active investigation.

---

## 2. Issue Lifecycle & State Progression

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> TRIAGED
    OPEN --> INVESTIGATING
    TRIAGED --> INVESTIGATING
    INVESTIGATING --> ACTION_PLANNED
    ACTION_PLANNED --> IN_PROGRESS
    IN_PROGRESS --> RESOLVED
    RESOLVED --> VERIFIED
    VERIFIED --> CLOSED
    RESOLVED --> OPEN: Recurrence Evidence
    VERIFIED --> OPEN: Recurrence Evidence
    CLOSED --> OPEN: Recurrence Evidence
```

### Transition Verification & Duplicate Prevention:
- **Deterministic Duplicate Detection**: `findPotentialDuplicates` computes token Jaccard similarity across open issues in the same category/account and returns HTTP `409 Conflict` for >= 80% overlap (`preventDuplicates: true`).
- Moving to `VERIFIED` requires recorded `resolutionSummary` / evidence.
- Reopening from `RESOLVED`, `VERIFIED`, or `CLOSED` resets `closedAt` and updates `lastObservedAt`.
- Every transition emits an immutable `AuditLog` event and `experience.issue_updated` outbox domain event.

---

## 3. Closed-Loop Action Plans, Milestones & Pre/Post Outcome Verification

Action plans represent concrete operational commitments made to resolve customer friction:
- **Plan Fields**: `title`, `description`, `priority`, `dueDate`, `ownerUserId`, `expectedOutcome`, `successMeasure`, `milestones`, `approvalStatus`, `idempotencyKey`.
- **Governance Approval**: `POST /api/v1/customer-experience/actions/:id/approve` requires `OWNER` or `ADMIN` workspace role.
- **Idempotent Phase 25 Task Sync**: Creating an action plan uses `idempotencyKey` to prevent duplicate action plans and duplicate `CustomerSuccessTask` records.
- **Pre/Post Outcome Verification**: `POST /api/v1/customer-experience/actions/:id/verify-outcome` compares equivalent pre-action and post-action NPS/CSAT/CES windows, outputting `delta`, `verdict` (`IMPROVED`, `UNCHANGED`, `WORSENED`, `INSUFFICIENT_DATA`), and explicit sample-size `limitations`.
