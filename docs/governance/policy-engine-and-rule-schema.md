# Phase 30 Governance Policy Engine & Declarative Rule Schema

## 1. Centralized Enforcement Architecture

All Phase 30 workflow governance evaluations flow through `policyEngineService.evaluatePolicy` / `enforcePolicy` (`apps/api/src/services/policyEngineService.ts`), backed by:
- **Tenant-isolated version-aware cache** (`policyCacheService.ts`), invalidated immediately whenever a policy draft is published, disabled, retired, assigned, or an exception is decided/revoked.
- **Fail-closed mandatory safety guarantee**: Any AST error, schema mismatch, or evaluation failure under a `MANDATORY` policy fails closed (`decision: "DENY"`, `allowed: false`, `mandatoryBlocked: true`).
- **Deterministic audit & event records**: Every evaluation records an immutable `GovernancePolicyEvaluation` row (with correlation ID, actor identity/type, sanitized context snapshot containing zero credentials/secrets, explanation, required next action, and evidence references) plus `GovernancePolicyViolation` rows on non-compliant outcomes.

## 2. Declarative Safe Policy Rule AST (`p30.rule/v1`)

To prevent arbitrary code execution, ReDoS, or injection attacks, rule authoring strictly enforces a declarative AST validated by `validatePolicyRuleAst` (`packages/shared/src/governance-p30.ts`):
- **Logical operators**: `AND`, `OR`, `NOT` (bounded depth <= 5, total clauses <= 40).
- **Leaf operators**: `EQUALS`, `NOT_EQUALS`, `IN`, `NOT_IN`, `GREATER_THAN`, `LESS_THAN`, `EXISTS`, `MATCHES`.
- **Safe pattern matching**: `MATCHES` validates regex length (`<= 120`) and rejects nested/catastrophic quantifiers before storage or execution.
- **Approved context attributes**: Only whitelisted attributes (`workflowOwner`, `workflowTags`, `workflowCriticality`, `riskLevel`, `environmentType`, `environmentName`, `workflowVersion`, `connectorTypes`, `hasUncertifiedConnector`, `hasDeprecatedConnector`, `credentialScopes`, `dataClassification`, `executionFrequencyPerDay`, `estimatedCostUsd`, `approvalStatus`, `actorRole`, `teamIds`, `region`, `crossRegionTransfer`, `aiGenerated`, `legalHold`, `requireHttpsWebhooks`, `status`) may be referenced.

## 3. Policy Decisions, Precedence & Scopes

- **Supported Scopes**: `WORKSPACE`, `ORGANIZATION`, `ENVIRONMENT`, `TEAM`, `WORKFLOW`, `CONNECTOR`.
- **Precedence**: Policies are evaluated in ascending `priority` order; highest-severity blocking decision wins (`DENY` > `RESTRICTED` > `REQUIRE_APPROVAL` > `REQUIRE_REVIEW` > `WARN` > `ALLOW`).
- **Immutability**: Published `GovernancePolicyVersion` records are immutable (`isPublished: true`, SHA-256 `contentHash`). Editing a policy updates its draft and requires publishing a new version. Retired policies remain permanently stored for historical evaluation auditability.
