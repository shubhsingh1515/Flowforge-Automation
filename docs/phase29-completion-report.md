# FlowForge Automation — Phase 29 Completion Report

**Phase:** 29 — Enterprise Customer Portal, Self-Service Experiences, Embedded Customer Experiences & External Collaboration  
**Date:** December 8, 2026  

---

## 1. Summary of Delivered Capabilities

Phase 29 introduces a strictly tenant- and customer-isolated external collaboration layer inside FlowForge Automation while preserving all Phases 1–28 functionality.

### Database Schema (`packages/database/prisma/schema.prisma`)
Added 18 Phase 29 Prisma models synced to PostgreSQL (`flowforge_db`):
- `CustomerPortal`, `CustomerPortalAnnouncement`, `CustomerPortalNotification`, `CustomerPortalAnalyticsEvent`
- `ExternalCustomerIdentity`, `ExternalCustomerMembership`, `ExternalCustomerInvitation`, `ExternalCustomerSession`
- `CustomerRequestForm`, `CustomerRequestFormVersion`, `CustomerWorkflowRequest`
- `CustomerPortalIssueComment` (explicit `EXTERNAL` vs `INTERNAL` comment separation)
- `CustomerPortalDocument`, `CustomerPortalDocumentAccess`
- `CustomerPortalResourceShare`, `CustomerStrategicCollaborationComment`
- `CustomerEmbedConfig`, `CustomerEmbedToken`

### Shared Types, Role Matrix & Schemas (`packages/shared/src/customer-portal-p29.ts`)
- Exported `CUSTOMER_PORTAL_ROLES` (`CUSTOMER_OWNER`, `CUSTOMER_ADMIN`, `CUSTOMER_MEMBER`, `CUSTOMER_VIEWER`, `CUSTOMER_BILLING_CONTACT`, `CUSTOMER_TECHNICAL_CONTACT`), `CUSTOMER_PORTAL_PERMISSIONS`, `DEFAULT_CUSTOMER_ROLE_PERMISSIONS`, `resolveCustomerPermissions`, `mapExecutionStatusToCustomerStatus`, and Zod request/form/embed validation schemas.

### Backend Architecture (`apps/api/src/`)
- **Boundary Enforcement (`plugins/portalAuth.ts`, `plugins/auth.ts`)**: External JWT tokens explicitly carry `tokenType: "EXTERNAL_PORTAL"` and are rejected by internal workspace routes (`authenticateRequest`), while internal tokens and `ffk_` API keys are rejected by `authenticateExternalCustomer`. Suspended/revoked memberships or maintenance mode portals immediately block external requests (`403`/`503`).
- **Portal Services**:
  - `customerPortalService.ts`: Portal lifecycle, white-label branding/navigation/visibility policies, announcements, and live DNS TXT domain verification (`dns.promises.resolveTxt` with timeout).
  - `externalCustomerAuthService.ts`: Single-use invitations (revocation/expiry/replay protection), PBKDF2-SHA512 credentials, lockout throttling, session tracking, password resets.
  - `customerPortalPermissionService.ts`: Self-escalation prevention for external admins, `RESTRICTED` contract sharing guard, scoped resource shares.
  - `customerRequestService.ts`: Immutable published request form versions, input validation, per-account daily submission caps, workspace execution quota/entitlement checks, `WorkflowExecution` enqueueing with `WorkflowApproval` preservation, and `buildSafeExecutionProjection` secret/stack-trace redaction.
  - `customerPortalDocumentService.ts`: MIME/executable inspection, SHA-256 checksums, short-lived download tokens, legal-hold revocation protection.
  - `customerPortalCollaborationService.ts`: Scoped dashboard overview, customer tasks completion, external-only issue thread & reopen workflow, Phase 28 feedback & survey submission with minimum sample threshold benchmarks, and Phase 26/27 shared contracts/objectives/reviews without exposing internal notes or risk forecasts.
  - `customerPortalEmbedService.ts` & `customerPortalAnalyticsService.ts`: Origin-allowlisted short-lived embed tokens with dynamic `Content-Security-Policy: frame-ancestors` headers and portal usage analytics.
- **API Routes (`routes/customerPortal.ts` registered in `server.ts`)**: Internal admin `/customer-portals/*`, public/external auth `/external-customers/*`, external portal `/customer-portal/*`, and origin-checked embeds `/customer-portal-embeds/*` (with dedicated CORS delegator in `server.ts`).

### SDK & Frontend (`packages/sdk`, `apps/web`)
- Added `client.customerPortals` and `client.externalCustomers` namespaces in `packages/sdk/src/index.ts`.
- **Internal Portal Admin UI**: `/settings/customer-portals` & `/settings/customer-portals/[id]` (linked from `AppShell.tsx` under `Customer Portals (P29)`).
- **External Customer Portal UI** (isolated `PortalShell.tsx` + `AuthContext.tsx` route exemption for `/portal/*`):
  - `/portal`, `/portal/login`, `/portal/accept-invitation`, `/portal/dashboard`
  - `/portal/requests`, `/portal/tasks`, `/portal/issues`, `/portal/documents`
  - `/portal/surveys`, `/portal/collaboration`, `/portal/account`, `/portal/embed/[token]`

---

## 2. Observed Verification Results

All builds and targeted Phase 28–29 test suites passed after the final code edit:

- **Package Builds**:
  - `@flowforge/shared`, `@flowforge/database`, `@flowforge/sdk`: `tsc` exited `0`.
  - `@flowforge/api`: `tsc` exited `0`.
  - `@flowforge/web`: `next build` exited `0` (43 static & dynamic routes generated cleanly).
- **API Unit & Integration/Security Tests (`npx --workspace=@flowforge/api vitest run test/phase29-unit.test.ts test/phase29.test.ts test/phase28-unit.test.ts test/phase28.test.ts`)**:
  - **4/4 test files passed, 33/33 tests passed**:
    - `test/phase29-unit.test.ts`: 4/4 passed
    - `test/phase29.test.ts`: 7/7 passed
    - `test/phase28-unit.test.ts`: 9/9 passed
    - `test/phase28.test.ts`: 13/13 passed
- **SDK Suite (`npx --workspace=@flowforge/sdk vitest run test/sdk.test.ts`)**:
  - **29/29 tests passed** (mocked `global.fetch` verification).
- **Playwright Browser E2E (`npx playwright test e2e/smoke.spec.ts -g "55\.|56\."`)**:
  - **4/4 passed** across both **Desktop Chrome** and **Mobile Chrome** (`19.0s`).
  - Note: Phase 28 Test 54 previously exhibited a parallel-run slug collision when Desktop & Mobile Chrome ran concurrently; full smoke suite 1–54 was not re-run in full in this session.

---

## 3. Known Limitations & Operational Notes

- Custom domain DNS verification executes live TXT lookups (`_flowforge-verify.<domain>`), while HTTPS/TLS certificate termination and host-based routing must be configured at the external ingress proxy/load balancer.
- Uploaded customer documents are stored with base64 content + SHA-256 verification inside `CustomerPortalDocument` (capped at 10 MB) rather than an external object store.
- Earlier phase test files (Phases 1–27) were not re-executed in this session.
