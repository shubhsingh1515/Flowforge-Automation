# Workflow Lifecycle Enforcement, Risk Classification, Approvals & Exceptions

## 1. Enforced Lifecycle & Execution Entry Points

Mandatory policies are evaluated and enforced directly in backend services across:
1. Workflow creation (`POST /api/v1/workflows` → `WORKFLOW_CREATE`)
2. Workflow update & version creation (`PATCH /api/v1/workflows/:id` → `WORKFLOW_UPDATE` / `AI_WORKFLOW_CHANGE`)
3. Workflow activation (`POST /api/v1/workflows/:id/activate` & `PATCH` → `WORKFLOW_ACTIVATE`)
4. Release publication (`POST /api/v1/workflows/:id/releases` → `WORKFLOW_PUBLISH`)
5. Workflow sharing (`POST /api/v1/collaboration/permissions` → `WORKFLOW_SHARE`)
6. Ownership transfer (`PATCH /api/v1/workflows/:id/stewardship` → `OWNERSHIP_TRANSFER`)
7. Workflow archival/deletion (`DELETE /api/v1/workflows/:id` → `WORKFLOW_ARCHIVE`)
8. Manual & API-key execution (`POST /api/v1/workflows/:id/execute` → `MANUAL_EXECUTE` / `API_EXECUTE`)
9. Webhook execution (`POST /api/v1/webhooks/:slug` → `WEBHOOK_EXECUTE`)
10. Scheduled & background BullMQ worker execution (`worker.ts` → `SCHEDULED_EXECUTE` / `WORKER_EXECUTE`)
11. Deployment pre-flight validation & production promotion (`deployments.ts` → `DEPLOYMENT_REQUEST` / `PRODUCTION_PROMOTE`)
12. AI workflow generation proposals (`aiService.ts` → `AI_WORKFLOW_CHANGE`)

## 2. Deterministic Workflow Risk Model (`risk-v1.0`)

`workflowRiskService.ts` calculates an explainable additive score (`0..100`) mapped to `LOW (<25)`, `MEDIUM (25..49)`, `HIGH (50..74)`, `CRITICAL (>=75)`:
- Uncertified connector (`+25`), Privileged credential scopes (`+20`), Restricted data (`+20`), Destructive operation (`+15`), Financial/billing connector (`+15`), Production environment (`+15`), Cross-region transfer (`+15`), Confidential data (`+10`), External HTTP (`+10`), AI-generated (`+10`), High execution frequency >= 500/day (`+10`).
- External HTTP connectors alone produce score `10` (`LOW`), avoiding false-positive high-risk classification.

## 3. Version-Bound Approvals, Separation of Duties & Time-Bound Exceptions

- **Approvals (`GovernanceApprovalRequest`)**: Bound to exact `workflowVersionId` / `releaseArtifactId`. Modifying a workflow graph automatically marks existing approvals `INVALIDATED`. With `requireSeparationOfDuties: true`, requesters cannot decide their own request (`HTTP 403`). Decisions (`GovernanceApprovalDecision`) are immutable.
- **Exceptions (`GovernancePolicyException`)**: Always require future `expiresAt`, justification, risk acknowledgement, compensating controls, and separate admin approval. Policies marked `isWaivable: false` reject exception requests (`HTTP 403`). Expired or revoked exceptions stop authorizing operations immediately.

## 4. Operational Troubleshooting

- **Action blocked with `GOVERNANCE_POLICY_BLOCKED` (`403` / `409`)**: Check `/governance/evaluations` using the returned `correlationId` to view exact violated policy versions, remediation hint, and sanitized context attributes.
- **Approval invalidated**: Confirm whether the workflow graph was modified after approval; request re-approval on the current version or release artifact.
- **Compliance Disclaimer**: Governance report packages in `/governance/reports` include SHA-256 hashes and policy version snapshots as point-in-time operational evidence and do not constitute formal regulatory certification.
