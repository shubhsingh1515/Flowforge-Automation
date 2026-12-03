# Phase 28: Feedback Ingestion, PII Redaction & Classification

## 1. Feedback Ingestion Pipeline

The FlowForge Feedback Ingestion Pipeline captures qualitative and quantitative feedback from 7 primary channels:
1. `IN_APP_SURVEY`: Micro-surveys delivered directly in the authenticated application shell.
2. `EMAIL_SURVEY`: Governed transactional survey emails sent to authorized customer contacts.
3. `SUPPORT_TICKET`: Transcripts, summaries, and CSAT evaluations from customer support cases.
4. `CSM_CONVERSATION`: Notes and action items logged by Customer Success Managers during recurring check-ins.
5. `EXECUTIVE_REVIEW`: Strategic feedback collected during Executive Business Reviews (EBR / QBR).
6. `COMMUNITY`: External community forum discussions and developer community feedback.
7. `DIRECT_OUTREACH`: Ad-hoc feedback provided directly to executive leadership or product managers.

---

## 2. PII Redaction & Privacy Guardrails

Feedback records frequently contain sensitive contact information, authorization tokens, or financial identifiers. FlowForge enforces deterministic privacy filters before writing text to the database:

```typescript
// Deterministic redaction patterns
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
const PHONE_REGEX = /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
const CREDIT_CARD_REGEX = /\b(?:\d{4}[-\s]?){3}\d{4}\b/g;
const SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
```

When sensitive tokens are detected:
- The text is transformed into `[REDACTED_EMAIL]`, `[REDACTED_PHONE]`, `[REDACTED_CARD]`, or `[REDACTED_ID]`.
- The `hasPii` boolean flag is set to `true`.
- The raw, unredacted text is stored only with restricted access for authenticated compliance officers.

---

## 3. Feedback Lifecycle & State Transitions

Feedback records transition through an auditable, governed finite state machine:

```mermaid
stateDiagram-v2
    [*] --> RECEIVED
    RECEIVED --> ACKNOWLEDGED
    RECEIVED --> IN_REVIEW
    RECEIVED --> DISMISSED
    ACKNOWLEDGED --> IN_REVIEW
    ACKNOWLEDGED --> ACTIONED
    IN_REVIEW --> ACTIONED
    IN_REVIEW --> RESOLVED
    IN_REVIEW --> DISMISSED
    ACTIONED --> RESOLVED
    RESOLVED --> [*]
    DISMISSED --> [*]
```

### Transition Guardrails:
- Transitioning to `RESOLVED` requires providing `resolutionNotes` and `actionTaken` evidence.
- Transitioning to `DISMISSED` requires specifying an audit reason (e.g. duplicate, spam, out of scope).
- Every transition emits an immutable `AuditLog` event.

---

## 4. Duplicate Correlation & Linking

To prevent duplicate customer inquiries from skewing VoC frequencies, feedback records support duplicate linking via `linkDuplicate`:
- A feedback record can be marked as a duplicate of an existing primary feedback record.
- Linked duplicates are flagged with `duplicateOfFeedbackId`.
- Metric calculations exclude confirmed duplicates to prevent double-counting.
