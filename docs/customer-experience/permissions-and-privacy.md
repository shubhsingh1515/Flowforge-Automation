# Phase 28: Security, Tenant Isolation & Privacy Guardrails

## 1. Multi-Tenant Isolation Model

FlowForge mandates absolute workspace-level tenant isolation across all Phase 28 data structures:

```prisma
model CustomerFeedbackRecord {
  id                String          @id @default(uuid())
  workspaceId       String
  customerAccountId String?
  ...
  workspace         Workspace       @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  customerAccount   CustomerAccount? @relation(fields: [customerAccountId], references: [id], onDelete: SetNull)

  @@index([workspaceId, status])
  @@index([workspaceId, channel])
  @@index([workspaceId, sentiment])
  @@map("customer_feedback_records")
}
```

Every service query, mutation, and aggregation includes `workspaceId` as a non-optional clause. Cross-workspace querying is physically impossible at the database and API query levels.

---

## 2. Role-Based Access Control (RBAC)

Access to customer feedback and experience metrics is controlled through workspace scopes and roles:

| Action / Capability | Viewer | Member | Operator | Admin |
|:---|:---:|:---:|:---:|:---:|
| View VoC Dashboards & Metrics | ✅ | ✅ | ✅ | ✅ |
| View Redacted Customer Feedback | ✅ | ✅ | ✅ | ✅ |
| View Unredacted Raw Text (PII) | ❌ | ❌ | ❌ | ✅ |
| Ingest / Log Customer Feedback | ❌ | ✅ | ✅ | ✅ |
| Define & Publish Survey Blueprints | ❌ | ❌ | ✅ | ✅ |
| Deliver Governed Survey Invitations | ❌ | ❌ | ✅ | ✅ |
| Verify Human Classification Queue | ❌ | ❌ | ✅ | ✅ |
| Manage Experience Issues (EXP-XXXX) | ❌ | ❌ | ✅ | ✅ |
| Commit Closed-Loop Action Plans | ❌ | ❌ | ✅ | ✅ |

---

## 3. Privacy Preservation & Data Protection

### 3.1 Automatic PII Redaction
- Evaluated on raw strings before database insertion.
- Sanitizes emails, telephone numbers, credit card sequences, and national identification numbers.
- Redacted strings are persisted to `redactedText`.
- `hasPii` flag informs UI indicators without revealing private customer data.

### 3.2 Anti-Spam Delivery Cooldown
- `CustomerSurveyDelivery` logs every contact delivery timestamp.
- Default minimum delivery interval: 14 days per contact.
- Administrative overrides require elevated permissions and generate explicit audit records.

### 3.3 Opt-In Consent Respect
- Delivery engines cross-reference contact `consentStatus`.
- Contacts marked `OPTED_OUT` cannot receive survey invitations.
