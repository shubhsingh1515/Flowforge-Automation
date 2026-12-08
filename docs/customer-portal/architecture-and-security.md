# Enterprise Customer Portal Architecture & Security Model (Phase 29)

## 1. Strict Identity & Boundary Isolation

FlowForge Phase 29 maintains an airtight authentication and authorization boundary between internal workspace operators and external customer users:

| Dimension | Internal Workspace (`User`) | External Customer (`ExternalCustomerIdentity`) |
| :--- | :--- | :--- |
| **Token Type Claim** | Internal JWT (`userId`, no `EXTERNAL_PORTAL` claim) or `ffk_*` API Key | Explicit `tokenType: "EXTERNAL_PORTAL"` + `sessionId` + `portalId` + `customerAccountId` |
| **Cookie Name** | `flowforge_session` | `flowforge_portal_session` |
| **Frontend Storage** | `flowforge_token` | `flowforge_portal_token` |
| **Middleware Enforcement** | `authenticateRequest` rejects `tokenType === "EXTERNAL_PORTAL"` (HTTP 401) | `authenticateExternalCustomer` rejects internal JWTs & `ffk_*` keys (HTTP 401) |
| **Session Revocation** | `UserSession.revokedAt` | `ExternalCustomerSession.revokedAt` (revoked on logout, password reset, suspension, or membership deactivation) |
| **UI Surface** | `AppShell` (`/dashboard`, `/workflows`, `/settings/*`, `/governance`, etc.) | `PortalShell` (`/portal/*`, isolated light-surface branded customer UI) |

## 2. Customer-Scoped RBAC & Self-Escalation Prevention

Every external user holds one or more `ExternalCustomerMembership` records binding an `ExternalCustomerIdentity` to a specific `(CustomerPortal, CustomerAccount)` pair with one of six explicit customer roles:

- `CUSTOMER_OWNER`
- `CUSTOMER_ADMIN`
- `CUSTOMER_MEMBER`
- `CUSTOMER_VIEWER`
- `CUSTOMER_BILLING_CONTACT`
- `CUSTOMER_TECHNICAL_CONTACT`

Permission evaluation is performed server-side by `resolveCustomerPermissions` and enforced via `requireCustomerPermission("<permission>")` before any handler runs. External admins cannot escalate their own role or assign `CUSTOMER_OWNER` or arbitrary custom permissions.

## 3. Safe Execution Projection & Redaction

When an external customer submits a published `CustomerRequestForm`, `customerRequestService.submitCustomerRequest`:
1. Validates required fields, types, options, and account attachment ownership strictly against the published `CustomerRequestFormVersion`.
2. Enforces per-account daily submission caps (`maxSubmissionsPerDay`), idempotency keys, and workspace execution entitlements (`entitlementService.canExecuteWorkflow` & `canExecuteConcurrentWorkflow`).
3. Creates a `WorkflowExecution` tied strictly to the form's pre-approved `workflowId` and preserves human approval gates (`requireApproval` -> `WAITING_APPROVAL` mapped externally to `WAITING_FOR_INPUT`).
4. Strips internal workflow nodes, credentials, internal triggers, stack traces, and private state variables via `buildSafeExecutionProjection` before returning status or results to the portal.

## 4. Issue Comments & Strategic Data Classification Guards

- **Issues (`CustomerExperienceIssue`)**: `CustomerPortalIssueComment` distinguishes `visibility: "EXTERNAL" | "INTERNAL"`. External queries explicitly filter `visibility: "EXTERNAL"` and exclude `rootCauseDetails`, `affectedAccountIds`, and internal remediation action plans.
- **Contracts (`CustomerContract`)**: Contracts tagged `dataClassification: "RESTRICTED"` are blocked from external sharing (`HTTP 403`). Shared contracts return deterministic commercial summaries without internal renewal risk probabilities or margin forecasts.
- **Executive Reviews (`CustomerExecutiveReview`)**: External projections return schedule dates, status, and `agreedSummary`, stripping `prepDataSnapshot` and internal `meetingNotes`.
